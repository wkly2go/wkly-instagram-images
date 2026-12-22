"""여는 화면 · 닫는 화면의 움직임. 모양은 기존 인스타그램 표지("What's ○○ ITEM")와 노란 THE WEEKLY 화면 그대로.
그림은 한 번만 그려 두고, 프레임마다 자리 · 크기 · 기울기만 바꿔 얹는다."""
from functools import lru_cache

import cv2
import numpy as np
from PIL import Image, ImageDraw

from . import kinetic, look
from .kinetic import RED
from .look import BLACK, FPS, H, HERE, W, WHITE, YELLOW, ease, paste, spring

# 늘 같은 두 마디는 녹음해 둔 파일을 쓴다 (reel/voice/intro.wav · outro.wav)
INTRO_SAY, OUTRO_SAY = '이 팝업 뭐지? 더위클리!', '팝업 갈 땐? 더위클리!'
PIXELS = {'I': ('111', '010', '010', '010', '010', '010', '111'), 'T': ('11111', '00100', '00100', '00100', '00100', '00100', '00100'),
          'E': ('11111', '10000', '10000', '11110', '10000', '10000', '11111'), 'M': ('10001', '11011', '10101', '10101', '10001', '10001', '10001')}

TRY = dict(ask=[('팝업', 5), ('갈', 15), ('땐?', 20)], burst=31, lock=55, total=112)     # 설치 확인용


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


def drift(t, n, size=5):
    """가만히 있지 않게 조금씩 떠다니는 양"""
    return size * np.sin(t / 10 + n * 1.7), size * np.cos(t / 13 + n * 2.3)


class Burst:
    """노란 바탕이 터지듯 열리고 '더위클리!'가 글자마다 튀어나온다"""

    def __init__(self, text='더위클리!'):
        self.big = kinetic.glyphs(text[0], 420, WHITE, BLACK, kinetic.PURPLE)
        self.rest = [kinetic.glyphs(c, 236, WHITE, BLACK) for c in text[1:]]
        yy, xx = np.mgrid[0:H // 4, 0:W // 4]
        self.turn = np.arctan2(yy - H / 8, xx - W / 8)
        self.far = np.hypot(yy - H / 8, xx - W / 8)
        mark = look.logo()
        self.mark = cv2.resize(np.dstack([np.zeros((*mark.shape, 3), np.uint8), mark]), None, fx=1.7, fy=1.7, interpolation=cv2.INTER_CUBIC)

    def draw(self, frame, t):
        """t: 이 화면이 시작되고 지난 프레임"""
        ray = (np.floor((self.turn + t * .022) / (np.pi / 9)) % 2).astype(np.uint8)
        art = np.where(ray[..., None] == 1, np.uint8(YELLOW), np.uint8((255, 214, 0)))
        art = cv2.resize(art, (W, H), interpolation=cv2.INTER_LINEAR)
        reach = 330 * ease((t + 1) / 6) + 20
        if reach < self.far.max():
            open_ = cv2.resize((self.far < reach).astype(np.uint8), (W, H), interpolation=cv2.INTER_NEAREST) > 0
            frame[open_] = art[open_]
        else:
            frame[:] = art
        k = spring((t + 1) / FPS / .5)
        dx, dy = drift(t, 0, 8)
        paste(frame, self.big, 290 + dx, 770 + dy, .3 + .7 * k, 8 + 20 * (1 - min(1, k)))
        x = 290
        for i, art in enumerate(self.rest):
            k = spring((t - 3 - i * 2.2) / FPS / .42)
            if k > 0:
                paste(frame, art, x + 80, 1110 - 46 * abs(np.sin(max(0, t - 12 - i * 2) / 7)) * (t > 12 + i * 2) + (1 - min(1, k)) * 160, .4 + .6 * k, (-5, 5, -4, 7)[i % 4])
            x += (214, 214, 176, 100)[i % 4]
        paste(frame, self.mark, W / 2 + 190, 620 + dy, spring((t - 5) / FPS / .5) if t > 5 else 0)


class Intro:
    """'이 팝업 뭐지?' 큰 글자 → 노란 '더위클리!' → 기존 표지(What's ○○ ITEM)가 이름을 부르는 말에 맞춰 꽂힌다"""

    def __init__(self, name, tags, lines, cues):
        """cues: ask [(낱말, 프레임)] · burst · cover · total (프레임)"""
        self.cues = cues
        words = cues['ask']
        self.words = [(kinetic.glyphs(w, 300 if i == 1 else 210, YELLOW if i == 1 else WHITE, BLACK, kinetic.PURPLE if i == 1 else None) if i < 2 else kinetic.badge(w, 230, kinetic.PURPLE, WHITE, 40, 12), f) for i, (w, f) in enumerate(words)]
        self.burst = Burst()
        self.lead = plate('What’s', look.body_font(140), 34, 14, 3)
        self.name = plate(name, look.fit(name, look.title_font, 124, 760, 64), 38, 16)
        self.item, self.arrow = sticker(cell=20), pointer()
        self.card, self.empty = info(lines) if lines else (None, None)
        self.tags = [kinetic.badge(tag, 44, (YELLOW, WHITE)[i % 2], BLACK, 20, 6) for i, tag in enumerate(tags[:4])]
        mark = look.logo()
        self.mark = np.dstack([np.full((*mark.shape, 3), 255, np.uint8), mark])
        cell = 27
        yy, xx = np.mgrid[H - 2 * cell:H, 0:W]
        self.check = ((yy - (H - 2 * cell)) // cell + xx // cell) % 2 == 0

    def draw(self, frame, t):
        c = self.cues
        if t < c['burst']:
            for n, (art, at) in enumerate(self.words):
                k = spring((t - at + 3) / FPS / .45)
                if k > 0:
                    dx, dy = drift(t, n, 6)
                    x, y = ((230, 660), (650, 850), (620, 1190))[min(n, 2)]
                    paste(frame, art, x + dx, y + dy + (1 - min(1, k)) * 120, .25 + .75 * k, (6, -5, 5)[min(n, 2)] + 18 * (1 - min(1, k)))
        elif t < c['cover']:
            self.burst.draw(frame, t - c['burst'])
        else:
            self.cover(frame, t - c['cover'], t)

    def cover(self, frame, t, clock):
        frame[:] = (frame * np.uint16(205) >> 8).astype(np.uint8)
        s = t / FPS
        strip = frame[-self.check.shape[0]:]
        roll = np.roll(self.check, clock * 4, axis=1)
        strip[roll], strip[~roll] = YELLOW, WHITE
        paste(frame, self.mark, W / 2, 330)
        dx, dy = drift(clock, 1)
        k = spring(s / .5 + .2)
        paste(frame, self.lead, 66 + self.lead.shape[1] / 2 + dx, 560 + dy, k, -5 * np.cos(clock / 9))
        dx, dy = drift(clock, 2)
        k = spring((s - .12) / .5)
        if k > 0:
            paste(frame, self.name, W - 60 - self.name.shape[1] / 2 + (1 - k) * 900 + dx, 765 + dy, 1, 1.4 * np.sin(clock / 10))
        for i, art in enumerate(self.tags):
            k = spring((s - .45 - .13 * i) / .45)
            if k > 0:
                dx, dy = drift(clock, 3 + i, 12)
                x, y = ((240, 985), (770, 1000), (330, 1120), (400, 1255))[i]
                paste(frame, art, x + dx, y + dy, k, (-6, 5, 4, -5)[i])
        if self.card is not None and s > .55:
            k = spring((s - .55) / .5)
            y = 1510 + (1 - ease((s - .55) / .3)) * 700
            for d in (2, 1):
                paste(frame, self.empty, W / 2 + 26 * d * k + 6 * np.sin(clock / 8 + d), y - 26 * d * k)
            paste(frame, self.card, W / 2, y)
        if s > .8:
            hit = ease((s - .8) / .15)
            paste(frame, self.item, 800, 1200, 2.6 - 1.6 * hit + .04 * np.sin(clock / 5), 10 + 16 * (1 - hit) + 3 * np.sin(clock / 6), hit)
        k = ease((s - 1.0) / .4)
        press = 1 - .3 * np.exp(-((s - 1.5) / .07) ** 2)
        paste(frame, self.arrow, 1010 - 500 * k + 10 * np.sin(clock / 7), 1230 - 330 * k, press * 1.3, 0, min(1, k * 4))


@lru_cache(maxsize=1)
def lockup():
    """THE WEEKLY · 더위클리 줄 · 주소 — 기존 릴스 끝 화면에서 뜬 모양"""
    return np.asarray(Image.open(HERE / 'lockup.png').convert('L'))


@lru_cache(maxsize=1)
def ticker():
    """옆으로 흐르는 띠. 두 번 이어 그려 끊기지 않게"""
    text, face = '팝업 갈 땐 더위클리  ✦  THE WEEKLY  ✦  '.replace('✦', '·'), look.font('Pretendard-Black.woff2', 72)
    one = round(face.getlength(text))
    im = Image.new('RGB', (one * 3, 128), BLACK)
    pen = ImageDraw.Draw(im)
    for i in range(3):
        pen.text((one * i, 64), text, font=face, fill=YELLOW, anchor='lm')
    return np.asarray(im), one


class Outro:
    """'팝업 갈 땐?' 빨간 판 → 노란 '더위클리!' → 로고와 주소. 띠와 글자는 끝까지 움직인다"""

    def __init__(self, cues):
        self.cues = cues
        self.words = [kinetic.badge('팝업', 220, RED, YELLOW, 40, 12), kinetic.badge('갈 땐?', 220, WHITE, BLACK, 40, 12)]
        self.burst = Burst()
        art = lockup()
        ys, xs = np.nonzero(art > 20)
        art = art[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        self.lock = np.dstack([np.zeros((*art.shape, 3), np.uint8), art])

    def draw(self, frame, t):
        c = self.cues
        if t < c['burst']:
            for n, art in enumerate(self.words):
                at = c['ask'][min(n, len(c['ask']) - 1)][1]
                k = spring((t - at + 3) / FPS / .45)
                if k > 0:
                    dx, dy = drift(t, n, 7)
                    paste(frame, art, (400, 660)[n] + dx, (800, 1090)[n] + dy + (1 - min(1, k)) * 200, .3 + .7 * k, (-6, 5)[n] + 20 * (1 - min(1, k)))
            return
        t -= c['burst']
        lock = c['lock'] - c['burst']
        self.burst.draw(frame, t)
        up = ease((t - lock) / 10)
        if up > 0:
            # 아래에서 올라오는 노란 판 위에 로고와 주소
            frame[round(H * (1 - up)):] = YELLOW
            k = spring((t - lock - 4) / FPS / .5)
            if k > 0:
                paste(frame, self.lock, W / 2, 960 + 10 * np.sin(t / 9) + (1 - min(1, k)) * 300, k * 1.12)
            band, one = ticker()
            for y, way in ((420, 1), (1400, -1)):
                x = (t * 9 * way) % one
                k = ease((t - lock - 2) / 9)
                high = round(128 * k)
                if high > 1:
                    frame[y:y + high] = band[:high, x:x + W]
