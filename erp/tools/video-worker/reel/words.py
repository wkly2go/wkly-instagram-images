"""말과 글을 맞춘다: 낱말마다 말이 시작되는 때 · 말하는 만큼만 보이는 자막."""
import re

import cv2
import numpy as np
from PIL import Image, ImageDraw

from . import look
from .look import W, WHITE

LINE = 17              # 자막 한 줄의 글자 수
Y = 1400               # 자막 높이 (아래 인스타그램 글자리는 피함)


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


def chunks(say):
    """한 줄에 보일 만큼씩 나눈다. 문장부호에서는 늘 끊고, 길면 반에 가까운 낱말 사이에서 끊는다"""
    words, out, part = say.split(), [], []
    for i, w in enumerate(words):
        part.append(i)
        if re.search(r'[.,!?…]$', w) or i == len(words) - 1:
            out += halve(words, part)
            part = []
    return out


def halve(words, part):
    size = lambda p: sum(look.syllables(words[i]) for i in p)
    if size(part) <= LINE or len(part) < 2:
        return [part]
    n = min(range(1, len(part)), key=lambda n: abs(size(part[:n]) - size(part[n:])))
    return halve(words, part[:n]) + halve(words, part[n:])


class Subtitle:
    """흰 글자 한 줄. 튀거나 움직이지 않고 말하는 동안만 보인다"""

    def __init__(self, text, start, end):
        self.start, self.end = start, end
        text = re.sub(r'[.,]$', '', text)
        face = look.fit(text, look.title_font, 60, 920, 40)
        self.art = look.shaded(text, face, WHITE)
        wide = face.getlength(text)
        self.back = look.Calm((W - wide) / 2 - 12, Y - face.size * .62, wide + 24, face.size * 1.24)

    def draw(self, frame, f):
        show = min(1, (f - self.start + 1) / 3, (self.end - f) / 3)
        self.back.draw(frame, show)
        look.paste(frame, self.art, W / 2, Y, 1, 0, show)
