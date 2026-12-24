"""질문으로 여는 릴스의 커버. 한 편마다 모양이 다른 여러 장 가운데 사람이 고른다 (2026-12-24 대표 '커버는 다양하게 만들어서 선택할 수 있게해')
모양: ask 사진 한 장에 질문 · number 큰 숫자 · grid 네 칸 고르기 · lens 돋보기 · band 노란 판  (item '왓츠 아이템' 은 cover.py)
글 칸은 모두 같다: name 첫 줄 · lines[0] 둘째 줄 · lines[1] 맨 아래 한 줄 · tags[0..1] 숫자와 단위
글과 물건은 프로필 목록(위아래가 잘린 3:4 · 240~1680)에서도 다 보이는 자리에 둔다.
같은 그림을 src/lib/studio/reelCovers.ts 가 고르는 화면에 그린다. 한쪽을 고치면 함께 고칠 것."""
import cv2
import numpy as np

from .look import BLACK, H, W, WHITE, YELLOW, paste
from .two import canvas, corner, fitted, han, plate, pre, shadow, text

STYLES = ('ask', 'number', 'grid', 'lens', 'band')


def dim(photo, *stops):
    """세로 자리마다 사진이 보이는 정도 (y, 0..1)"""
    k = np.interp(np.arange(H), *zip(*stops))
    return cv2.multiply(photo, np.repeat(np.repeat((255 * k).astype(np.uint8)[:, None, None], W, 1), 3, 2), scale=1 / 255)


def crop(photo, w, h, ring=None):
    """물건을 가운데로 당겨 w×h 로. 물건을 모르면 가운데"""
    r = ring or dict(x=.5, y=.5, w=1, h=1)
    zoom = float(np.clip(max(r['w'] * W / w, r['h'] * H / h) * 1.25, .55, min(W / w, H / h)))
    a, b = w * zoom, h * zoom
    x, y = int(np.clip(r['x'] * W - a / 2, 0, W - a)), int(np.clip(r['y'] * H - b / 2, 0, H - b))
    return cv2.resize(photo[y:y + int(b), x:x + int(a)], (w, h), interpolation=cv2.INTER_AREA if zoom > 1 else cv2.INTER_CUBIC)


def logo(fr, y, w=190):
    paste(fr, shadow(corner(w), 8, 4, .6), 540, y)


def titles(fr, c, y, most=230, lean=-3):
    """두 줄 제목: 첫 줄 흰색, 둘째 줄 노란색. 다음 줄이 올 높이를 돌려준다"""
    for s, ink in ((c['name'], WHITE), (line(c, 0), YELLOW)):
        if s:
            size = fitted(s, most, 960)
            paste(fr, shadow(text(s, size, ink, max(10, size // 13)), 12, 10, .55), 540, y, 1, lean)
            y += round(size * 1.12)
    return y


def line(c, n):
    rows = c.get('lines') or []
    return (rows[n] if len(rows) > n else '').strip()


def tag(c, n):
    rows = c.get('tags') or []
    return (rows[n] if len(rows) > n else '').strip()


def foot(fr, c):
    if line(c, 1):
        s = line(c, 1)
        paste(fr, shadow(plate(s, fitted(s, 46, 940, lambda n: pre(n, 'ExtraBold')), BLACK, (*WHITE, 255), 28, 16, 6, True), 10, 8, .4), 540, 1615)


def burst(fr, c):
    value, unit = tag(c, 0), tag(c, 1)
    if not value:
        return
    im, pen = canvas(330, 330)
    a = np.arange(36) * np.pi / 18
    pen.polygon([(165 + r * np.cos(t), 165 + r * np.sin(t)) for r, t in zip(np.where(np.arange(36) % 2, 138, 160), a)], fill=(*YELLOW, 255))
    pen.text((165, 140 if unit else 165), value, font=han(fitted(value, 88, 250)), fill=BLACK, anchor='mm')
    if unit:
        pen.text((165, 212), unit, font=han(fitted(unit, 52, 170)), fill=BLACK, anchor='mm')
    paste(fr, shadow(np.asarray(im).copy(), 12, 10), 880, 1430, 1, 10)


def ask(photos, rings, c):
    fr = dim(photos[0], (0, .45), (1000, 1), (1450, 1), (H, .45))
    r = rings[0]
    if r:
        # 손으로 두른 듯한 동그라미
        t = np.linspace(-2.2, 4.45, 120)
        wobble = 1 + .035 * np.sin(t * 1.7) + .012 * (t + 2.2)
        rx, ry = np.clip(r['w'] * W * .58, 120, 470), np.clip(r['h'] * H * .58, 110, 400)
        mid = np.clip(r['x'] * W, rx * 1.09 + 24, W - rx * 1.09 - 24)   # 화면 밖으로 나가지 않게
        # 제목(930 위)과 겹치지 않게 아래쪽만 두른다
        foot_y = r['y'] * H + ry
        top_y = max(r['y'] * H - ry, 930)
        low, ry = (top_y + foot_y) / 2, max(110, (foot_y - top_y) / 2)
        dots = np.stack([mid + rx * wobble * np.cos(t), low + ry * wobble * np.sin(t)], 1).round().astype(np.int32)
        for color, wide in ((BLACK, 24), (YELLOW, 14)):
            cv2.polylines(fr, [dots], False, color, wide, cv2.LINE_AA)
    logo(fr, 372)
    titles(fr, c, 560)
    burst(fr, c)
    foot(fr, c)
    return fr


def number(photos, rings, c):
    fr = dim(photos[0], (0, .4), (H, .4))
    logo(fr, 330)
    if c['name']:
        s = c['name']
        paste(fr, plate(s, fitted(s, 110, 900), WHITE, (*BLACK, 255), 24, 16, 10), 540, 520)
    value, unit = tag(c, 0), tag(c, 1)
    size = fitted(value, 460, 960)
    paste(fr, shadow(text(value, size, YELLOW, max(12, size // 18)), 12, 10, .55), 540, 830, 1, -3)
    if unit:
        paste(fr, shadow(text(unit, 150, YELLOW, 11), 12, 10, .55), 540, 830 + size * .46 + 110, 1, -3)
    s = line(c, 0)
    if s:
        paste(fr, shadow(text(s, fitted(s, 150, 960), WHITE, 11), 12, 10, .55), 540, 1370, 1, -3)
    foot(fr, c)
    return fr


def grid(photos, rings, c):
    fr = np.full((H, W, 3), 255, np.uint8)
    for i in range(4):
        n = i % len(photos)
        x, y = i % 2 * 544, i // 2 * 964
        fr[y:y + 956, x:x + 536] = crop(photos[n], 536, 956, rings[n])
    logo_plate(fr, 640)
    titles(fr, c, 840)
    foot(fr, c)
    return fr


def logo_plate(fr, y):
    im, pen = canvas(230, 100)
    pen.rounded_rectangle((0, 0, 229, 99), 8, fill=(*BLACK, 255))
    paste(fr, shadow(np.asarray(im).copy(), 8, 4, .4), 540, y)
    paste(fr, corner(170), 540, y)


def lens(photos, rings, c):
    fr = dim(photos[0], (0, .35), (H, .35))
    r, mid = 350, 1180
    im, pen = canvas(2 * r, 2 * r)
    pen.ellipse((0, 0, 2 * r - 1, 2 * r - 1), fill=(255, 255, 255, 255))
    round_ = np.asarray(im).copy()
    round_[..., :3] = crop(photos[0], 2 * r, 2 * r, rings[0])
    # 손잡이
    for color, wide in ((BLACK, 84), (YELLOW, 60)):
        cv2.line(fr, (540 + 245, mid + 245), (540 + 345, mid + 345), color, wide, cv2.LINE_AA)
    cv2.circle(fr, (540, mid), r + 26, BLACK, -1, cv2.LINE_AA)
    cv2.circle(fr, (540, mid), r + 18, YELLOW, -1, cv2.LINE_AA)
    paste(fr, round_, 540, mid)
    logo(fr, 330)
    titles(fr, c, 480, 190)
    foot(fr, c)
    return fr


def band(photos, rings, c):
    """사진은 그대로 두고 아래 노란 판에 검은 글. 그림자도 기울임도 없는 차분한 모양"""
    fr = dim(photos[0], (0, .55), (420, 1), (H, 1))
    logo(fr, 330)
    rows = [(s, fitted(s, 170, 920)) for s in (c['name'], line(c, 0)) if s]
    small = line(c, 1)
    high = 70 + sum(round(size * 1.16) for _, size in rows) + (90 if small else 0) + 40
    top = 1680 - high
    fr[top:] = YELLOW
    y = top + 60
    for s, size in rows:
        paste(fr, text(s, size, BLACK), 540, y + size * .58)
        y += round(size * 1.16)
    if small:
        cv2.rectangle(fr, (80, y + 12), (1000, y + 16), BLACK, -1)
        art = plate(small, fitted(small, 46, 900, lambda n: pre(n, 'ExtraBold')), BLACK, (*YELLOW, 255), 0, 6, 0, True)
        paste(fr, art, 540, y + 62)
    return fr


DRAW = dict(ask=ask, number=number, grid=grid, lens=lens, band=band)


def draw(style, photos, rings, c):
    return DRAW.get(style, ask)(photos, rings, c)
