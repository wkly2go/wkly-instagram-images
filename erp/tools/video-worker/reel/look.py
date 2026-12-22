"""기존 인스타그램 릴스 모양 (@theweekly_magazine 팝업 아이템 · 2026-12).
노란 WKLY 로고 · 아래 체크 띠 · 글꼴과 색. 큰 자막과 장 화면은 kinetic.py, 여닫는 화면은 motion.py."""
import re
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H, FPS = 1080, 1920, 30
YELLOW, WHITE, BLACK = (255, 255, 0), (255, 255, 255), (0, 0, 0)
HERE = Path(__file__).resolve().parent
FONTS = [HERE / 'fonts', HERE.parents[2] / 'public/fonts/board', HERE]


@lru_cache(maxsize=32)
def font(name, size):
    for folder in FONTS:
        if (folder / name).exists():
            return ImageFont.truetype(str(folder / name), size)
    raise FileNotFoundError(f'글꼴이 없습니다: {name}')


def title_font(size=80):
    return font('Pretendard-ExtraBold.woff2', size)


def body_font(size=44):
    return font('D2Coding-Bold.woff2', size)


def fit(text, make, size, limit, low):
    while size > low and make(size).getlength(text) > limit:
        size -= 2
    return make(size)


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


def syllables(text):
    return max(1, len(re.sub(r'[^가-힣A-Za-z0-9]', '', text)))


@lru_cache(maxsize=1)
def logo():
    scale, width = 4, 205
    k = width * scale / 320
    im = Image.new('L', (width * scale, round(101.03 * k)))
    pen = ImageDraw.Draw(im)
    for shape in ([(301.5, 0), (320, 0), (320, 18.5), (301.5, 18.5)],
                  [(280.9, 21.9), (280.9, 49.9), (276.5, 49.9), (276.5, 21.9), (237.4, 21.9), (258.8, 73.8), (258.8, 99.5), (298.5, 99.5), (298.5, 74.7), (320, 21.9)],
                  [(226.6, 21.9), (226.6, 60.7), (248.5, 60.7), (248.5, 99.5), (188.2, 99.5), (188.2, 21.9)],
                  [(183.3, 21.9), (154.6, 60.4), (183.3, 99.5), (107.8, 99.5), (107.8, 21.9)],
                  [(0, 21.9), (0, 66.8), (30.9, 101), (53, 76.7), (42, 60.4), (44, 59), (72.3, 101), (102.8, 67.8), (102.8, 21.9)]):
        pen.polygon([(x * k, y * k) for x, y in shape], fill=255)
    return np.asarray(im.resize((width, round(101.03 * width / 320)), Image.Resampling.LANCZOS))


@lru_cache(maxsize=1)
def logo_shadow():
    return cv2.GaussianBlur(cv2.dilate(logo(), np.ones((5, 5), np.uint8)), (0, 0), 5).astype(np.float32) / 255 * .45


@lru_cache(maxsize=1)
def strip_check():
    cell = 27
    yy, xx = np.mgrid[H - 2 * cell:H, 0:W]
    return ((yy - (H - 2 * cell)) // cell + xx // cell) % 2 == 0


def base(frame, f=0):
    """왼쪽 위 로고 · 맨 아래 흐르는 체크 띠. 화면은 어둡게 덮지 않는다"""
    check = np.roll(strip_check(), f * 2, axis=1)
    strip = frame[-check.shape[0]:]
    strip[check], strip[~check] = YELLOW, BLACK
    mark = logo()
    y, x = 298, 70
    box = frame[y:y + mark.shape[0], x:x + mark.shape[1]].astype(np.float32)
    a = mark[..., None] / 255
    box *= 1 - logo_shadow()[..., None]
    frame[y:y + mark.shape[0], x:x + mark.shape[1]] = (box * (1 - a) + np.float32(YELLOW) * a).astype(np.uint8)
