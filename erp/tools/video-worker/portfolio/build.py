# 포트폴리오 효과 버전에 새 현장을 넣어 다시 묶는다 (2026-12-27 대표 '자동 업데이트 버튼을 넣어서 자동으로 제작되고 수정되게')
#   python -m portfolio.build open  <효과 버전.web.zip> <폴더>            묶음을 풀고 지금 건수와 다음 열쇠를 알려 준다
#   python -m portfolio.build put   <폴더> <일.json> <글꼴 폴더>           현장 글 · 사진 · 건수 · 연월 · 글꼴을 고친다
#   python -m portfolio.build pack  <폴더> <나갈.web.zip>                무압축으로 묶는다 (50MB 를 넘으면 큰 사진부터 다시 압축)
#   python -m portfolio.build pdf   <낱장 폴더> <나갈.pdf> <제목>          낱장을 한 파일로 (50MB 를 넘으면 사진을 다시 압축)
# 일.json: { month: '2027년 1월', items: [{ key, en, ko, cat, meta, p: [글1, 글2], why, how: [[항목, 내용]], files: [사진 파일] }] }
# 사진은 바깥 주소에서 받은 것이라 여기서 열어 다시 그린 것만 넣는다. 글은 서버가 길이와 꼴을 이미 확인했다
import glob
import hashlib
import io
import json
import os
import re
import sys
import zipfile
from concurrent.futures import ThreadPoolExecutor

from PIL import Image, ImageCms, ImageOps

LIMIT = 50 * 1024 * 1024          # 회사 자료실 파일 한도 (companyRules MAX_FILE)
ROOM = 200_000
WIDEST = 2600                     # PDF 한 장은 1600 폭이라 이보다 넓은 그림(위쪽 띠의 찢긴 종이 테두리가 5002)은 줄여도 같아 보인다
FIRST_KEY = 201                   # 지명원에 없던 현장의 열쇠. 지명원에서 온 현장은 쪽 번호(22~149)를 쓴다
MAIN = [(1800, 1127), (1336, 674), (1336, 674)]   # 화면이 정한 사진 비율 (1.6 · 1.98 · 1.98)
MAX_PHOTOS = 7
TINTS = ['#fbe9cb', '#fff3a8', '#fce6d9', '#fcd9de', '#e6d9fc', '#d9defc', '#d9effc', '#e2f7d5']
Image.MAX_IMAGE_PIXELS = 120_000_000


def read(p):
    with open(p, encoding='utf-8') as f:
        return f.read()


def write(p, s):
    with open(p, 'w', encoding='utf-8') as f:
        f.write(s)


def js(v):
    """<script> 안에 넣어도 닫히지 않게"""
    return json.dumps(v, ensure_ascii=False).replace('<', '\\u003c').replace('\u2028', '').replace('\u2029', '')


def once(text, old, new, what):
    if text.count(old) != 1:
        raise SystemExit(f'포트폴리오 구조가 달라 멈췄습니다: {what}')
    return text.replace(old, new)


def array(data, name):
    """이름= 뒤에 오는 배열 하나. (시작, 끝, 값)"""
    m = re.search(rf'\b{name}=(?=\[)', data)
    if not m:
        raise SystemExit(f'포트폴리오 구조가 달라 멈췄습니다: {name}')
    v, end = json.JSONDecoder().raw_decode(data, m.end())
    return m.end(), end, v


def swap(data, name, rows):
    a, b, _ = array(data, name)
    return data[:a] + '[' + ',\n'.join(js(r) for r in rows) + ']' + data[b:]


def state(root):
    data = read(f'{root}/data.js')
    rows = array(data, 'LIST')[2]
    kind = 'nukki' if os.path.exists(f'{root}/mini.js') else 'photo' if os.path.exists(f'{root}/img/logo-long-y.png') else 'magazine'
    return dict(kind=kind, count=len(rows), next=max(FIRST_KEY, max(r[0] for r in rows) + 1), cats=[c[0] for c in array(data, 'CATS')[2]], names=[r[2] for r in rows])


def unzip(src, root):
    os.makedirs(root, exist_ok=True)
    with zipfile.ZipFile(src) as z:
        total = 0
        for i in z.infolist():
            total += i.file_size
            if i.filename.startswith('/') or '..' in i.filename.split('/') or total > 200_000_000:
                raise SystemExit('묶음 안의 파일 이름이나 크기가 이상합니다.')
        z.extractall(root)


# ── 사진
def load(path):
    im = ImageOps.exif_transpose(Image.open(path))
    icc = im.info.get('icc_profile')
    if icc:
        try:
            im = ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(icc)), ImageCms.createProfile('sRGB'), outputMode='RGB')
        except (ImageCms.PyCMSError, OSError, ValueError):
            pass
    return im.convert('RGB')


def order(shots):
    """앞의 세 칸은 가로로 긴 자리라 가로 사진을 먼저 준다. 세로 사진은 자르지 않고 뒤에 온전히 넣는다"""
    wide = [n for n, s in enumerate(shots) if s[0] >= s[1] * 1.15]
    rest = [n for n in range(len(shots)) if n not in wide]
    head = (wide + rest)[:3]
    return head + [n for n in range(len(shots)) if n not in head]


def avif(im, path, quality=58):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, 'AVIF', quality=quality, speed=6)


def tint(im):
    """사진의 색과 가장 가까운 옅은 바탕색 (이미 쓰던 색 안에서만)"""
    import colorsys
    px = list(im.resize((40, 26)).get_flattened_data() if hasattr(im, 'get_flattened_data') else im.resize((40, 26)).getdata())
    hsv = [colorsys.rgb_to_hsv(*(v / 255 for v in p)) for p in px]
    vivid = sorted(hsv, key=lambda v: -v[1] * v[2])[:len(hsv) // 4]
    h = sorted(v[0] for v in vivid)[len(vivid) // 2]
    hue = [colorsys.rgb_to_hsv(*(int(t[i:i + 2], 16) / 255 for i in (1, 3, 5)))[0] for t in TINTS]
    return TINTS[min(range(len(TINTS)), key=lambda n: min(abs(hue[n] - h), 1 - abs(hue[n] - h)))]


def photos(root, item):
    shots = [load(f) for f in item['files'][:MAX_PHOTOS]]
    if len(shots) < 3:
        raise SystemExit(f"사진이 세 장보다 적습니다: {item['ko']}")
    turn = order([s.size for s in shots])
    shots, extra, more = [shots[n] for n in turn], [], ''
    for n, im in enumerate(shots):
        if n < 3:
            avif(ImageOps.fit(im, MAIN[n], Image.LANCZOS), f"{root}/img/p/{item['key']}-{n}.avif")
            continue
        tall = im.height > im.width
        im.thumbnail((1000, 1334) if tall else (1300, 1300), Image.LANCZOS)
        name = f"img/x/{item['key']}-{n - 3}.avif"
        avif(im, f'{root}/{name}')
        extra.append(name)
        more += 'v' if tall else 'h'
    return more, extra, tint(shots[0])


# ── 글
# 가로 화면이 좁을 때(1100 안팎) 글이 잘리던 두 곳: 사진 전면의 분야 목록, 세 안의 '팝업순례' 수치
FIX = {
    'index.html': '@media(min-aspect-ratio:1/1){.ly .nt:not(.iv2) .nw.nw{grid-template-rows:minmax(0,1fr)!important}}',
    'intro.css': '@media(min-aspect-ratio:1/1) and (max-width:1280px){.x-sd.x-sd .ca>img{flex:0 1 auto;min-width:0;object-fit:contain;object-position:0 100%}.x-sd.x-sd .ca>div{flex:1 0 0;min-width:min-content}}',
}


def tidy(root, kind):
    for name, css in FIX.items():
        s = read(f'{root}/{name}')
        if css in s or (name == 'index.html' and kind != 'photo'):
            continue
        write(f'{root}/{name}', s.rstrip() + '\n' + css + '\n' if name.endswith('.css') else once(s, '</style>', css + '</style>', '모양'))


def put(root, job, fonts):
    st, items = state(root), job['items']
    data = read(f'{root}/data.js')
    cats, rows = array(data, 'CATS')[2], array(data, 'LIST')[2]
    for it in items:
        if it['key'] < FIRST_KEY or any(r[0] == it['key'] for r in rows) or not 0 <= it['cat'] < len(cats):
            raise SystemExit(f"넣을 수 없는 현장입니다: {it['ko']}")
        rows.append([it['key'], it['en'], it['ko'], it['cat']])
        cats[it['cat']][3] += 1
    data = swap(swap(data, 'CATS', cats), 'LIST', rows)
    write(f'{root}/data.js', data)

    works, sheet = read(f'{root}/works.js'), read(f'{root}/sheet.js')
    last = re.findall(r'const XB=(\[[\d,]+\]);', sheet)
    if len(last) != 1:
        raise SystemExit('포트폴리오 구조가 달라 멈췄습니다: 사진 묶음')
    more_file = f'{root}/more{len(json.loads(last[0])) - 1}.js'
    extra = read(more_file)
    for it in items:
        more, files, bg = photos(root, it)
        k = str(it['key'])
        works = once(works, 'const WORKS={', f"const WORKS={{{js(k)}:{js([it['meta'], *it['p']])},", '현장 글')
        # 표의 칸 나눔 글자(| ; =)는 서버가 막는다. 백틱과 ${ 는 여기서도 뺀다
        line = f"{k}|{it['why']}|" + ';'.join(f'{a}={b}' for a, b in it['how'])
        sheet = once(sheet, 'const DETAIL={};`\n', 'const DETAIL={};`\n' + re.sub(r'[`$\\<]', '', line) + '\n', '만든 방법')
        sheet = once(sheet, 'const TN={', f'const TN={{{js(k)}:{js(bg)},', '바탕색')
        if more:
            sheet = once(sheet, 'const MORE={', f'const MORE={{{js(k)}:{js(more)},', '더 보는 사진')
            extra = re.sub(r'^XT\((\d+),\{', lambda x: f'{x[0]}{js(k)}:{js(files)},', extra, count=1)
    write(f'{root}/works.js', works)
    write(f'{root}/sheet.js', sheet)
    write(more_file, extra)

    old, new = st['count'], len(rows)
    for name in ('index.html', 'mini.js'):
        p = f'{root}/{name}'
        if not os.path.exists(p):
            continue
        s = read(p)
        # 누끼: 오려 낸 물건이 없는 현장은 자리 계산만 흉내 낸다 (화면에는 현장 사진만 나온다)
        s = s.replace('const r=CUT[k][1],', 'const cu=CUT[k]||[0,1.4],r=cu[1],').replace('j!==CUT[k][0]', 'j!==cu[0]')
        s = re.sub(rf'(?<!\d){old}(건|개 현장)', rf'{new}\1', s)
        write(p, re.sub(r'(?<!\d)20\d\d년 \d{1,2}월', job['month'], s))
    tidy(root, st['kind'])
    subset(root, fonts)
    return dict(kind=st['kind'], count=new)


FONTS = {'Regular': 'Pretendard-Regular', 'Bold': 'Pretendard-Bold', 'ExtraBold': 'Pretendard-ExtraBold', 'Black': 'Pretendard-Black', 'bhs': 'BlackHanSans'}


def subset(root, fonts):
    """글자를 추려 담은 글꼴이라, 새로 쓴 글자가 빠져 있으면 원본 글꼴에서 다시 추린다"""
    from fontTools import subset as sub
    from fontTools.ttLib import TTFont
    chars = {ord(c) for f in glob.glob(f'{root}/*.js') + [f'{root}/index.html'] if not os.path.basename(f).startswith('pk-') for c in read(f) if ord(c) >= 32}
    for f in glob.glob(f'{root}/font/*.woff2'):
        src = f"{fonts}/{FONTS.get(os.path.basename(f)[:-6], '')}.woff2"
        if not os.path.exists(src):
            raise SystemExit(f'글꼴 원본이 없습니다: {os.path.basename(f)}')
        have = set(TTFont(f).getBestCmap())
        full = TTFont(src)
        need = chars & set(full.getBestCmap())
        if need <= have:
            continue
        o = sub.Options(layout_features=['*'], flavor='woff2')
        s = sub.Subsetter(o)
        s.populate(unicodes=need | have)
        s.subset(full)
        sub.save_font(full, f, o)


# ── 묶기
def files_of(root):
    return sorted(os.path.relpath(os.path.join(d, f), root) for d, _, fs in os.walk(root) for f in fs if not f.startswith('.'))


def pack(root, out):
    size = lambda: sum(os.path.getsize(f'{root}/{f}') + 2 * len(f.encode()) + 120 for f in files_of(root))
    shrunk = 0
    # 다시 압축하면 흐려지므로 한도를 넘을 때만, 큰 사진부터, 한 사진은 한 번만
    for f in sorted((f for f in files_of(root) if f.endswith('.avif')), key=lambda f: -os.path.getsize(f'{root}/{f}')):
        if size() <= LIMIT - ROOM:
            break
        p, b = f'{root}/{f}', io.BytesIO()
        Image.open(p).convert('RGB').save(b, 'AVIF', quality=46, speed=6)
        if b.tell() < os.path.getsize(p) * .92:
            with open(p, 'wb') as h:
                h.write(b.getvalue())
            shrunk += 1
    if size() > LIMIT - ROOM:
        raise SystemExit('사진을 줄여도 50MB 를 넘습니다. 현장 수를 줄이거나 한도를 정해야 합니다.')
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_STORED) as z:
        for f in files_of(root):
            z.write(f'{root}/{f}', f)
    return dict(size=os.path.getsize(out), shrunk=shrunk)


def share(pdf):
    """장마다 따로 들어간 똑같은 그림(배경 종이 질감 · 로고)을 하나만 남긴다"""
    import pikepdf
    first = {}

    def key(o):
        h = hashlib.sha1(o.read_raw_bytes())
        h.update(repr([str(o.get(k)) for k in ('/Width', '/Height', '/Filter', '/BitsPerComponent', '/Decode')]).encode())
        cs = o.get('/ColorSpace')
        h.update(repr(cs).encode() if not isinstance(cs, pikepdf.Array) else str(cs[0]).encode())
        return h.digest() + (key(o.SMask) if '/SMask' in o else b'')

    def keep(o):
        if not isinstance(o, pikepdf.Stream) or o.get('/Subtype') != pikepdf.Name.Image:
            return o
        return first.setdefault(key(o), o)
    for o in list(pdf.objects):
        if isinstance(o, pikepdf.Stream) and o.get('/Subtype') == pikepdf.Name.Image and '/SMask' in o:
            o.SMask = keep(o.SMask)
        r = o.get('/Resources') if isinstance(o, (pikepdf.Dictionary, pikepdf.Stream)) else None
        x = r.get('/XObject') if r is not None else None
        if x is not None:
            for n in list(x.keys()):
                x[n] = keep(x[n])


def narrow(pdf):
    """장마다 들어간 아주 넓은 그림과 그 투명한 곳을 WIDEST 폭으로 줄인다"""
    import pikepdf
    from pikepdf import Name, PdfImage
    for o in list(pdf.objects):
        if not isinstance(o, pikepdf.Stream) or o.get('/Subtype') != Name.Image or int(o.Width) <= WIDEST or '/ImageMask' in o or '/Decode' in o:
            continue
        try:
            im = PdfImage(o).as_pil_image()
        except Exception:
            continue
        gray = im.mode == 'L'
        im = (im if gray else im.convert('RGB')).resize((WIDEST, max(1, round(im.height * WIDEST / im.width))), Image.LANCZOS)
        o.write(im.tobytes())
        o.Width, o.Height, o.BitsPerComponent = im.width, im.height, 8
        o.ColorSpace = Name.DeviceGray if gray else Name.DeviceRGB
        if '/DecodeParms' in o:
            del o['/DecodeParms']


def recode(pdf, quality, lossless):
    """사진(JPEG)은 quality 로, 무손실로 들어간 큰 그림은 lossless 로 다시 저장. 투명한 곳(SMask)은 그대로 둔다"""
    import pikepdf
    from pikepdf import Name, PdfImage

    def one(o, q):
        size = len(o.read_raw_bytes())
        try:
            im = PdfImage(o).as_pil_image()
        except Exception:
            return
        gray = im.mode == 'L'
        b = io.BytesIO()
        (im if gray else im.convert('RGB')).save(b, 'JPEG', quality=q)
        if b.tell() < size * .97:
            o.write(b.getvalue(), filter=Name.DCTDecode)
            o.ColorSpace = Name.DeviceGray if gray else Name.DeviceRGB
            o.BitsPerComponent = 8
            for k in ('/DecodeParms', '/Decode'):
                if k in o:
                    del o[k]
    masks = {o.SMask.objgen for o in pdf.objects if isinstance(o, pikepdf.Stream) and '/SMask' in o}
    for o in pdf.objects:
        if not isinstance(o, pikepdf.Stream) or o.get('/Subtype') != Name.Image or o.objgen in masks or '/ImageMask' in o or len(o.read_raw_bytes()) <= 40_000:
            continue
        if o.get('/Filter') == Name.DCTDecode:
            if quality:
                one(o, quality)
        elif o.get('/Filter') in (None, Name.FlateDecode):
            one(o, lossless)


def merge(folder, out, title):
    import pikepdf
    pages = sorted(glob.glob(f'{folder}/*.pdf'))
    for quality in (0, 60, 54, 48, 42, 36):
        pdf = pikepdf.new()
        for f in pages:
            with pikepdf.open(f) as one:
                pdf.pages.extend(one.pages)
        share(pdf)
        pdf.remove_unreferenced_resources()
        narrow(pdf)
        recode(pdf, quality, min(82, quality + 20) if quality else 82)
        pdf.docinfo['/Title'] = title
        pdf.remove_unreferenced_resources()
        pdf.save(out, object_stream_mode=pikepdf.ObjectStreamMode.generate)
        if os.path.getsize(out) <= LIMIT - ROOM:
            return dict(pages=len(pages), size=os.path.getsize(out), quality=quality)
    raise SystemExit('PDF 를 줄여도 50MB 를 넘습니다.')


if __name__ == '__main__':
    what, *a = sys.argv[1:]
    if what == 'open':
        unzip(a[0], a[1])
        r = state(a[1])
    elif what == 'put':
        r = put(a[0], json.loads(read(a[1])), a[2])
    elif what == 'pack':
        r = pack(*a)
    elif what == 'pdf':
        r = merge(*a)
    else:
        raise SystemExit('무엇을 할지 모르겠습니다.')
    print(json.dumps(r, ensure_ascii=False))
