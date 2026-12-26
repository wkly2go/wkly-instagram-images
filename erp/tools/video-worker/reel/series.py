"""시리즈 릴스 (2026-12-26 대표 '전체 확정'): 지시서의 series 가 'curation'(골라서 소개하는 팝업) · 'route'(한 동네를 걷는 순서와 맛집) · 'tips'(가는 법 · 쓰는 법) · 'spot'(사진 찍는 자리)이면 two.py 의 말 · 자막 · 컷 계산은 그대로 두고 모양만 여기 것으로 그린다.
없으면 예전 질문 릴스 모양이다. 로고 화면 · 큰 물음표 · 이름표 · 화면 도는 효과가 없다.
  위: 가운데 로고, 흰 · 노란 두 줄 제목(장면마다 다르게) · 아래: 검은 테 흰 자막 · 위아래 끝은 같은 값으로 흐리고 어둡게
  card steps: 지금 말하는 단계 하나를 알약 칸에. from 이 그 장면의 첫 번호
  blocks[].here {x, y, k, frame}: 노란 '여기 서세요' 표시. frame 이면 담을 자리를 노란 점선 네모로
  끝 화면: 마지막 장면을 흐리게 깔고 글 두 줄 · THE WEEKLY · 주소를 모두 가운데로
  커버 style 'curation' · 'route' · 'tips' · 'spot': {name 이름, lines [큰 줄, 작은 줄, 작은 줄], tags: route 는 들르는 곳 네다섯(세 번째가 맛집), tips 는 할 일 셋, spot 은 자리 이름}
같은 그림이 src/lib/studio/reelSeries.ts 에도 있다. 한쪽을 고치면 함께 고칠 것."""
from functools import lru_cache

import cv2
import numpy as np
from PIL import Image, ImageDraw

from . import look
from .look import BLACK, FPS, H, HERE, W, WHITE, paste

SERIES = ('curation', 'route', 'tips', 'spot')
END = 60                                   # 끝 화면 2초
YEL, INK, EDGE = (255, 235, 0), (16, 17, 20), (21, 22, 26)
LOGO, TITLE, SUB = (445, 350, 190), (446, 561), (540, 1483)      # 로고 왼쪽 · 위 · 폭 / 제목 두 칸의 위 / 자막 마지막 줄의 가운데
STEP, HERE_AT, SHIFT = 743, (540, 1290), 150                      # 단계 칸의 가운데 높이 / 서는 자리 / 다른 그림을 내리는 만큼
CLOSE = dict(curation='우리 팝업도 소개하고 싶다면', route='우리 팝업도 코스에 넣고 싶다면', tips='우리 공간도 소개하고 싶다면', spot='우리 포토존도 소개하고 싶다면')
ASK, SITE = '기사 문의는 DM으로 보내 주세요', 'thewklyn.com · @theweekly_magazine'
L = Image.Resampling.LANCZOS


def of(plan):
    s = plan.get('series')
    return s if s in SERIES else None


def bold(size):
    return look.title_font(size)


def smooth(d, far):
    """가장자리에서 190 까지는 1, far 에서 0"""
    t = np.clip((np.asarray(d, np.float32) - 190) / (far - 190), 0, 1)
    return 1 - t * t * (3 - 2 * t)


def spread(face, s, em):
    """글자마다 왼쪽 자리와 전체 폭 (em: 글자 사이)"""
    gap = face.size * em
    return [face.getlength(s[:i]) + gap * i for i in range(len(s))], face.getlength(s) + gap * max(0, len(s) - 1)


def spaced(pen, x, y, s, face, em, fill, **more):
    """가운데가 x, 기준선이 y"""
    at, wide = spread(face, s, em)
    for left, c in zip(at, s):
        pen.text((x - wide / 2 + left, y), c, font=face, fill=fill, anchor='ls', **more)
    return wide


def small(make, s, size, room, low=30):
    while size > low and make(size).getlength(s) > room:
        size -= 2
    return size


# ── 위아래 끝
@lru_cache(maxsize=1)
def edges():
    d = np.minimum(np.arange(H), H - 1 - np.arange(H))
    rows = np.flatnonzero(d < 330)
    return smooth(d, 330)[:, None, None], .45 * smooth(d, 560)[:, None, None], (rows[rows < H / 2][-1] + 1)


def soften(fr):
    blur, dark, n = edges()
    for a, b in ((0, n), (H - n, H)):
        pad0, pad1 = max(0, a - 60), min(H, b + 60)
        part = cv2.resize(fr[pad0:pad1], (W // 4, (pad1 - pad0) // 4), interpolation=cv2.INTER_AREA)
        part = cv2.resize(cv2.GaussianBlur(part, (0, 0), 2.5), (W, pad1 - pad0), interpolation=cv2.INTER_LINEAR)[a - pad0:b - pad0]
        k = blur[a:b]
        fr[a:b] = (fr[a:b] * (1 - k) + part * k).astype(np.uint8)
    for a, b in ((0, 560), (H - 560, H)):
        k = dark[a:b]
        fr[a:b] = (fr[a:b] * (1 - k) + np.float32(INK) * k).astype(np.uint8)


# ── 장면
@lru_cache(maxsize=32)
def titled(first, second):
    """두 줄 제목 (높이 240, 맨 위가 TITLE[0] - 10)"""
    im = Image.new('RGBA', (W, 240), (0, 0, 0, 0))
    pen = ImageDraw.Draw(im)
    for s, paper, top in zip((first, second), (WHITE, YEL), TITLE):
        if not s:
            continue
        face, y = bold(small(bold, s, 76, 896)), top - TITLE[0] + 10
        w = face.getlength(s) + 52
        pen.rectangle((round((W - w) / 2), y, round((W + w) / 2) - 1, y + 105), fill=(*paper, 255))
        pen.text((W / 2, y + 49.5 + face.size * .356), s, font=face, fill=(*BLACK, 255), anchor='ms')
    return np.asarray(im).copy()


@lru_cache(maxsize=8)
def caption(rows, source, k):
    """흰 자막에 검은 테. 마지막 줄의 가운데가 그림 가운데(200)"""
    size = min(small(bold, s, round(54 * k), 960, 34) for s in rows)
    face, line = bold(size), size * 1.36
    dark, pale = Image.new('L', (W, 400)), Image.new('L', (W, 400))
    for im, edge in ((dark, 4.5), (pale, 0)):
        pen = ImageDraw.Draw(im)
        for i, s in enumerate(rows):
            pen.text((W / 2, 200 + size * .356 - line * (len(rows) - 1 - i)), s, font=face, fill=255, anchor='ms', stroke_width=edge * size / 54)
        if source:
            pen.text((W / 2, 200 + size * .5 + 44), source, font=bold(38), fill=255, anchor='mm', stroke_width=edge * .75)  # 음식을 제공받았다는 표시가 여기 나오니 또렷하게
    dark, a = np.asarray(dark), np.asarray(pale)[..., None] / 255
    glow = cv2.GaussianBlur(np.roll(dark, 3, 0), (0, 0), 7) * .67
    alpha = glow * (1 - dark / 255) + dark
    color = np.float32(EDGE) * (dark / np.maximum(alpha, 1))[..., None]
    return np.dstack([color * (1 - a) + 255 * a, alpha]).astype(np.uint8)


@lru_cache(maxsize=16)
def pill(n, label):
    """번호 동그라미와 할 일"""
    face = bold(small(bold, label, 56, 800))
    w = round(face.getlength(label)) + 156
    im = Image.new('RGBA', (w * 3, 318), (0, 0, 0, 0))
    pen = ImageDraw.Draw(im)
    pen.rounded_rectangle((0, 0, w * 3 - 1, 317), 159, fill=(*BLACK, 255))
    pen.rounded_rectangle((18, 18, w * 3 - 19, 299), 141, fill=(*WHITE, 255))
    pen.ellipse((54, 42, 54 + 228, 42 + 228), fill=(*BLACK, 255))
    pen.ellipse((69, 57, 54 + 213, 42 + 213), fill=(*YEL, 255))
    im = im.resize((w, 106), L)
    pen = ImageDraw.Draw(im)
    pen.text((56, 52 + 56 * .356), str(n), font=bold(56), fill=(*BLACK, 255), anchor='ms')
    pen.text((114, 52 + face.size * .356), label, font=face, fill=(*BLACK, 255), anchor='ls')
    return np.asarray(im).copy()


def step(fr, card, f):
    """지금 말하는 단계 하나"""
    i = max([n for n, at in enumerate(card['marks']) if at <= f] or [0])
    since = card['marks'][i]
    from .two import back
    paste(fr, pill(int(card.get('from') or 1) + i, card['steps'][i]['label']), W / 2, STEP, back((f - since) / FPS / .34))


@lru_cache(maxsize=4)
def stand():
    """바닥의 노란 동그라미와 '여기 서세요' (300×216 의 두 배로)"""
    k = 6
    im = Image.new('RGBA', (300 * k, 216 * k), (0, 0, 0, 0))
    pen = ImageDraw.Draw(im)
    K, Y = (*BLACK, 255), (*YEL, 255)
    q = lambda *v: [n * k for n in v]
    pen.ellipse(q(4.5, 122.5, 295.5, 213.5), fill=K)
    pen.ellipse(q(11.5, 129.5, 288.5, 206.5), fill=Y)
    pen.ellipse(q(64.5, 141.5, 235.5, 194.5), fill=K)
    pen.ellipse(q(71.5, 148.5, 228.5, 187.5), fill=Y)
    pen.rounded_rectangle(q(26.5, 2.5, 273.5, 97.5), 27.5 * k, fill=K)
    pen.polygon(q(123, 95, 177, 95, 150, 129), fill=K)
    pen.rounded_rectangle(q(33.5, 9.5, 266.5, 90.5), 20.5 * k, fill=Y)
    pen.polygon(q(132, 88, 168, 88, 150, 117.5), fill=Y)
    pen.text((150 * k, 66 * k), '여기 서세요', font=bold(46 * k), fill=K, anchor='ms')
    return np.asarray(im.resize((900, 648), L)).copy()


@lru_cache(maxsize=4)
def dashed(k):
    """담을 자리 네모 (840×680)"""
    w, h = round(840 * k), round(680 * k)
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    pen = ImageDraw.Draw(im)
    for full, put in ((w, lambda a, b: ((a, 0, b, 7), (a, h - 8, b, h - 1))), (h, lambda a, b: ((0, a, 7, b), (w - 8, a, w - 1, b)))):
        n = max(3, round(full / 32)) | 1
        for i in range(0, n, 2):
            for r in put(round(full * i / n), round(full * (i + 1) / n) - 1):
                pen.rectangle(r, fill=(*YEL, 255))
    return np.asarray(im).copy()


def here(fr, spot, t):
    from .two import back
    x, y, k = spot.get('x', HERE_AT[0]), spot.get('y', HERE_AT[1]), spot.get('k') or 1
    if spot.get('frame'):
        paste(fr, dashed(round(k, 2)), x, y, 1, 0, min(1, (t * FPS + 1) / 6))
    else:
        w = 340 * k
        paste(fr, stand(), x, y - w * .24, w / 900 * back(t / .34))


def dress(frame, f, b, plan):
    """촬영 화면 한 장에 시리즈의 모든 것을 얹는다"""
    from . import two
    card = b['card'] if b['card'] and b['card']['at'] <= f < b['card']['end'] else None
    sec = lambda at: (f - at) / FPS
    if card and card['kind'] != 'steps':
        if card['kind'] in two.FULL:
            frame[:] = two.paper(dict(turn=two.CREAM).get(card['kind'], two.BLUE))
        else:
            frame[:] = cv2.convertScaleAbs(frame, alpha=1 - two.DIM[card['kind']] * (two.ease(sec(card['at']) / .15) if card['kind'] == 'why' else 1))
        two.DRAW[card['kind']](frame[SHIFT:], card, sec(card['at']), sec(card['first']), sec(card['second']))
    soften(frame)
    style = plan.get('look') or {}
    spot = style.get('logo') or {}
    if not spot.get('off'):
        art = two.corner(round(LOGO[2] * (spot.get('k') or 1)))
        paste(frame, art, spot.get('x', LOGO[0]) + art.shape[1] / 2, spot.get('y', LOGO[1]) + art.shape[0] / 2)
    top = b['block'].get('top')
    paste(frame, titled(*(top or (plan['title'], plan['place']))), W / 2, TITLE[0] + 110, .85 + .15 * two.back(sec(b['start']) / .25) if top else 1)
    if card and card['kind'] == 'steps':
        step(frame, card, f)
    if b['block'].get('here'):
        here(frame, b['block']['here'], sec(b['start']))
    two.extra_texts(frame, f, b)
    spot = b['put'].get('sub') or {}
    for s in b['says']:
        if s['at'] <= f < s['end']:
            paste(frame, caption(tuple(s['text']), b['block'].get('source') or '', spot.get('k') or 1), spot.get('x', SUB[0]), spot.get('y', SUB[1]))


# ── 끝 화면
@lru_cache(maxsize=1)
def weekly(width):
    """THE WEEKLY 와 한글 · 일본어 이름 (주소는 뺌)"""
    im = Image.open(HERE / 'lockup.png').convert('L').crop((2, 1, 842, 208))
    return look.white(np.asarray(im.resize((width, round(207 * width / 840)), L)))


def arrows(pen, x, y, w=21, h=31, gap=21.5):
    for i in range(4):
        q = x + i * gap
        pen.polygon([(q, y), (q + w, y + h / 2), (q, y + h)], fill=WHITE)


def ending(frame, series):
    """frame: 아무것도 얹지 않은 마지막 장면"""
    k = 1.06
    m = np.float32([[k, 0, W * (1 - k) / 2], [0, k, H * (1 - k) / 2]])
    small_ = cv2.resize(cv2.warpAffine(frame, m, (W, H), flags=cv2.INTER_LINEAR), (W // 4, H // 4), interpolation=cv2.INTER_AREA)
    im = Image.fromarray(cv2.resize(cv2.convertScaleAbs(cv2.GaussianBlur(small_, (0, 0), 3.5), alpha=.5), (W, H), interpolation=cv2.INTER_LINEAR))
    pen = ImageDraw.Draw(im)
    spaced(pen, W / 2, 516, CLOSE[series], bold(67), -.02, WHITE)
    face = look.font('Pretendard-Bold.woff2', 50)
    wide = spread(face, ASK, -.04)[1]
    spaced(pen, W / 2 - 59, 585, ASK, face, -.04, WHITE)
    arrows(pen, W / 2 - 59 + wide / 2 + 32, 553)
    spaced(pen, W / 2, 1510, SITE, look.font('Pretendard-Bold.woff2', 40), -.01, WHITE)
    out = np.asarray(im).copy()
    art = weekly(872)
    paste(out, art, W / 2, 830 + art.shape[0] / 2)
    return out


# ── 커버 (2160×3840)
I, P, S = ((0, 0, 3, 1), (1, 1, 1, 6), (0, 7, 3, 1)), ((1, 0, 4, 1), (0, 1, 1, 7), (5, 1, 1, 3), (1, 4, 4, 1)), ((1, 0, 5, 1), (0, 1, 1, 2.4), (1, 3.4, 4, 1), (5, 4.4, 1, 2.6), (0, 7, 5, 1))
C_, A, N = ((1, 0, 5, 1), (0, 1, 1, 6), (1, 7, 5, 1)), ((1, 0, 4, 1), (0, 1, 1, 7), (5, 1, 1, 7), (1, 4, 4, 1)), ((0, 0, 1, 8), (5, 0, 1, 8), (1, 1, 1, 1.6), (2, 2.6, 1, 1.6), (3, 4.2, 1, 1.6), (4, 5.8, 1, 1.6))


@lru_cache(maxsize=4)
def word(series):
    """기울인 노란 CURATION · ROUTE · TIPS · SPOT"""
    from . import cover as C
    letters = dict(zip('ROUTE', C.ROUTE), I=I, P=P, S=S, C=C_, A=A, N=N)
    u, x, put = C.UNIT * 4, 3, []
    for c in series.upper():
        put.append((x, letters[c]))
        x += (3 if c == 'I' else 6) + (.6 if len(series) > 5 else .9)
    im = Image.new('RGBA', (round((x + 3) * u), 16 * u), (0, 0, 0, 0))
    pen = ImageDraw.Draw(im)
    for pad, ink in ((C.EDGE, (*BLACK, 255)), (0, (255, 255, 0, 255))):
        for x0, letter in put:
            for a, b, w, h in letter:
                pen.rectangle([round(v * u) for v in (x0 + a - pad, 4 + b - pad, x0 + a + w + pad, 4 + b + h + pad)], fill=ink)
    im = im.rotate(C.LEAN, Image.Resampling.BICUBIC, expand=True)
    im = im.crop(im.getbbox())
    return im.resize((im.width // 4, im.height // 4), L)


def shaded(im):
    """3:4 로 잘린 화면의 위아래 끝부터 흐리고 어둡게"""
    y = np.arange(im.height) / 2
    d = np.maximum(0, np.minimum(y - 240, 1680 - y))
    mask = lambda v: Image.fromarray(np.repeat((255 * v).astype(np.uint8)[:, None], im.width, 1))
    small_ = np.asarray(im.resize((540, 960), L))
    im.paste(Image.fromarray(cv2.GaussianBlur(small_, (0, 0), 5)).resize(im.size, Image.Resampling.BILINEAR), (0, 0), mask(smooth(d, 330)))
    im.paste(INK, (0, 0), mask(.45 * smooth(d, 560)))


def tasks(pen, items):
    """할 일 셋. 먼저 할 일만 노랑"""
    for i, t in enumerate(items[:3]):
        x, y, h = 126, 1712 + i * 262, 226
        face = bold(small(bold, t, 140, 1560, 72))
        w = round(face.getlength(t)) + 308
        pen.rounded_rectangle((x - 12, y - 12, x + w + 12, y + h + 12), 76, fill=BLACK)
        pen.rounded_rectangle((x, y, x + w, y + h), 64, fill=WHITE if i else YEL)
        pen.ellipse((x + 40, y + 37, x + 192, y + 189), fill=BLACK)
        pen.text((x + 116, y + 113 + 120 * .356), str(i + 1), font=bold(120), fill=WHITE, anchor='ms')
        pen.text((x + 232, y + 114 + face.size * .356), t, font=face, fill=BLACK, anchor='ls')


def course(pen, stops):
    """걷는 순서: 번호를 선으로 잇고 세 번째(맛집)만 노랑"""
    stops, at = stops[:5], lambda i: 1712 + i * 168
    pen.rectangle((184, at(0) + 70, 207, at(len(stops) - 1) + 69), fill=BLACK)
    for i, t in enumerate(stops):
        face, y = bold(small(bold, t, 92, 760, 56)), at(i)
        w = round(face.getlength(t)) + 224
        pen.rounded_rectangle((116, y - 10, 126 + w + 10, y + 150), 80, fill=BLACK)
        pen.rounded_rectangle((126, y, 126 + w, y + 140), 70, fill=YEL if i == 2 else WHITE)
        pen.ellipse((142, y + 16, 250, y + 124), fill=BLACK)
        pen.text((196, y + 70 + 80 * .356), str(i + 1), font=bold(80), fill=WHITE, anchor='ms')
        pen.text((278, y + 70 + face.size * .356), t, font=face, fill=BLACK, anchor='ls')


def standing(im, pen, label, spot):
    """서는 자리와 자리 이름표"""
    k = (spot.get('k') or 1) * 660 / 900
    art = Image.fromarray(stand())
    art = art.resize((round(art.width * k), round(art.height * k)), L)
    x, y = spot.get('x', 280) * 2, spot.get('y', 1200) * 2
    im.paste(art, (round(x - art.width / 2), round(y - art.width * .6)), art)
    if not label:
        return
    face = bold(small(bold, label, 112, 1560, 60))
    w, x, y = round(face.getlength(label)) + 230, 126, 1712
    pen.rounded_rectangle((x - 10, y - 10, x + w + 10, y + 206), 62, fill=BLACK)
    pen.rounded_rectangle((x, y, x + w, y + 196), 54, fill=WHITE)
    pen.ellipse((x + 48, y + 40, x + 136, y + 128), fill=BLACK)
    pen.polygon([(x + 54, y + 104), (x + 130, y + 104), (x + 92, y + 164)], fill=BLACK)
    pen.ellipse((x + 75, y + 67, x + 109, y + 101), fill=WHITE)
    pen.text((x + 170, y + 100 + face.size * .356), label, font=face, fill=BLACK, anchor='ls')


def cover(photo, job, ring=None):
    """photo: 9:16 사진(RGB)"""
    from . import cover as C
    (w, h), series = C.SIZE, job['style']
    x, y, k = C.closer(ring)
    m = np.float32([[k * w / photo.shape[1], 0, -x * k * w], [0, k * h / photo.shape[0], -y * k * h]])
    im = Image.fromarray(cv2.warpAffine(photo, m, (w, h), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE))
    shaded(im)
    pen = ImageDraw.Draw(im)
    im.paste(WHITE, (890, 700), Image.fromarray(look.draw_mark(380)))
    # 제목 두 칸: What's 는 늘 같은 자리, 이름 칸은 오른쪽 끝(1996)에 맞추고 글 길이만큼 왼쪽으로
    name = (job.get('name') or '').strip()
    face = C.fit_tight(name, bold, 210, 1500, 90)
    wide, right = C.width(name, face), 1996
    left = max(326, min(860, round(right - wide - 170)))
    for box in ((164, 926, 1214, 1286), (left + 38, 1232, right + 38, 1580), (126, 892, 1176, 1252), (left, 1198, right, 1546)):
        C.box(pen, *box, 14)
    pen.rectangle((left, 1198, 1161, 1237), fill=WHITE)      # 두 칸이 이어지는 자리
    pen.rectangle((left + 14, 1238, 1161, 1251), fill=WHITE)
    C.tight(pen, (left + right - wide) / 2, 1372, name, face, BLACK, 1)
    top = C.art().crop((0, 0, C.art().width, 1300))          # What's 와 화살표만
    im.paste(top, (100, 902), top)
    tags = [t for t in job.get('tags') or [] if t]
    if series == 'route' and tags:
        course(pen, tags)
    if series == 'tips':
        tasks(pen, tags)
    if series == 'spot':
        standing(im, pen, tags[0] if tags else '', job.get('here') or {})
    # 아래 두 겹 상자와 글 세 줄
    x0, y0, x1, y1 = 126, 2708, 1988, 3140
    for n in (1, 0):
        C.box(pen, x0 + 46 * n, y0 - 52 * n, x1 + 46 * n, y1 - 52 * n, 12)
    for i in range(4):
        q, r = x0 + 58 + i * 40, y0 - 96
        pen.line([(q, r - 20), (q + 24, r), (q, r + 20), (q, r - 20), (q + 24, r)], fill=WHITE, width=5)
    lines = [t.strip() for t in job.get('lines') or [] if t.strip()][:3]
    for i, t in enumerate(lines):
        face = bold(small(bold, t, 82 if i else 100, x1 - x0 - 150, 48))
        pen.text((x0 + 76, y0 + 100 + (0, 122, 234)[i] + (0 if len(lines) > 2 else 56) + face.size * .356), t, font=face, fill=BLACK, anchor='ls')
    art = word(series)
    im.paste(art, (2034 - art.width, y0 + 36 - art.height), art)
    return im
