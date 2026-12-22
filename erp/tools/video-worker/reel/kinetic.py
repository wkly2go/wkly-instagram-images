"""말에 맞춰 낱말마다 튀어나오는 큰 자막 · 볼거리 이름표 · 장을 나누는 색 화면 (기준: V44 정식본).
글자는 한 번만 그려 두고 프레임마다 자리 · 크기 · 기울기만 바꾼다."""
import re
from functools import lru_cache

import cv2
import numpy as np
from PIL import Image, ImageDraw

from . import look
from .look import BLACK, FPS, H, W, WHITE, YELLOW, ease, paste, spring

PURPLE, RED, MINT = (123, 63, 228), (232, 58, 44), (84, 226, 200)
WIDTH = 940
# 자막이 놓이는 높이 셋. 화면에서 가장 한적한 곳을 고른다 (맨 위 이름표 · 맨 아래 인스타그램 글자리는 피함)
SLOTS = (560, 960, 1370)
CHAPTER = 26           # 장을 나누는 화면의 길이(프레임)
CHAPTER_LEAD = 13      # 그 화면에서 말이 시작되는 때


@lru_cache(maxsize=256)
def glyphs(text, size, fill, edge=BLACK, side=None):
    """테두리 글자 그림. side 를 주면 오른쪽 아래로 두께가 생긴다"""
    face = look.font('Pretendard-Black.woff2', size)
    line, deep = max(5, round(size * .085)), round(size * .07) if side else 0
    pad = line + deep + 6
    w, h = round(face.getlength(text)) + pad * 2, round(size * 1.24) + pad * 2
    im = Image.new('RGBA', (w, h))
    pen = ImageDraw.Draw(im)
    at = (pad, pad + size * .62)
    for d in range(deep, 0, -2):
        pen.text((at[0] + d, at[1] + d), text, font=face, fill=side, anchor='lm', stroke_width=line, stroke_fill=side)
    pen.text((at[0] + 2, at[1] + 5), text, font=face, fill=edge, anchor='lm', stroke_width=line, stroke_fill=edge)
    pen.text(at, text, font=face, fill=fill, anchor='lm', stroke_width=line, stroke_fill=edge)
    return np.asarray(im)


@lru_cache(maxsize=64)
def badge(text, size, fill, ink, pad=26, edge=8):
    """색 판 위의 글자"""
    face = look.font('Pretendard-Black.woff2', size)
    w, h = round(face.getlength(text)) + pad * 2, round(size * 1.18) + pad
    im = Image.new('RGBA', (w + 14, h + 14))
    pen = ImageDraw.Draw(im)
    pen.rectangle((12, 12, w + 12, h + 12), fill=BLACK + (255,))
    pen.rectangle((0, 0, w, h), fill=fill + (255,), outline=BLACK + (255,), width=edge)
    pen.text((w / 2, h / 2), text, font=face, fill=ink + (255,), anchor='mm')
    return np.asarray(im)


def weight(word):
    return look.syllables(word) + len(re.findall(r'\d', word)) * .8


def gaps_of(wave, rate):
    """말이 쉬는 곳 [(시작 초, 끝 초)]"""
    hop = rate // 100
    n = len(wave) // hop
    level = np.sqrt((wave[:n * hop].reshape(n, hop) ** 2).mean(axis=1))
    quiet = level < max(1e-4, np.percentile(level, 90) * .09)
    out, begin = [], None
    for i, q in enumerate(np.append(quiet, False)):
        if q and begin is None:
            begin = i
        elif not q and begin is not None:
            if i - begin >= 9 and begin:
                out.append((begin / 100, i / 100))
            begin = None
    return out


def word_times(say, seconds, wave=None, rate=48000):
    """낱말마다 말이 시작되는 때(초). 문장부호 자리를 실제로 쉬는 곳에 맞추고, 그 사이는 글자 수로 나눈다"""
    words = say.split()
    marks = [i for i, w in enumerate(words[:-1]) if re.search(r'[.,!?…]$', w)]
    total = sum(weight(w) for w in words)
    ends = np.cumsum([weight(w) for w in words]) / total * seconds
    pins, free = [(0, 0.0, 0.0)], gaps_of(wave, rate) if wave is not None else []
    for i in marks:
        near = [g for g in free if g[0] > pins[-1][2] and abs((g[0] + g[1]) / 2 - ends[i]) < max(.7, seconds * .2)]
        if near:
            g = max(near, key=lambda g: g[1] - g[0] - .25 * abs((g[0] + g[1]) / 2 - ends[i]))
            pins.append((i + 1, g[0], g[1]))
    pins.append((len(words), seconds, seconds))
    out = []
    for (a, _, start), (b, stop, _) in zip(pins, pins[1:]):
        part, at = sum(weight(w) for w in words[a:b]) or 1, start
        for w in words[a:b]:
            out.append((w, at))
            at += (stop - start) * weight(w) / part
    return out


def strong(words, hits):
    """크게 나올 낱말: 지시서가 고른 것, 없으면 숫자 · 느낌표 · 가장 긴 낱말"""
    bare = [re.sub(r'[^\w]', '', w) for w in words]
    picked = {i for i, b in enumerate(bare) if any(b.startswith(h) for h in hits)}
    if picked:
        return picked
    for i, w in enumerate(words):
        if re.search(r'\d|!$', w):
            return {i}
    return {max(range(len(words)), key=lambda i: (len(bare[i]), i))}


def chunks(say):
    """한 번에 보일 만큼(글자 13개 안팎)으로 나눈다. 문장부호에서는 늘 끊는다"""
    words, out, part = say.split(), [], []
    for i, w in enumerate(words):
        part.append(i)
        left = 0
        for x in words[i + 1:]:
            left += look.syllables(x)
            if re.search(r'[.,!?…]$', x):
                break
        size = sum(look.syllables(words[j]) for j in part)
        nxt = look.syllables(words[i + 1]) if i + 1 < len(words) else 0
        if re.search(r'[.,!?…]$', w) or (size + nxt > 13 and left > 2):
            out.append(part)
            part = []
    return out + [part] if part else out


class Caption:
    """한 번에 보이는 자막 한 덩이"""

    def __init__(self, words, start, end, hits, turn, big=1.0):
        """words: [(글, 나오는 프레임)]"""
        self.start, self.end, self.turn, self.slot = start, end, turn, None
        loud = strong([w for w, _ in words], hits)
        self.fly = -1 if turn % 2 else 1
        self.heavy = [f for i, (_, f) in enumerate(words) if i in loud]
        for scale in np.arange(1.0, .5, -.05):
            small, large = round(80 * scale * big), round(150 * scale * big)
            items = []
            for i, (w, f) in enumerate(words):
                text, hot = re.sub(r'[.,]$', '', w), i in loud
                ask = hot and text.endswith('?')
                art = badge(text, round(large * .72), PURPLE, WHITE) if ask else glyphs(text, large if hot else small, YELLOW if hot else WHITE, BLACK, PURPLE if hot and turn % 3 == 2 else None)
                items.append(dict(art=art, at=f, hot=hot, text=text, w=art.shape[1] - (0 if ask else round((large if hot else small) * .16)), size=large if hot else small, ask=ask))
            rows, row, used = [], [], 0
            for it in items:
                gap = 10 if row else 0
                if row and used + gap + it['w'] > WIDTH:
                    rows.append(row)
                    row, used, gap = [], 0, 0
                row.append(it)
                used += gap + it['w']
            rows.append(row)
            if len(rows) <= 2 and all(sum(i['w'] + 10 for i in r) - 10 <= WIDTH for r in rows):
                break
        heights = [max(i['size'] for i in r) * 1.22 for r in rows]
        y = -sum(heights) / 2
        for r, tall in zip(rows, heights):
            x = -(sum(i['w'] + 10 for i in r) - 10) / 2
            for it in r:
                it['x'], it['y'] = x + it['w'] / 2, y + tall - it['size'] * .62
                x += it['w'] + 10
            y += tall
        self.items, self.tall = items, sum(heights)

    def place(self, frame, last, taken=()):
        """글자가 놓일 자리: 가장 한적한 높이. 바로 앞 자막과 같은 자리는 조금 덜 고른다"""
        gray = cv2.cvtColor(cv2.resize(frame, (108, 192), interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2GRAY)
        busy = np.abs(cv2.Laplacian(gray, cv2.CV_16S))
        best = []
        for n, y in enumerate(SLOTS):
            half = self.tall / 2
            band = busy[int((y - half) / 10):int((y + half) / 10) + 1, 8:100]
            best.append((float(band.mean()) * (1.35 if n == last else 1) + (1e6 if n in taken else 0), n))
        self.slot = min(best)[1]
        return self.slot

    def draw(self, frame, f):
        out = ease((f - self.end + 4) / 4)
        cy = SLOTS[self.slot] - 34 * out
        for n, it in enumerate(self.items):
            s = (f - it['at'] + 2) / FPS
            if s <= 0:
                continue
            k = spring(s / .5 + .08)
            sway = np.sin((f - it['at']) / 9) * (1.3 if it['hot'] else 0)
            tilt = ((-3 if n % 2 else 3) if it['hot'] else 0) * self.fly * .7
            if it['hot']:
                paste(frame, it['art'], W / 2 + it['x'], cy + it['y'] + (1 - min(1, k)) * 50, .35 + .65 * k, tilt * k + 14 * self.fly * (1 - min(1, k)) + sway, 1 - out)
            else:
                paste(frame, it['art'], W / 2 + it['x'] - self.fly * 46 * (1 - ease(s / .16)), cy + it['y'], 1, 0, min(1, s / .08) * (1 - out))


class Tag:
    """오른쪽 위 이름표: 01/04 비디오 월"""

    def __init__(self, number, count, label):
        face = look.fit(label, lambda n: look.font('Pretendard-ExtraBold.woff2', n), 46, 420, 30)
        num = f'{number:02}/{count:02}' if number else 'BRAND'
        nf = look.font('Pretendard-Black.woff2', 40)
        nw, lw = round(nf.getlength(num)) + 34, round(face.getlength(label)) + 44
        im = Image.new('RGBA', (nw + lw, 76))
        pen = ImageDraw.Draw(im)
        pen.rectangle((0, 0, nw, 76), fill=YELLOW + (255,))
        pen.rectangle((nw, 0, nw + lw, 76), fill=(18, 18, 18, 255))
        pen.text((nw / 2, 38), num, font=nf, fill=BLACK + (255,), anchor='mm')
        pen.text((nw + lw / 2, 38), label, font=face, fill=WHITE + (255,), anchor='mm')
        self.art = np.asarray(im)

    def draw(self, frame, t):
        k = spring(t / FPS / .55)
        paste(frame, self.art, W - 70 - self.art.shape[1] / 2 + (1 - k) * 620, 330)


class Facts:
    """마지막 멘트의 안내 칸: 한 줄씩 날아와 꽂힌다"""

    def __init__(self, rows, starts):
        self.rows, self.starts = [], starts
        kf = look.font('Pretendard-Black.woff2', 42)
        for k, v in rows:
            face = look.fit(v, lambda n: look.font('Pretendard-ExtraBold.woff2', n), 48, 680, 30)
            im = Image.new('RGBA', (900, 104))
            pen = ImageDraw.Draw(im)
            pen.rectangle((8, 8, 899, 103), fill=BLACK + (255,))
            pen.rectangle((0, 0, 890, 94), fill=WHITE + (255,), outline=BLACK + (255,), width=6)
            pen.rectangle((0, 0, 160, 94), fill=YELLOW + (255,), outline=BLACK + (255,), width=6)
            pen.text((80, 47), k, font=kf, fill=BLACK + (255,), anchor='mm')
            pen.text((190, 47), v, font=face, fill=BLACK + (255,), anchor='lm')
            self.rows.append(np.asarray(im))

    def draw(self, frame, f):
        for n, (art, at) in enumerate(zip(self.rows, self.starts)):
            s = (f - at) / FPS
            if s > 0:
                k = spring(s / .6)
                paste(frame, art, W / 2 + (1 - k) * (900 if n % 2 else -900), 1290 + 112 * n + 3 * np.sin(f / 11 + n), 1, 0)


class Chapter:
    """장이 바뀔 때 화면을 덮었다 걷히는 색 화면. 큰 글자가 지나가며 무슨 이야기인지 알린다"""

    def __init__(self, title, sub, back, ink):
        self.back, self.ink = back, ink
        size = look.fit(title, lambda n: look.font('Pretendard-Black.woff2', n), 214, 880, 90).size
        self.title = plain(title, size, ink) if ink == BLACK else glyphs(title, size, ink)
        face = look.fit(sub, lambda n: look.font('Pretendard-Black.woff2', n), 70, 840, 40)
        self.sub = badge(sub, face.size, BLACK, WHITE, 30, 0)

    def draw(self, frame, t):
        cols, cell = 6, W // 6
        for i in range(cols):
            a, b = ease((t - i * .7) / 7), ease((t - CHAPTER + 9 - i * .7) / 8)
            top, low = round(H * (1 - a)), round(H * (1 - b))
            if low > top:
                frame[top:low, i * cell:(i + 1) * cell] = self.back
        gone = ease((t - CHAPTER + 9) / 8)
        k = spring((t - 3) / FPS / .5)
        if t > 3:
            paste(frame, self.title, W / 2 + (1 - k) * 500 + 20 - t * 1.5, 880 - gone * 1300, .7 + .3 * k, -3)
        k = spring((t - 6) / FPS / .5)
        if t > 6:
            paste(frame, self.sub, W / 2 - (1 - k) * 600 - 20 + t * 1.5, 1100 - gone * 1300, 1, -3)


@lru_cache(maxsize=64)
def plain(text, size, ink):
    face = look.font('Pretendard-Black.woff2', size)
    im = Image.new('RGBA', (round(face.getlength(text)) + 20, round(size * 1.3)))
    ImageDraw.Draw(im).text((10, size * .65), text, font=face, fill=ink + (255,), anchor='lm')
    return np.asarray(im)
