"""여는 화면 · 닫는 화면의 움직임. 모양은 기존 인스타그램 표지("What's ○○ ITEM")와 노란 THE WEEKLY 화면 그대로.
그림은 한 번만 그려 두고, 프레임마다 자리 · 크기 · 기울기만 바꿔 얹는다."""
from functools import lru_cache

import cv2
import numpy as np
from PIL import Image, ImageDraw

from . import look
from .look import H, HERE, W, YELLOW

INTRO_BEATS, OUTRO_BEATS = 6, 5
WHITE, BLACK = (255, 255, 255), (0, 0, 0)
PIXELS = {'I': ('111', '010', '010', '010', '010', '010', '111'), 'T': ('11111', '00100', '00100', '00100', '00100', '00100', '00100'),
          'E': ('11111', '10000', '10000', '11110', '10000', '10000', '11111'), 'M': ('10001', '11011', '10101', '10101', '10001', '10001', '10001')}


def ease(t):
    return 1 - (1 - min(1.0, max(0.0, t))) ** 3


def spring(t):
    """0에서 1로, 살짝 넘쳤다가 돌아온다"""
    t = max(0.0, t)
    return 1 - np.exp(-6.5 * t) * np.cos(9.5 * t) if t < 1.2 else 1.0


def paste(frame, art, cx, cy, scale=1.0, angle=0.0, opacity=1.0):
    """art: RGBA. 가운데를 (cx, cy)에 맞춘다"""
    if scale <= .01 or opacity <= 0:
        return
    h, w = art.shape[:2]
    if abs(scale - 1) > .002 or abs(angle) > .05:
        m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, scale)
        c, s = abs(m[0, 0]), abs(m[0, 1])
        nw, nh = int(w * c + h * s) + 2, int(w * s + h * c) + 2
        m[:, 2] += (nw / 2 - w / 2, nh / 2 - h / 2)
        art, w, h = cv2.warpAffine(art, m, (nw, nh), flags=cv2.INTER_AREA if scale < 1 else cv2.INTER_LINEAR), nw, nh
    x, y = round(cx - w / 2), round(cy - h / 2)
    x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + w), min(H, y + h)
    if x0 >= x1 or y0 >= y1:
        return
    part = art[y0 - y:y1 - y, x0 - x:x1 - x]
    a = part[..., 3:].astype(np.float32) * (opacity / 255)
    box = frame[y0:y1, x0:x1]
    box[:] = (box * (1 - a) + part[..., :3] * a).astype(np.uint8)


def plate(text, face, pad, depth, stroke=0):
    """검은 테 흰 판 + 뒤에 겹친 판 (표지의 제목 칸)"""
    tw, th = face.getlength(text) + stroke * 2, face.size
    w, h = round(tw + pad * 2), round(th * 1.32 + pad)
    im = Image.new('RGBA', (w + depth + 8, h + depth + 8))
    pen = ImageDraw.Draw(im)
    for d in ((depth, 0) if depth else (0,)):
        pen.rectangle((d, d, d + w, d + h), fill=WHITE + (255,), outline=BLACK + (255,), width=8)
    pen.text((w / 2, h / 2), text, font=face, fill=BLACK + (255,), anchor='mm', stroke_width=stroke, stroke_fill=BLACK + (255,))
    return np.asarray(im)


def sticker(word='ITEM', cell=15):
    rows = ['0'.join(PIXELS[c][r] for c in word) for r in range(7)]
    w, h = len(rows[0]) * cell, 7 * cell
    im = Image.new('RGBA', (w + cell * 3, h + cell * 3))
    pen = ImageDraw.Draw(im)
    pen.rectangle((0, 0, im.width, im.height), fill=(20, 20, 20, 255))
    for y, row in enumerate(rows):
        for x, on in enumerate(row):
            if on == '1':
                at = (x * cell + cell * 1.5, y * cell + cell * 1.5)
                pen.rectangle((*at, at[0] + cell - 1, at[1] + cell - 1), fill=YELLOW + (255,))
    return np.asarray(im)


def pointer():
    im = Image.new('RGBA', (110, 110))
    pen = ImageDraw.Draw(im)
    pts = [(12, 8), (12, 84), (32, 66), (46, 98), (62, 91), (48, 60), (76, 60)]
    pen.polygon(pts, fill=WHITE + (255,))
    pen.line(pts + pts[:2], fill=BLACK + (255,), width=7, joint='curve')
    return np.asarray(im)


def info(lines):
    face = look.font('Pretendard-ExtraBold.woff2', 36)
    for size in range(36, 25, -2):
        face = look.font('Pretendard-ExtraBold.woff2', size)
        if max(face.getlength(x) for x in lines) <= 780:
            break
    w, h = 860, 56 + 48 * len(lines)
    im = Image.new('RGBA', (w + 8, h + 8))
    pen = ImageDraw.Draw(im)
    pen.rectangle((0, 0, w, h), fill=WHITE + (255,), outline=BLACK + (255,), width=7)
    for i, line in enumerate(lines):
        pen.text((40, 28 + 48 * i + 24), line, font=face, fill=BLACK + (255,), anchor='lm')
    empty = Image.new('RGBA', im.size)
    ImageDraw.Draw(empty).rectangle((0, 0, w, h), fill=WHITE + (255,), outline=BLACK + (255,), width=7)
    return np.asarray(im), np.asarray(empty)


class Intro:
    """0.0초 What's → 이름 → ITEM 도장 → 안내 칸 → 마우스가 와서 누르기"""

    def __init__(self, name, tags, lines):
        self.lead = plate('What’s', look.body_font(124), 34, 14, 3)
        self.name = plate(name, look.fit(name, look.title_font, 104, 640, 56), 38, 14)
        self.item, self.arrow = sticker(), pointer()
        self.card, self.empty = info(lines) if lines else (None, None)
        face = look.font('Pretendard-ExtraBold.woff2', 30)
        self.tags = []
        for i, tag in enumerate(tags[:6]):
            im = Image.new('RGBA', (240, 46))
            ImageDraw.Draw(im).text((2, 23), tag, font=face, fill=WHITE + (255,), anchor='lm', stroke_width=2, stroke_fill=(0, 0, 0, 170))
            self.tags.append((np.asarray(im), i))
        mark = look.logo()
        self.mark = np.dstack([np.full((*mark.shape, 3), 255, np.uint8), mark])
        cell = 27
        yy, xx = np.mgrid[H - 2 * cell:H, 0:W]
        self.check = ((yy - (H - 2 * cell)) // cell + xx // cell) % 2 == 0

    def draw(self, frame, t, total):
        frame[:] = (frame * np.uint16(150) >> 8).astype(np.uint8)
        s = t / 30
        strip = frame[-self.check.shape[0]:]
        roll = np.roll(self.check, t * 2, axis=1)
        strip[roll], strip[~roll] = YELLOW, WHITE
        paste(frame, self.mark, W / 2, 360)
        # 첫 프레임부터 보이게: What's 는 이미 튀어나오는 중
        k = spring(s / .55 + .22)
        lw = self.lead.shape[1]
        left = 66
        paste(frame, self.lead, left + lw / 2, 530, k, -4 * (1 - min(1, k)))
        k = ease((s - .16) / .28)
        nw = self.name.shape[1]
        right = W - 66
        if k > 0:
            paste(frame, self.name, right - nw / 2 + (1 - k) * 900, 690, 1, 0)
        for art, i in self.tags:
            k = ease((s - .38 - .05 * i) / .2)
            paste(frame, art, left + lw + 34 + (i // 3) * 220 + 120, 478 + (i % 3) * 38 + 14 * (1 - k), 1, 0, k)
        if self.card is not None:
            k = spring((s - .62) / .5)
            if s > .62:
                y = 1500 + (1 - min(1, ease((s - .62) / .3))) * 700
                for d in (2, 1):
                    paste(frame, self.empty, W / 2 + 26 * d * k, y - 26 * d * k)
                paste(frame, self.card, W / 2, y)
        if s > .5:
            hit = ease((s - .5) / .16)
            paste(frame, self.item, 800, 1180, 2.4 - 1.4 * hit, 16 + 14 * (1 - hit), hit)
        k = ease((s - 1.3) / .5)
        press = 1 - .22 * np.exp(-((s - 1.9) / .06) ** 2)
        paste(frame, self.arrow, 1010 - 800 * k, 1000 - 180 * k, press, 0, min(1, k * 4))


@lru_cache(maxsize=1)
def lockup():
    """THE WEEKLY · 더위클리 줄 · 주소 — 기존 릴스 끝 화면에서 뜬 모양"""
    return np.asarray(Image.open(HERE / 'lockup.png').convert('L'))


# lockup.png 안의 줄 자리 (위에서부터 로고 · 두 나라 말 · 주소)
ROWS = ((0, 132), (150, 225), (280, 327))


def outro(frame, t, total):
    """노란 칸들이 아래에서 차오르고 로고 글자가 올라온다"""
    cols, cell = 8, W // 8
    for i in range(cols):
        up = ease((t - (i % 4) * 1.2) / 8)
        top = round(H * (1 - up))
        if up > 0:
            frame[top:, i * cell:(i + 1) * cell] = YELLOW
    art = lockup()
    x, y = (W - art.shape[1]) // 2, 795
    for n, (a, b) in enumerate(ROWS):
        part, step = art[a:b], (8, 17, 22)[n]
        if t < step:
            continue
        cover = np.zeros(part.shape, np.uint8)
        if n == 0:
            parts = 10
            for i in range(parts):
                p0, p1 = part.shape[1] * i // parts, part.shape[1] * (i + 1) // parts
                off = round((b - a) * (1 - ease((t - step - i * .8) / 9)))
                if off < b - a:
                    cover[off:, p0:p1] = part[:b - a - off, p0:p1]
        else:
            shown = round(part.shape[1] * ease((t - step) / 12))
            cover[:, :shown] = part[:, :shown]
        dark = 1 - cover[..., None].astype(np.float32) / 255
        box = frame[y + a:y + b, x:x + part.shape[1]]
        box[:] = (box * dark).astype(np.uint8)
