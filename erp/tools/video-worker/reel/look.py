"""기존 인스타그램 릴스 모양 (@theweekly_magazine 팝업 아이템 · 2026-12).
흰 WKLY 로고 · 노란 제목 · 아래 체크 띠 · 끝 화면. 글은 조용히 나타나고, 이야기는 목소리가 이끈다."""
import re
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H, FPS = 1080, 1920, 30
YELLOW, WHITE, BLACK = (255, 255, 0), (255, 255, 255), (0, 0, 0)
INK = WHITE   # 영상 위에 얹는 글(제목 · 이름 · 안내 · 자막)은 모두 이 한 가지 색 (2026-12-23 대표 '한가지 색으로 통일해'). 노랑은 아래 띠와 끝 화면에만
HERE = Path(__file__).resolve().parent
FONTS = [HERE / 'fonts', HERE.parents[2] / 'public/fonts/board', HERE.parents[2] / 'public/studio/reel', HERE]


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


def shaded(text, face, color):
    """글자 한 줄. 밝은 바탕에서도 읽히게 뒤만 부드럽게 어둡게"""
    pad = 26
    ink = Image.new('L', (round(face.getlength(text)) + pad * 2, round(face.size * 1.3) + pad * 2))
    ImageDraw.Draw(ink).text((pad, ink.height / 2), text, font=face, fill=255, anchor='lm')
    ink = np.asarray(ink)
    soft = cv2.GaussianBlur(cv2.dilate(ink, np.ones((7, 7), np.uint8)), (0, 0), 7).astype(np.float32) * .8
    a = ink / 255
    alpha = soft * (1 - a) + 255 * a
    rgb = np.float32(color) * np.minimum(1, ink[..., None] / np.maximum(alpha[..., None], 1))
    return np.dstack([rgb, alpha]).astype(np.uint8)


class Calm:
    """글자 뒤 자리를 고요하게. 뒤에 다른 글씨가 있거나 너무 밝을 때만 흐리고 어둡게 하며, 가장자리는 풀어 상자로 보이지 않게 한다"""
    EDGE = 30

    def __init__(self, x, y, w, h):
        """글자가 놓이는 자리 (왼쪽 · 위 · 너비 · 높이)"""
        e = self.EDGE
        self.box = max(0, round(x) - e), max(0, round(y) - e), min(W, round(x + w) + e), min(H, round(y + h) + e)
        x0, y0, x1, y1 = self.box
        mask = np.zeros((y1 - y0, x1 - x0), np.float32)
        mask[e // 2:-(e // 2), e // 2:-(e // 2)] = 1
        self.mask = cv2.GaussianBlur(mask, (0, 0), e / 3)[..., None]
        self.now = None

    def draw(self, frame, show=1.0):
        x0, y0, x1, y1 = self.box
        part = frame[y0:y1, x0:x1]
        want = clutter(part)
        # 갑자기 켜지거나 꺼지지 않게 조금씩 따라간다
        self.now = want if self.now is None else self.now + float(np.clip(want - self.now, -.1, .1))
        k = self.now * show
        if k < .03:
            return
        soft = cv2.GaussianBlur(part, (0, 0), 14) * (1 - .55 * k)
        a = self.mask * min(1, k * 1.4)
        part[:] = (part * (1 - a) + soft * a).astype(np.uint8)


def clutter(part):
    """흰 글자가 묻히는 정도 0~1: 글씨 같은 날카로운 무늬가 많거나 바탕이 밝을수록 크다"""
    gray = cv2.cvtColor(part, cv2.COLOR_RGB2GRAY)
    small = cv2.resize(gray, None, fx=.5, fy=.5, interpolation=cv2.INTER_AREA)
    busy = float((cv2.absdiff(small, cv2.GaussianBlur(small, (0, 0), 4)) > 26).mean())
    bright = float((small > 175).mean())
    return float(np.clip(max((busy - .08) / .14, (bright - .3) / .4), 0, 1))


def syllables(text):
    return max(1, len(re.sub(r'[^가-힣A-Za-z0-9]', '', text)))


MARK = [[(0, 21.9), (0, 66.8), (30.9, 101), (53, 76.7), (42, 60.4), (44, 59), (72.3, 101), (102.8, 67.8), (102.8, 21.9)],
        [(183.3, 21.9), (154.6, 60.4), (183.3, 99.5), (107.8, 99.5), (107.8, 21.9)],
        [(226.6, 21.9), (226.6, 60.7), (248.5, 60.7), (248.5, 99.5), (188.2, 99.5), (188.2, 21.9)],
        [(280.9, 21.9), (280.9, 49.9), (276.5, 49.9), (276.5, 21.9), (237.4, 21.9), (258.8, 73.8), (258.8, 99.5), (298.5, 99.5), (298.5, 74.7), (320, 21.9)],
        [(301.5, 0), (320, 0), (320, 18.5), (301.5, 18.5)]]
CORNER, CORNER_WIDTH = (84, 298), 205


def draw_mark(width, shapes=MARK):
    """WKLY 로고(회사 로고 파일과 같은 도형)를 이 너비로"""
    k = width * 4 / 320
    im = Image.new('L', (width * 4, round(101.03 * k)))
    pen = ImageDraw.Draw(im)
    for shape in shapes:
        pen.polygon([(x * k, y * k) for x, y in shape], fill=255)
    return np.asarray(im.resize((width, round(101.03 * width / 320)), Image.Resampling.LANCZOS))


@lru_cache(maxsize=1)
def logo():
    return draw_mark(CORNER_WIDTH)


@lru_cache(maxsize=1)
def strip_check():
    cell = 27
    yy, xx = np.mgrid[H - 2 * cell:H, 0:W]
    return ((yy - (H - 2 * cell)) // cell + xx // cell) % 2 == 0


def base(frame):
    """맨 아래 체크 띠. 노란 칸만 그리고 나머지 칸은 영상이 그대로 비친다 (2026-12-24 대표 '검정은 배경으로')"""
    check = strip_check()
    frame[-check.shape[0]:][check] = YELLOW


class Corner:
    """본편 내내 떠 있는 흰 로고. 늘 왼쪽 위 CORNER 이고, 편집 화면에서 옮겼으면 그 자리"""

    def __init__(self, spot=None):
        spot = spot or {}
        self.off, self.width = bool(spot.get('off')), round(CORNER_WIDTH * (spot.get('k') or 1))
        self.mark = draw_mark(self.width) if self.width != CORNER_WIDTH else logo()
        h, w = self.mark.shape
        self.x, self.y = int(np.clip(spot.get('x', CORNER[0]), 0, W - w)), int(np.clip(spot.get('y', CORNER[1]), 0, H - h))
        self.shadow = cv2.GaussianBlur(cv2.dilate(self.mark, np.ones((5, 5), np.uint8)), (0, 0), 5).astype(np.float32) / 255 * .45
        self.back = Calm(self.x, self.y, w, h)

    def draw(self, frame):
        if self.off:
            return
        self.back.draw(frame)
        h, w = self.mark.shape
        box = frame[self.y:self.y + h, self.x:self.x + w].astype(np.float32)
        a = self.mark[..., None] / 255
        box *= 1 - self.shadow[..., None]
        frame[self.y:self.y + h, self.x:self.x + w] = (box * (1 - a) + np.float32(WHITE) * a).astype(np.uint8)


class Intro:
    """여는 화면: 어두워진 첫 장면 위에 흰 로고 글자가 차례로 올라오고, 작아지며 제자리(Corner)로 간다. 그 뒤로는 Corner 가 이어받는다"""
    BIG, MOVE = 640, 15

    def __init__(self, start, leave, corner):
        self.start, self.leave, self.end, self.to = start, leave, leave + self.MOVE, corner
        self.parts = [draw_mark(self.BIG, [shape]) for shape in MARK]
        self.whole = draw_mark(self.BIG)

    def rise(self, i):
        """i 번째 글자가 올라오기 시작하는 프레임"""
        return self.start + 2 + i * 4

    def draw(self, frame, f):
        go = ease((f - self.leave) / self.MOVE)
        dim = 1 - .5 * (1 - go)
        frame[:] = cv2.convertScaleAbs(frame, alpha=dim)
        if f >= self.leave:
            to = self.to
            scale = 1 + (to.width / self.BIG - 1) * go
            x = W / 2 + (to.x + to.width / 2 - W / 2) * go
            y = 860 + (to.y + self.whole.shape[0] * to.width / self.BIG / 2 - 860) * go
            paste(frame, white(self.whole), x, y, scale, 0, 1 - go if to.off else 1)
            return
        for i, part in enumerate(self.parts):
            t = ease((f - self.rise(i)) / 11)
            paste(frame, white(part), W / 2, 860 + 46 * (1 - t), 1, 0, t)


def white(mask):
    return np.dstack([np.full((*mask.shape, 3), 255, np.uint8), mask])


class Lines:
    """왼쪽에 맞춘 글 몇 줄 (첫 화면의 제목 · 볼거리 이름 · 마지막 화면의 안내). 천천히 나타났다 사라진다"""

    def __init__(self, rows, y, start, end, x=58):
        """rows: [(글, 글꼴)] · x: 왼쪽 끝"""
        self.start, self.end, self.rows, top, wide = start, end, [], y, 0
        for text, face in rows:
            art = shaded(text, face, INK)
            self.rows.append((art, x + art.shape[1] / 2, y + face.size * .65))
            wide = max(wide, face.getlength(text))
            y += round(face.size * 1.3)
        # 벽 글씨와 겹쳐도 읽히게 글 전체의 뒤를 한 번에 고요하게 (2026-12-23 하이브 편의 날짜가 벽의 팀 이름과 겹침)
        self.back = Calm(x, top, wide + 40, y - top)

    def draw(self, frame, f):
        show = min(1, (f - self.start + 1) / 9, (self.end - f) / 9)
        if show <= 0:
            return
        self.back.draw(frame, show)
        for art, x, y in self.rows:
            paste(frame, art, x, y, 1, 0, show)


@lru_cache(maxsize=1)
def end_card():
    """기존 릴스의 노란 끝 화면: THE WEEKLY · 더위클리 줄 · 주소"""
    ink = np.asarray(Image.open(HERE / 'lockup.png').convert('L'))
    ys, xs = np.nonzero(ink > 20)
    ink = ink[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    card = np.full((H, W, 3), YELLOW, np.uint8)
    paste(card, np.dstack([np.zeros((*ink.shape, 3), np.uint8), ink]), W / 2, H / 2)
    return card
