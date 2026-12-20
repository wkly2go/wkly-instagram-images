"""Incremental read-only collection for the visitor demo. No site credentials.
The scan stage uses only Python's standard library. Model dependencies are only
needed for the inference stage, when there is actually a new public listing.
"""

import argparse
import base64
import concurrent.futures as cf
import hashlib
import html
import json
import os
import re
import runpy
import ssl
import subprocess
import time
import urllib.request
import zlib
from datetime import UTC, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "src/planner"
OUT = ROOT / "popup-updates.json"
PHOTO = re.compile(
    r"(?:thumbnail/\d{8}|upload/S\w+)/[\w-]+\.(?:jpg|jpeg|png|webp)", re.IGNORECASE
)
LINKS = {
    "u2netp.onnx": "https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx",
    "model_quantized.onnx": "https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_quantized.onnx",
}


def board(query):
    if not re.fullmatch(r"(page=\d{1,3}|bmode=view&idx=\d{4,12})", query):
        raise ValueError("invalid page")
    time.sleep(0.36)
    return subprocess.check_output(
        [
            "curl",
            "--fail",
            "--silent",
            "--show-error",
            "--compressed",
            "--max-time",
            "22",
            "--max-filesize",
            "8000000",
            "--retry",
            "1",
            "https://www.thewklyn.com/POPUP-ITEMS/?" + query,
        ]
    ).decode()


def clean(s):
    return " ".join(html.unescape(re.sub("<[^>]*>", " ", s)).split())


def parse(raw, n):
    nav = re.search(r'<ul class="pagination">[\s\S]+?</ul>', raw)
    if not nav or not re.search(
        r'<li class="active"><a [^>]*>' + str(n) + r"</a>", nav[0]
    ):
        raise ValueError("unexpected board navigation")
    more = any(int(v) > n for v in re.findall(r"[?&]page=(\d+)", nav[0]))
    cards = {}
    for part in re.split("bmode=view&idx=(?=[0-9])", raw)[1:]:
        part = part[:3200].split("</a>")[0]
        if "title title-block" not in part:
            continue
        post = int(re.match(r"\d{4,12}(?!\d)", part)[0])
        title = part.split("title title-block")[1].split("<!--")[0]
        label = re.search(r"<span[^>]*>\s*<em[^>]*>([^<]+)</em>\s*</span>", title)
        if not label:
            raise ValueError("unknown title format")
        group = clean(label[1])[:32]
        brand = clean(title[label.end() :].split("<span")[0])[:96]
        image = re.search(r"https://cdn\.imweb\.me/(thumbnail/\d+/[\w.-]+)", part)
        path = image[1] if image else ""
        if not brand or not group:
            raise ValueError("incomplete card")
        pin = "notice-block" in title and not re.search(
            r'notice-block" style="display:\s*none', title
        )
        cards[post] = {
            "post": post,
            "brand": brand,
            "group": group,
            "img": path,
            "pin": pin,
        }
    if not 1 <= len(cards) <= 60:
        raise ValueError("empty or malformed public listing")
    return list(cards.values()), more


def detail(post):
    raw = board("bmode=view&idx=" + str(post))
    article = raw.split("class='board_txt_area fr-view'>", 1)[1].split("<table")[0]
    path = re.search(
        r'<img[^>]*?src="https://cdn\.imweb\.me/((?:upload|thumbnail)/[\w-]+/[\w.-]+)"',
        article,
    )[1]
    if not PHOTO.fullmatch(path) or "10c90c8269554" in path:
        raise ValueError("no item photo")
    return path


def saved():
    rows = [
        json.loads(s.rstrip(","))
        for s in (ROOT / "records.ts").read_text().splitlines()
        if s.startswith("[")
    ]
    base = {row[0]: row[1] for row in rows}
    data = json.loads(OUT.read_text())
    if data["version"] != 1 or len(base) < 2900:
        raise ValueError("missing baseline")
    for c in data["items"]:
        validate(c)
    return base, data


def validate(c):
    if not (
        type(c["post"]) is int
        and 1000 <= c["post"] <= 999999999999
        and PHOTO.fullmatch(c["img"])
        and 0 < c["aspect"] < 50
        and 0 < len(c["brand"]) <= 96
        and 0 < len(c["group"]) <= 32
    ):
        raise ValueError("invalid metadata")
    b = c["box"]
    if b and (
        len(b) != 4 or not 0 <= b[0] < b[2] <= 128 or not 0 <= b[1] < b[3] <= 128
    ):
        raise ValueError("crop")
    raw = zlib.decompress(base64.b64decode(c["encoded"], validate=True))
    if len(raw) != 5184:
        raise ValueError("invalid field")
    depth = 0
    for i, v in enumerate(raw[:3136]):
        depth = v if i % 56 == 0 else (depth + v) % 256
        if depth > 95:
            raise ValueError("invalid depth")


def collect(known, full=False, probe=False):
    found = {}
    samples = {}
    seen = set(known.values())
    for n in range(1, 501):
        rows, more = parse(board("page=" + str(n)), n)
        ordinary = [c for c in rows if not c["pin"]]
        for c in rows:
            post = c["post"]
            if probe and c["pin"] not in samples:
                samples[c["pin"]] = post
            if post in known and post not in samples.values():
                continue
            if post in found:
                continue
            image = c["img"]
            if (
                not PHOTO.fullmatch(image)
                or "10c90c8269554" in image
                or (image in seen and known.get(post) != image)
            ):
                try:
                    image = detail(post)
                except (PermissionError, ssl.SSLError):
                    raise
                except (ValueError, IndexError, TypeError, OSError):
                    print("::warning::No usable public photo yet for", post)
                    continue
            seen.add(image)
            found[post] = {k: c[k] for k in ("post", "brand", "group")}
            found[post]["img"] = image
        # The first three pages may consist entirely of notices. Never stop on them.
        if not more or (
            not full
            and ordinary
            and len(ordinary) >= 3
            and all(c["post"] in known for c in ordinary[-3:])
        ):
            break
    else:
        raise ValueError("pagination limit reached")
    print("Checked pages", n, "pending photos", len(found))
    if probe and not found:
        raise ValueError("no cloud test samples")
    return list(found.values())[:120]


def scan(args):
    base, old = saved()
    known = base | {c["post"]: c["img"] for c in old["items"]}
    cards = collect(known, args.full, args.probe)
    args.work.mkdir(exist_ok=True, parents=True)
    (args.work / "pending.json").write_text(json.dumps(cards, ensure_ascii=False))
    if "GITHUB_OUTPUT" in os.environ:
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            print("count=" + str(len(cards)), file=f)


def fetch_models(work, weights):
    for name, checksum in weights.items():
        path = work / name
        for attempt in range(3):
            try:
                if (
                    path.is_file()
                    and hashlib.sha256(path.read_bytes()).hexdigest() == checksum
                ):
                    break
                with urllib.request.urlopen(LINKS[name], timeout=50) as response:
                    buf = response.read(35000000)
                if hashlib.sha256(buf).hexdigest() != checksum:
                    raise ValueError("weight mismatch")
                path.write_bytes(buf)
                break
            except (OSError, ValueError):
                if attempt == 2:
                    raise
                time.sleep(2 + attempt * 3)


def compute(args):
    base, old = saved()
    cards = json.loads((args.work / "pending.json").read_text())
    if not cards:
        return
    core = runpy.run_path(str(Path(__file__).with_name("planner-cases.py")))
    fetch_models(args.work, core["weights"])
    nets = tuple(core["load_networks"](args.work))
    results = []
    failed = 0
    with cf.ThreadPoolExecutor(2) as pool:
        batch = [(c, pool.submit(core["fetch"], c)) for c in cards]
        for c, job in batch:
            try:
                ratio, box, encoded = core["convert"](job, nets)
                result = {**c, "aspect": ratio, "box": box, "encoded": encoded}
                validate(result)
                results.append(result)
            except (PermissionError, ssl.SSLError):
                raise
            except Exception as err:  # noqa: BLE001 - isolate decoder errors per public photo
                print(
                    "::warning::Retry case",
                    c["post"],
                    "on next pass",
                    type(err).__name__,
                )
                failed += 1
    print("Verified 3D profiles", len(results), "pending retries", failed)
    if not results or (args.probe and failed):
        raise ValueError("model generation failed")
    if args.probe:
        return
    existing = set(base) | {x["post"] for x in old["items"]}
    additions = [x for x in results if x["post"] not in existing]
    if not additions:
        return
    data = {
        "version": 1,
        "updated": datetime.now(UTC).isoformat(timespec="seconds"),
        "items": additions + old["items"],
    }
    if len({x["post"] for x in data["items"]}) != len(data["items"]):
        raise ValueError("duplicate case")
    tmp = OUT.with_suffix(".incoming")
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")
    tmp.replace(OUT)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("stage", choices=["scan", "compute"])
    parser.add_argument("--work", type=Path, required=True)
    parser.add_argument("--probe", action="store_true")
    parser.add_argument("--full", action="store_true")
    args = parser.parse_args()
    (scan if args.stage == "scan" else compute)(args)
