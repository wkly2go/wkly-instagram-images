"""Update the guest planner's case catalog and compact geometry files.

Run on a build machine with Python 3.12, NumPy, Pillow, SciPy and ONNX Runtime.
python scripts/planner-cases.py --weights /path/to/weights
The two model files below must match the versions in src/trial/vision.worker.ts.
No pictures or model weights are published. A subsequent preview build ships the
new files. Run with --full to recalculate profiles even for unchanged URLs.
"""

import argparse
import base64
import collections
import concurrent.futures as cf
import hashlib
import html
import http.client
import io
import json
import re
import ssl
import tempfile
import threading
import time
import zlib
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps
from scipy import ndimage as ndi

target = Path(__file__).resolve().parents[1] / "src/planner"
allowed = re.compile(
    r"(?:thumbnail/\d{8}|upload/S\w+)/[\w-]+\.(?:jpg|png|jpeg|webp)", re.IGNORECASE
)
weights = {
    "u2netp.onnx": "309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8",
    "model_quantized.onnx": "fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d",
}


def load_networks(folder):
    opt = ort.SessionOptions()
    opt.intra_op_num_threads = 2
    opt.inter_op_num_threads = 1
    opt.add_session_config_entry("session.intra_op.allow_spinning", "0")
    for name, digest in weights.items():
        data = (folder / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError(name)
        yield ort.InferenceSession(data, opt, providers=["CPUExecutionProvider"])


def page(suffix):
    time.sleep(0.5)
    con = http.client.HTTPSConnection("www.thewklyn.com", timeout=30)
    try:
        con.request("GET", "/POPUP-ITEMS/?" + suffix)
        response = con.getresponse()
        if response.status != 200:
            raise ValueError((suffix, response.status))
        return response.read(8 * 1024 * 1024).decode()
    finally:
        con.close()


def listing(s, thumbnails):
    for part in re.split("bmode=view&idx=(?=[0-9])", s)[1:]:
        part = part[:3200].split("</a>")[0]
        if "title title-block" not in part:
            continue
        n = int(re.match(r"\d+", part)[0])
        t = part.split("title title-block")[1].split("<!--")[0]
        match = re.search(r"<span[^>]*>\s*<em[^>]*>([^<]+)</em>\s*</span>", t)
        group = html.unescape(match[1]).strip()
        brand = html.unescape(
            re.sub("<[^>]*>", " ", t[match.end() :].split("<span")[0])
        ).strip()
        url = re.search(r"https://cdn\.imweb\.me/(thumbnail/\d+/[\w.-]+)", part)
        path = url[1] if url else ""
        if not path or "10c90c8269554" in path or path in thumbnails:
            article = (
                page("bmode=view&idx=" + str(n))
                .split("class='board_txt_area fr-view'>")[1]
                .split("<table")[0]
            )
            path = re.search(
                r'<img[^>]*?src="https://cdn\.imweb\.me/((?:upload|thumbnail)/[\w-]+/[\w.-]+)"',
                article,
            )[1]
        if path.startswith("thumbnail/"):
            thumbnails.add(path)
        if (
            not allowed.fullmatch(path)
            or not group
            or not brand
            or "10c90c8269554" in path
        ):
            raise ValueError(n)
        yield {"post": n, "img": path, "brand": brand, "group": group}


def discover():
    result = {}
    thumbnails = set()
    for n in range(1, 501):
        raw = page("page=" + str(n))
        nav = re.search(r'<ul class="pagination">[\s\S]+?</ul>', raw)[0]
        if int(re.search(r'<li class="active"><a [^>]*>(\d+)', nav)[1]) != n:
            raise ValueError(n)
        rows = list(listing(raw, thumbnails))
        if not rows:
            raise ValueError(n)
        for row in rows:
            result[row["post"]] = row
        if not any(int(v) > n for v in re.findall(r"[?&]page=(\d+)", nav)):
            return list(result.values())
    raise ValueError("pagination limit")


def previous():
    if not (target / "records.ts").exists():
        return {}
    rows = [
        json.loads(line.rstrip(","))
        for line in (target / "records.ts").read_text().splitlines()
        if line.startswith("[")
    ]
    current = {}
    old = {}
    for post, path, _, _, aspect, rect, part in rows:
        if part not in current:
            raw = (target / f"surface{part:02d}.ts").read_text()
            current[part] = json.loads(
                raw.split("export default ")[1].split(" as Record")[0]
            )
        old[path] = (aspect, rect, current[part][str(post)])
    return old


local = threading.local()


def fetch(card):
    url = "/" + card["img"]
    if not allowed.fullmatch(card["img"]):
        raise ValueError(url)
    for i in range(3):
        try:
            if not getattr(local, "con", None):
                local.con = http.client.HTTPSConnection("cdn.imweb.me", timeout=14)
            local.con.request(
                "GET",
                url,
                headers={"Origin": "https://wkly-popup-demo.wkly-erp.pages.dev"},
            )
            r = local.con.getresponse()
            if r.status in (429, 403):
                raise PermissionError(r.status)
            if r.status != 200:
                raise ValueError(r.status)
            data = r.read()
            if len(data) > 25000000:
                raise ValueError("size")
            return card, data, r.getheader("Access-Control-Allow-Origin", "")
        except Exception as e:
            local.con = None
            if isinstance(e, (PermissionError, ssl.SSLError)):
                raise
            if i >= 2:
                raise
            time.sleep(i + 1)


mean = np.array([0.485, 0.456, 0.406], np.float32)
std = np.array([0.229, 0.224, 0.225], np.float32)


def run(net, img, w, h):
    a = (
        (
            np.asarray(img.resize((w, h), Image.Resampling.BILINEAR), np.float32) / 255
            - mean
        )
        / std
    ).transpose(2, 0, 1)
    return net.run([net.get_outputs()[0].name], {net.get_inputs()[0].name: a[None]})[
        0
    ].squeeze()


def convert(row, networks):
    mask, depth = networks
    c, data, cors = row.result()
    if cors != "*":
        raise ValueError(("CORS", c["post"]))
    im = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
    w, h = im.size
    x, y = [max(4, round(16 * n / max(w, h))) * 14 for n in (w, h)]
    d = run(depth, im, x, y)
    m = run(mask, im, 320, 320)
    return extract(
        {
            "dims": (w, h),
            "d": d.astype("float16"),
            "m": np.rint(m * 255).clip(0, 255).astype("uint8"),
        }
    )


# Convert model output to an 8-bit relative inverse depth field and binary contour.
def extract(f):
    w, h = f["dims"]
    d = np.asarray(
        Image.fromarray(f["d"].astype("float32")).resize(
            (56, 56), Image.Resampling.BILINEAR
        )
    )
    lo, hi = np.percentile(d, [0.5, 99.5])
    d = np.rint(np.clip((d - lo) / max(hi - lo, 0.001), 0, 1) * 95).astype("uint8")
    m = np.asarray(
        Image.fromarray(f["m"]).resize((128, 128), Image.Resampling.BILINEAR)
    )
    binary = ndi.binary_closing(m > 105, iterations=1)
    parts, _count = ndi.label(binary)
    sizes = np.bincount(parts.ravel())
    keep = sizes >= max(28, np.max(sizes[1:], initial=0) * 0.14)
    keep[0] = False
    mask = keep[parts]
    holes, _n = ndi.label(~mask)
    mask |= np.bincount(holes.ravel())[holes] < 25
    x = y = 0
    right = bottom = 128
    if mask.any():
        yy, xx = np.where(mask)
        x, y, right, bottom = map(int, (xx.min(), yy.min(), xx.max() + 1, yy.max() + 1))
    area = mask.mean()
    usable = (
        0.036 < area < 0.88
        and min(right - x, bottom - y) >= 19
        and area * 128**2 / ((right - x) * (bottom - y)) > 0.175
        and m[mask].mean() > 151
        and mask[13:115, 13:115].any()
    )
    box = [x, y, right, bottom] if usable else []
    delta = np.diff(d, axis=1, prepend=np.zeros((56, 1), np.uint8))
    payload = delta.tobytes() + np.packbits(mask).tobytes()
    return round(w / h, 5), box, base64.b64encode(zlib.compress(payload, 9)).decode()


def pack(cards, profiles, out):
    assert len({c["post"] for c in cards}) == len(cards)
    rows = []
    chunk = {}
    files = {}
    compact = lambda ob: json.dumps(ob, ensure_ascii=False, separators=(",", ":"))
    for idx, c in enumerate(cards):
        ratio, box, code = profiles[c["img"]]
        path = c["img"]
        assert allowed.fullmatch(path)
        brand = " ".join(c["brand"].split("<span")[0].split())[:96]
        rows.append([c["post"], path, brand, c["group"], ratio, box, idx // 60])
        chunk[c["post"]] = code
        if len(chunk) == 60 or idx + 1 == len(cards):
            files[f"surface{idx // 60:02d}.ts"] = (
                "export default " + compact(chunk) + " as Record<string,string>\n"
            )
            chunk = {}
    files["records.ts"] = (
        "// Generated by scripts/planner-cases.py\nexport const records:[number,string,string,string,number,number[],number][]=[\n"
        + "".join(compact(r) + ",\n" for r in rows)
        + "]\n"
    )
    for name, content in files.items():
        (out / name).write_text(content)
    print(
        len(rows),
        "posts",
        len({r[1] for r in rows}),
        "images",
        sum(bool(r[5]) for r in rows),
        "subjects",
        sum(not r[5] for r in rows),
        "scenes",
        sum(len(v.encode()) for v in files.values()),
        "bytes",
        len(files),
        "files",
    )
    print(collections.Counter(r[3] for r in rows))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--weights", type=Path, required=True)
    parser.add_argument("--full", action="store_true")
    parser.add_argument("--allow-removals", action="store_true")
    args = parser.parse_args()
    cards = discover()
    profiles = previous()
    if not args.allow_removals and len(cards) < len(profiles):
        raise ValueError("Check removed or hidden posts before replacing the catalog")
    if args.full:
        profiles.clear()
    needed = list({c["img"]: c for c in cards if c["img"] not in profiles}.values())
    if needed:
        networks = tuple(load_networks(args.weights))
        with cf.ThreadPoolExecutor(4) as web, cf.ThreadPoolExecutor(2) as cpu:
            for i in range(0, len(needed), 32):
                jobs = [
                    (c, cpu.submit(convert, web.submit(fetch, c), networks))
                    for c in needed[i : i + 32]
                ]
                for c, job in jobs:
                    profiles[c["img"]] = job.result()
                print("converted", i + len(jobs), "/", len(needed), flush=True)
    with tempfile.TemporaryDirectory(dir=target.parent) as folder:
        out = Path(folder)
        pack(cards, profiles, out)
        fresh = list(out.glob("*.ts"))
        for p in fresh:
            p.replace(target / p.name)
        for p in target.glob("surface[0-9]*.ts"):
            if p.name not in {f.name for f in fresh}:
                p.unlink()


if __name__ == "__main__":
    main()
