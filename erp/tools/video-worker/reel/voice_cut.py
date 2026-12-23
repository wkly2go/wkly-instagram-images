"""두세 문장을 한 번에 읽은 녹음을 고르고, 문장마다 잘라 낸다.
한 문장씩 따로 읽히면 말이 끊겨 기계처럼 들려서, 이어서 읽힌 뒤 쉬는 자리에서 자른다. 빠르기와 음높이는 바꾸지 않는다."""
import re
from difflib import SequenceMatcher

import numpy as np

SPEAKER = 'sohee'
STYLE = ('밝고 발랄한 이십 대 여자. 친구에게 신나는 소식을 들려주듯 가볍고 경쾌하게, 미소를 머금은 목소리로 말한다. '
         '성우나 광고처럼 꾸미지 않는다.')
TEMPERATURE = .8
LONG, SHORT = .42, .32  # 이보다 긴 쉼은 이만큼으로 줄인다(초)


DIGITS, LETTERS = '영일이삼사오육칠팔구', dict(zip('abcdefghijklmnopqrstuvwxyz', '에이 비 씨 디 이 에프 지 에이치 아이 제이 케이 엘 엠 엔 오 피 큐 알 에스 티 유 브이 더블유 엑스 와이 제트'.split()))


def number(text):
    """27 → 이십칠. 받아쓰기는 숫자로, 원고는 한글로 적혀 있어 맞춰 본다"""
    n = int(text)
    if n >= 10000:
        return ''.join(DIGITS[int(c)] for c in text)
    out = ''
    for unit, name in ((1000, '천'), (100, '백'), (10, '십'), (1, '')):
        d, n = divmod(n, unit)
        out += (DIGITS[d] if d > 1 or unit == 1 else '') + name if d else ''
    return out or '영'


def plain(text):
    """소리 나는 글자만. 숫자와 영문도 읽는 소리로"""
    text = re.sub(r'\d+', lambda m: number(m[0]), text.lower())
    text = re.sub(r'\b[a-z]{2,4}\b', lambda m: ''.join(LETTERS[c] for c in m[0]), text, flags=re.A)
    return re.sub('[^가-힣a-z]', '', text)


def groups(lines):
    """[[0,1],[2,3],...] 두 문장씩 묶는다"""
    return [list(range(i, min(i + 2, len(lines)))) for i in range(0, len(lines), 2)]


def match(text, words):
    return SequenceMatcher(None, plain(text), ''.join(plain(w[0]) for w in words), autojunk=False).ratio()


def rests(x, rate):
    """조용한 구간 [(시작, 끝)] (초). 0.12초 넘는 것만"""
    hop = rate // 100
    level = np.sqrt(np.mean(x[:len(x) // hop * hop].reshape(-1, hop) ** 2, axis=1) + 1e-12)
    quiet = np.r_[False, level < max(.0015, np.percentile(level, 92) * .05), False]
    edge = np.flatnonzero(np.diff(quiet.astype(int)))
    return [(a / 100, b / 100) for a, b in zip(edge[::2], edge[1::2]) if b - a > 12]


def cut(x, rate, lines, words):
    """받아쓴 낱말 시각으로 문장 경계를 짐작하고, 가장 가까운 쉬는 자리에서 자른다. 자리를 못 찾으면 None"""
    gaps, marks, heard = rests(x, rate), [], ''.join(plain(w[0]) for w in words)
    pairs = SequenceMatcher(None, plain(''.join(lines)), heard, autojunk=False).get_matching_blocks()
    times = []
    for w in words:
        n = len(plain(w[0]))
        times += [w[1] + (w[2] - w[1]) * k / max(1, n) for k in range(n)]
    size = 0
    for line in lines[:-1]:
        size += len(plain(line))
        # 다음 문장의 첫 글자를 받아쓰기에서 찾는다
        near = [b.b + max(0, size - b.a) for b in pairs if b.size and b.a + b.size > size]
        if not near or near[0] >= len(times):
            return None
        at = times[near[0]]
        after = marks[-1] if marks else 0
        spots = [(abs((a + b) / 2 - at) - .8 * min(b - a, .5), (a + b) / 2) for a, b in gaps if a > after + .3 and abs((a + b) / 2 - at) < .7]
        if not spots:
            return None
        marks.append(min(spots)[1])
    edges = [0, *marks, len(x) / rate]
    return [tidy(x[round(a * rate):round(b * rate)], rate) for a, b in zip(edges, edges[1:])]


def tidy(x, rate):
    """앞뒤 빈 곳을 떼고, 문장 안의 긴 쉼만 줄인다"""
    gaps, parts, at, end = rests(x, rate), [], 0, len(x) / rate
    if gaps and gaps[0][0] < .02:
        at = max(0, gaps.pop(0)[1] - .05)
    if gaps and gaps[-1][1] > end - .03:
        end = min(end, gaps.pop()[0] + .12)
    for a, b in gaps:
        if b - a > LONG:
            parts.append(x[round(at * rate):round((a + SHORT / 2) * rate)])
            at = b - SHORT / 2
    parts.append(x[round(at * rate):round(end * rate)])
    fade = rate // 200
    out = []
    for p in parts:
        p = np.array(p, np.float32)
        n = min(fade, len(p) // 2)
        if n:
            p[:n] *= np.linspace(0, 1, n)
            p[-n:] *= np.linspace(1, 0, n)
        out.append(p)
    return np.concatenate(out)


def score(text, words, x, rate):
    """작을수록 좋다: 발음이 맞고, 처지지도 서두르지도 않는 읽기"""
    speed = len(plain(text)) / (len(x) / rate)
    return 5 * (1 - match(text, words)) + .25 * abs(speed - 5.6)
