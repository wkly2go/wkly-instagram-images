"""'왓츠 아이템'(What's ITEM) 표지 — 공간 소개 릴스가 늘 쓰는 모양. 바뀌는 것은 사진과 글뿐이다.
  python -m reel.cover cover.json out.png [small.jpg]   (2160×3840 · 미리보기 720×1280)
  2026-12-24 대표 '커버를 첨부 이미지처럼(듀오마트 릴스) · 하단은 루트로' — 새 릴스(style 'item')는 노란 ROUTE 모양(route_cover). 아래 draw 는 예전 왓츠 아이템 편을 고쳐 만들 때만.
cover.json: {photo: 사진 경로 또는 {clip: 영상 경로, at: 초}, people: 방문객 얼굴 흐림,
             name: 팝업 이름, tags: [눈여겨볼 것 여섯까지], lines: [한 줄 소개, 기간, 해시태그]}
  style 이 있으면(item 말고) 질문으로 여는 릴스의 커버를 1080×1920 으로 그린다 (hooks.py). photos: [{clip, at, people, ring}]
  python -m reel.cover photos.json out.jpg --strip     커버에 쓸 사진들을 540×960 으로 옆으로 이은 한 장. AI 에게 보일 out.0.jpg … 도 만든다(얼굴 늘 가림)"""
import json
import sys
from functools import lru_cache

import cv2
import numpy as np
from PIL import Image, ImageDraw

from . import hooks, look, series
from .look import BLACK, HERE, WHITE
from .shots import FaceBlur, brighten, lift, still

SIZE = (2160, 3840)
TIGHT = .03            # 글자 사이를 좁히는 정도
# 맨 위는 검정, 아래로 갈수록 사진이 드러난다 (높이, 사진이 보이는 정도)
SHADE = ((540, 0), (660, .13), (720, .25), (840, .41), (960, .53), (1080, .65), (1200, .76), (1380, .92), (1560, 1))


def box(pen, x0, y0, x1, y1, line):
    pen.rectangle((x0, y0, x1 - 1, y1 - 1), fill=WHITE, outline=BLACK, width=line)


def width(text, face):
    return face.getlength(text) - face.size * TIGHT * max(0, len(text) - 1)


def tight(pen, x, y, text, face, fill, bold=0):
    """글자 사이를 조금 좁혀 쓴다"""
    for i, c in enumerate(text):
        pen.text((x + face.getlength(text[:i]) - face.size * TIGHT * i, y), c, font=face, fill=fill, anchor='lm', stroke_width=bold, stroke_fill=fill)


@lru_cache(maxsize=1)
def art():
    """'What's' 글자 · 화살표 · 노란 ITEM · 세모 줄"""
    return Image.open(HERE / 'cover.png').convert('RGBA')


def backdrop(photo):
    """사진(RGB)을 세로 화면에 꽉 채우고 위쪽을 어둡게"""
    w, h = SIZE
    k = max(w / photo.shape[1], h / photo.shape[0])
    big = cv2.resize(photo, None, fx=k, fy=k, interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_LANCZOS4)
    y, x = (big.shape[0] - h) // 2, (big.shape[1] - w) // 2
    show = np.interp(np.arange(h), *zip(*SHADE))[:, None, None]
    return Image.fromarray((big[y:y + h, x:x + w] * show).astype(np.uint8))


def titles(im, name):
    """로고와 제목 두 칸"""
    pen = ImageDraw.Draw(im)
    mark = Image.fromarray(look.logo()).resize((392, round(look.logo().shape[0] * 392 / look.logo().shape[1])), Image.Resampling.LANCZOS)
    im.paste(WHITE, (884, 644), mark)

    # 제목 두 칸
    box(pen, 164, 904, 1214, 1264, 14)
    box(pen, 126, 870, 1176, 1230, 14)
    face = look.fit(name, look.title_font, 216, 1190, 72)
    right = max(1400, min(2008, round(674 + 84 + width(name, face) + 116)))
    box(pen, 712, 1210, right + 38, 1558, 14)
    box(pen, 674, 1176, right, 1524, 14)
    pen.rectangle((674, 1176, 1161, 1215), fill=WHITE)      # 두 칸이 이어지는 자리
    pen.rectangle((688, 1216, 1161, 1229), fill=WHITE)
    tight(pen, 750, 1350, name, face, BLACK, 1)


def draw(photo, name, tags=(), lines=()):
    im = backdrop(photo)
    titles(im, name)
    pen = ImageDraw.Draw(im)

    # 눈여겨볼 것 (세 줄 · 두 칸)
    small, x = look.font('Pretendard-Regular.woff2', 54), 1252
    for column in (tags[:3], tags[3:6]):
        for i, tag in enumerate(column):
            tight(pen, x, 952 + 68 * i, tag, small, WHITE, 1)
        x += max([width(t, small) for t in column] or [0]) + 46

    # 소개 · 기간 · 해시태그
    for x, y in ((269, 2798), (223, 2851), (176, 2903)):
        box(pen, x, y, x + 1715, y + 342, 10)
    lines = [t for t in lines if t][:3]
    face = look.font('Pretendard-Bold.woff2', 64)
    for size in range(64, 43, -2):
        face = look.font('Pretendard-Bold.woff2', size)
        if max([face.getlength(t) for t in lines] or [0]) <= 1560:
            break
    for i, line in enumerate(lines):
        pen.text((256, 2982 + 93 * i + (3 - len(lines)) * 46), line, font=face, fill=BLACK, anchor='lm')

    for y in (0, 1):
        for x in range(1 - y, 42, 2):
            pen.rectangle((x * 52, 3736 + y * 52, x * 52 + 51, 3787 + y * 52), fill=look.YELLOW)
    im.paste(art(), (100, 880), art())
    return im


# 듀오마트 릴스(2026-12-23 게시)의 커버 — 그림 · 자리는 src/lib/studio/reelCovers.ts drawRoute 와 같게
# 2026-12-24 대표 '커버를 밝게': 위쪽 검은 그늘은 없애고 로고 뒤만 옅게 어둡게 (왼쪽, 위, 오른쪽, 아래)
VEIL, DEEP = ((870, 640, 1290, 775),), .35
PLATE = 1050, 360       # 제목 두 칸의 크기
# 한 칸 단위 (x, y, 가로, 세로): 가로 6 · 세로 8칸, 꼭짓점만 닿는 픽셀 글자
ROUTE = (((1, 0, 4, 1), (0, 1, 1, 7), (5, 1, 1, 3), (1, 4, 4, 1), (5, 5, 1, 3)),
         ((1, 0, 4, 1), (0, 1, 1, 6), (5, 1, 1, 6), (1, 7, 4, 1)),
         ((0, 0, 1, 7), (5, 0, 1, 7), (1, 7, 4, 1)),
         ((0, 0, 6, 1), (2.5, 1, 1.1, 7)),
         ((1, 0, 5, 1), (0, 1, 1, 6), (1, 3.4, 4.4, 1), (1, 7, 5, 1)))
UNIT, LEAN, EDGE, PITCH, SPOT = 24, 17.5, 1.4, 6.9, (1579, 3033)


@lru_cache(maxsize=1)
def route():
    """노란 ROUTE. 네 배로 그려 기울인 뒤 줄인다"""
    u = UNIT * 4
    im = Image.new('RGBA', (40 * u, 16 * u), (0, 0, 0, 0))
    pen = ImageDraw.Draw(im)
    for pad, ink in ((EDGE, (*BLACK, 255)), (0, (*look.YELLOW, 255))):
        for i, letter in enumerate(ROUTE):
            for x, y, w, h in letter:
                x0, y0 = 3 + i * PITCH + x, 4 + y
                pen.rectangle([round(v * u) for v in (x0 - pad, y0 - pad, x0 + w + pad, y0 + h + pad)], fill=ink)
    im = im.rotate(LEAN, Image.Resampling.BICUBIC, expand=True)
    im = im.crop(im.getbbox())
    return im.resize((im.width // 4, im.height // 4), Image.Resampling.LANCZOS)


def closer(ring):
    """물건(가운데와 크기 비율)이 제목 아래를 크게 채우게 사진에서 쓸 자리: (왼쪽, 위, 배율). 물건을 모르면 사진 그대로"""
    if not ring:
        return 0, 0, 1
    k = float(np.clip(min(.92 / ring['w'], .56 / ring['h']), 1, 2))
    x, y = np.clip(ring['x'] - .5 / k, 0, 1 - 1 / k), np.clip(ring['y'] - .68 / k, 0, 1 - 1 / k)
    return float(x), float(y), k


def names(im, name, slogan=''):
    """로고 · 제목 두 칸 (2026-12-24 대표 '상부 왓츠는 고정 · 아래는 브랜드명과 슬로건 · 박스는 오른쪽 끝에서 시작 · 텍스트는 중앙 정렬',
    2026-12-25 '브랜드명있는 박스 사이즈는 왓츠와 동일'). 두 칸은 늘 같은 크기 · 같은 자리(아래 칸은 화면 오른쪽 끝)이고, 글이 칸에 맞춰 작아진다"""
    pen = ImageDraw.Draw(im)
    mark = Image.fromarray(look.logo()).resize((392, round(look.logo().shape[0] * 392 / look.logo().shape[1])), Image.Resampling.LANCZOS)
    im.paste(WHITE, (884, 644), mark)
    left, top = SIZE[0] - PLATE[0], 870 + PLATE[1] - 54
    for x, y in ((126, 870), (left, top)):
        box(pen, x + 38, y + 34, x + 38 + PLATE[0], y + 34 + PLATE[1], 14)
        box(pen, x, y, x + PLATE[0], y + PLATE[1], 14)
    pen.rectangle((left, top, 1161, top + 39), fill=WHITE)      # 두 칸이 이어지는 자리
    big = fit_tight(name, look.title_font, 196 if slogan else 216, 930, 72)
    small = fit_tight(slogan, lambda n: look.font('Pretendard-Bold.woff2', n), 96, 930, 48)
    mid = left + PLATE[0] / 2
    tight(pen, mid - width(name, big) / 2, top + (136 if slogan else 180), name, big, BLACK, 1)
    if slogan:
        tight(pen, mid - width(slogan, small) / 2, top + 278, slogan, small, BLACK)


def fit_tight(text, face, size, limit, low):
    while size > low and width(text, face(size)) > limit:
        size -= 2
    return face(size)


def route_cover(photo, name, lines=(), ring=None):
    w, h = SIZE
    x, y, k = closer(ring)
    m = np.float32([[k * w / photo.shape[1], 0, -x * k * w], [0, k * h / photo.shape[0], -y * k * h]])
    big = cv2.warpAffine(photo, m, (w, h), flags=cv2.INTER_LANCZOS4, borderMode=cv2.BORDER_REPLICATE)
    veil = np.zeros((h // 8, w // 8), np.uint8)
    for x0, y0, x1, y1 in VEIL:
        cv2.rectangle(veil, (x0 // 8, y0 // 8), (x1 // 8, y1 // 8), 255, -1)
    keep = (255 - cv2.resize(cv2.GaussianBlur(veil, (0, 0), 9), (w, h)) * DEEP).astype(np.uint8)
    im = Image.fromarray(cv2.multiply(big, cv2.merge([keep] * 3), scale=1 / 255))
    names(im, name.strip(), next((t.strip() for t in lines if t.strip()), ''))
    top = art().crop((0, 0, art().width, 1300))        # What's 와 화살표만
    im.paste(top, (100, 880), top)
    im.paste(route(), (SPOT[0] - route().width // 2, SPOT[1] - route().height // 2), route())
    return im


def pick(photo, people, size=SIZE, clear=None, bright=True):
    im = still(photo['clip'], photo.get('at') or 0, size) if isinstance(photo, dict) else np.asarray(Image.open(photo).convert('RGB'))
    if people:
        im = im.copy()
        p = photo if isinstance(photo, dict) else {}
        FaceBlur()(im, p.get('at') or 0, clear or p.get('clear'))
    return brighten(im, lift(im, .85, .6, 1.35), 1.2) if bright else im


def strip(spec, out):
    shots = json.loads(open(spec, encoding='utf-8').read())['photos']
    row = []
    for n, p in enumerate(shots):
        im = pick(p, p.get('people'), (look.W, look.H))
        row.append(cv2.resize(im, (540, 960), interpolation=cv2.INTER_AREA))
        safe = row[-1] if p.get('people') else cv2.resize(pick(p, True, (look.W, look.H)), (540, 960), interpolation=cv2.INTER_AREA)
        Image.fromarray(safe).save(f'{out[:-4]}.{n}.jpg', quality=82)
    Image.fromarray(np.hstack(row)).save(out, quality=84)


def main(spec, out, small=None):
    job = json.loads(open(spec, encoding='utf-8').read())
    if job.get('style') in series.SERIES:
        im = series.cover(pick(job['photo'], job.get('people'), clear=job.get('clear')), job, job.get('ring'))
    elif job.get('style') not in (None, 'item'):
        shots = job['photos']
        im = Image.fromarray(hooks.draw(job['style'], [pick(p, p.get('people'), (look.W, look.H)) for p in shots], [p.get('ring') for p in shots], job))
    elif job.get('style') == 'item':
        im = route_cover(pick(job['photo'], job.get('people'), clear=job.get('clear')), job['name'], job.get('lines') or [], job.get('ring'))
    else:
        im = draw(pick(job['photo'], job.get('people'), bright=False), job['name'], job.get('tags') or [], job.get('lines') or [])
    im.save(out)
    if small:
        im.resize((720, 1280), Image.Resampling.LANCZOS).save(small, quality=86)


if __name__ == '__main__':
    if sys.argv[3:4] == ['--strip']:
        strip(*sys.argv[1:3])
    else:
        main(*sys.argv[1:4])
