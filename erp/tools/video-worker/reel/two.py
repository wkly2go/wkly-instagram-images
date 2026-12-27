"""질문으로 여는 릴스 (2026-12-24 대표 '2안만 사용해'). 지시서에 form 'two' 가 있으면 make.py 가 이 모양으로 그린다. 없으면 예전 '왓츠 아이템' 모양이다.
위에 두 줄 제목이 내내 있고, 촬영 영상은 화면 전체, 아래에 말과 함께 바뀌는 자막. 질문 → 로고 → 팝업 소개 → 숫자 · 기사 · 이유 · 아이템 → 기간 → 댓글 질문.
  hook 첫 3초 규칙(2026-12-25): 첫 장면이 답까지 말하므로 큰 물음표 없이 바로 로고로 넘어간다
  title 첫 줄(흰색) · place 둘째 줄(노란색) · blocks[].top [첫 줄, 둘째 줄] 그 장면에서 바뀌는 제목 (없으면 title · place) · bar 제목 바탕 (BARS)
  blocks[].label 이름표 · about 이름표 옆 짧은 설명 · source 자막 아래 출처 · card 움직이는 그림 하나:
    number {value, unit, name} 숫자가 올라간다 · news {press, date, head, mark} 기사 제목과 형광펜 · why {} 왜? · turn {from, to} 앞뒤로 바뀐 것
    when {open, until, hours, book} 달력 (날짜는 2026-12-27 꼴) · steps {steps: [{label, icon}]} 원리 · 순서를 두세 단계 그림으로 (그림은 icons.json)
자막은 1260 아래로 내려가지 않는다 (틱톡이 그 아래를 가린다). 
series 가 있으면 모양은 series.py 가 그린다. 같은 시간 계산과 자리가 src/lib/studio/reelTwo.ts 에도 있다. 한쪽을 고치면 함께 고칠 것."""
import json
import re
from datetime import date, timedelta
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

from . import look, series, sound, words
from .look import BLACK, FPS, H, W, WHITE, YELLOW, ease, paste

LEAD, REST = 4, 3
LOGO = 40              # 질문 뒤에 로고가 나오는 프레임
INTRO, INTRO_MOVE = 36, 8  # 시리즈 릴스: 질문 뒤에 커버가 나오는 1.2초와 그 끝에서 위로 올라가는 동안 · reelTwo.ts 와 같은 값
TAIL, END = 10, 30     # 마지막 말 뒤 · 노란 끝 화면
TITLE, MARK, NAME, SUB = (540, 400), (465, 176, 150), (540, 1022), (540, 1192)
MID = 800              # 움직이는 그림의 가운데 높이 (제목과 자막 사이 540~1060)
TURN = 4               # 화면이 빙글 도는 프레임
BLUE, GREEN, NAVY, CREAM, PURPLE = (72, 96, 226), (150, 196, 52), (38, 46, 92), (236, 232, 222), (128, 98, 214)
BARS = dict(light=((BLACK, WHITE), (BLACK, YELLOW)))      # 위쪽 제목 두 줄의 (글자, 바탕). 지시서의 bar 가 없으면 예전 검정 바탕 (2026-12-25 대표 '검정바탕말고')
DARK = (WHITE, BLACK), (YELLOW, BLACK)
FULL = ('turn', 'when', 'steps')   # 촬영 영상 대신 종이 바탕을 쓰는 그림


def han(size):
    return look.font('BlackHanSans.woff2', size)


def pre(size, weight='Bold'):
    return look.font(f'Pretendard-{weight}.woff2', size)


def back(t):
    """튀어나왔다가 제자리로"""
    t = min(1.0, max(0.0, t))
    return 1 + 2.9 * (t - 1) ** 3 + 1.9 * (t - 1) ** 2


# ── 시간표
def captions(say):
    """한 번에 보일 자막 [[줄, 줄], …]. 줄은 낱말 번호. 같은 마디 안에서만 두 줄로 묶는다"""
    list_, out, last = say.split(), [], False
    for part in words.chunks(say):
        if last and len(out[-1]) < 2:
            out[-1].append(part)
        else:
            out.append([part])
        last = not re.search(r'[.,!?…]$', list_[part[-1]])
    return out


def when(spoken, test, share):
    """말에서 이 낱말이 나오는 때. 없으면 말의 이만큼 지난 낱말"""
    for word, at in spoken:
        if re.search(test, word):
            return at
    return spoken[min(len(spoken) - 1, int(len(spoken) * share))][1]


def marks(steps, times):
    """단계마다 나타나는 때: 이름의 첫 낱말이 말에 나오는 때, 없으면 고르게 나눈 자리. 뒤 단계는 늘 앞 단계보다 뒤"""
    out, last = [], -1
    for i, s in enumerate(steps):
        key, room = re.split(r'\s', s['label'])[0], len(times) - len(steps) + i      # 남은 단계가 들어갈 자리를 남긴다
        at = next((j for j in range(last + 1, room + 1) if times[j][0].startswith(key)), None)
        if at is None:
            at = max(last + 1, min(room, int(len(times) * (i + .5) / len(steps))))
        last = min(at, len(times) - 1)
        out.append(times[last][1])
    return out


def card_at(card, times, start, end):
    """움직이는 그림의 시작 · 끝과 그 안에서 무언가 일어나는 두 때 (프레임)"""
    kind = (card or {}).get('kind')
    if kind == 'number':
        return dict(card, at=start, end=end, first=start + 27, second=end)
    if kind == 'news':
        return dict(card, at=start, end=end, first=when(times, r'^$', .4), second=end)
    if kind == 'why':
        at = when(times, '왜', 0)
        stop = next((b for (w, t), (_, b) in zip(times, times[1:]) if t >= at and re.search(r'[.!?…]$', w)), end)
        return dict(card, at=at, end=stop, first=at, second=end)
    if kind == 'turn':
        return dict(card, at=start, end=end, first=when(times, r'^$', .55), second=end)
    if kind == 'steps':
        at = marks(card['steps'], times)
        return dict(card, at=start, end=end, first=at[0], second=at[min(1, len(at) - 1)], marks=at)
    if kind == 'when':
        return dict(card, at=start, end=end, first=when(times, '까지', .3), second=when(times, '예약|예매', .6))
    return None


def timeline(plan, voices, durations, cutting):
    """cutting: make.py 의 split · held · shots_of"""
    at, blocks, last, style, fixed = 0, [], len(plan['blocks']) - 1, plan.get('look') or {}, series.of(plan)
    logo = INTRO - INTRO_MOVE if fixed else LOGO      # 시리즈 릴스는 로고 화면 대신 커버가 인트로로 덮는다(올라가는 동안은 다음 장면 위)
    split, held, shots_of = cutting
    for i, block in enumerate(plan['blocks']):
        say, wave = block['say'], voices[i]
        seconds = len(wave) / sound.RATE if wave is not None else look.syllables(say) / 6.5
        spoken = words.word_times(say, seconds, wave, sound.RATE)
        lead, said = 0 if i else LEAD, round(seconds * FPS)
        size = lead + said + (TAIL if i == last else REST)
        turns = [t for (w, _), (_, t) in zip(spoken, spoken[1:]) if re.search(r'[.!?…]$', w)]
        picks = [s for s in block['shots'] if 0 <= s['clip'] < len(durations)]
        wants = [max(.5, float(s.get('seconds') or 2)) for s in picks]
        cuts = held(size, wants) if block.get('hold') else split(size, wants, lead + round(turns[0] * FPS) if turns else 0)
        size = sum(cuts)
        if not i:
            cuts[-1] += logo
        shots = shots_of(picks, cuts, at, durations, len(sum((b['shots'] for b in blocks), [])), bool(block['role'] == 'space' and block.get('label') and not block.get('card')))
        end, stop = at + size + (0 if i else logo), at + size
        put = {**style, **(block.get('put') or {})}
        times = [(w, at + lead + round(t * FPS)) for w, t in spoken]
        rows = [] if (put.get('sub') or {}).get('off') else captions(say)
        says = []
        for n, row in enumerate(rows):
            off = times[rows[n + 1][0][0]][1] - 1 if n + 1 < len(rows) else min(stop, at + lead + said + 4)
            says.append(dict(text=[re.sub(r'[.,]$', '', ' '.join(times[j][0] for j in line)) for line in row], at=max(at, times[row[0][0]][1] - 1) if n else at, end=off))
        card = card_at(block.get('card'), times, at, stop)
        if fixed and card and card['kind'] == 'steps':
            card.update(marks=[at, *card['marks'][1:]], first=at)      # 첫 단계는 장면과 함께 나온다
        name = None
        if block.get('label') and not fixed and not card and not (put.get('note') or {}).get('off'):
            name = dict(at=at + 3, end=stop)
        blocks.append(dict(start=at, end=end, stop=stop, shots=shots, says=says, voice_at=at + lead, card=card, name=name, put=put, block=block, whirl=bool(card and not fixed and card['kind'] in ('number', *FULL)),
                           ask=None if i or fixed else stop if plan.get('hook') else times[-1][1], quiet=bool(block.get('quiet')), heard=dict(seconds=round(seconds, 3), words=[round(t, 3) for _, t in spoken]),
                           texts=[t for t in block.get('texts') or [] if t.get('s')], point=None, intro=None, click=None, note=None))
        at = end
    return blocks, at + ((series.END if fixed else END) if plan.get('outro') else 0)


def cues(blocks, total, mute=()):
    """효과음이 나는 때 [(프레임, 종류)]"""
    out, extra = [], []
    for b in blocks:
        extra += [(s['at'], s['sound']) for s in b['shots'] if s.get('sound')]
        if b['ask'] is not None:
            out.append((b['stop'] + 2, 'chime'))   # 로고가 또렷해질 때(0.65초) 딩
        elif b['end'] > b['stop']:
            out.append((b['stop'], 'chime'))       # 시리즈: 커버가 나올 때
        if b['quiet']:
            continue
        if b['ask'] is not None and b['ask'] < b['stop']:
            out.append((b['ask'], 'title'))
        if b['whirl']:
            out.append((max(0, b['start'] - 3), 'label'))
        if b['name']:
            out.append((b['name']['at'], 'label'))
        if b['card']:
            out += [(at, 'title') for at in b['card'].get('marks') or [b['card']['first']]]
            if b['card']['second'] < b['stop'] and b['card'].get('book'):
                out.append((b['card']['second'], 'label'))
    if total > blocks[-1]['end']:
        out.append((blocks[-1]['end'] - 12, 'finish'))
    group = lambda kind: {'chime': 'logo', 'finish': 'end'}.get(kind, kind)
    return [c for c in out if group(c[1]) not in mute] + extra


# ── 재료
def canvas(w, h):
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    return im, ImageDraw.Draw(im)


@lru_cache(maxsize=160)
def text(s, size, fill, stroke=0):
    """검은 테를 두른 큰 글자"""
    face, pad = han(size), 24
    b = face.getbbox(s, stroke_width=stroke)
    im, pen = canvas(b[2] - b[0] + 2 * pad, b[3] - b[1] + 2 * pad)
    pen.text((pad - b[0], pad - b[1]), s, font=face, fill=fill, stroke_width=stroke, stroke_fill=BLACK)
    return np.asarray(im).copy()


@lru_cache(maxsize=160)
def plate(s, size, ink, paper, px=22, py=12, r=8, bold=False):
    """글자 뒤에 색 판. bold: Pretendard, 아니면 제목 글꼴"""
    face = pre(size) if bold else han(size)
    b = face.getbbox(s)
    top, low = face.getbbox('가힣')[1::2]      # 글자마다 판 높이가 달라지지 않게
    w, h = b[2] - b[0] + 2 * px, max(low, b[3]) - min(top, b[1]) + 2 * py
    im, pen = canvas(w, h)
    pen.rounded_rectangle((0, 0, w - 1, h - 1), r, fill=paper)
    pen.text((px - b[0], py - min(top, b[1])), s, font=face, fill=ink)
    return np.asarray(im).copy()


def fitted(s, size, room, make=None, low=30):
    make = make or han
    while size > low and make(size).getlength(s) > room:
        size -= 2
    return size


def shadow(art, blur=12, dy=10, k=.4):
    p = blur * 3
    a = np.pad(art, ((p, p), (p, p), (0, 0)))
    soft = cv2.GaussianBlur(np.roll(a[..., 3], dy, 0), (0, 0), blur).astype(np.float32) * k
    al = a[..., 3:].astype(np.float32) / 255
    alpha = al[..., 0] * 255 + soft * (1 - al[..., 0])
    return np.dstack([a[..., :3] * al * 255 / np.maximum(alpha[..., None], 1), alpha]).astype(np.uint8)


@lru_cache(maxsize=5)
def paper(color):
    """종이 바탕: 잔결 · 섬유 · 가장자리로 갈수록 조금 어둡게"""
    r, h, w = np.random.default_rng(3), H // 2, W // 2
    grain = cv2.GaussianBlur(r.standard_normal((h, w)).astype(np.float32), (0, 0), .8) * 8 + cv2.resize(cv2.GaussianBlur(r.standard_normal((h // 4, w // 4)).astype(np.float32), (0, 0), 3), (w, h)) * 30
    for _ in range(300):
        x, y, a = int(r.integers(w)), int(r.integers(h)), r.random() * 6.3
        cv2.line(grain, (x, y), (int(x + 13 * np.cos(a)), int(y + 13 * np.sin(a))), float(r.choice([-8, 8])), 1, cv2.LINE_AA)
    yy, xx = np.mgrid[0:h, 0:w]
    light = 1.06 - .44 * (((xx - w / 2) / w) ** 2 + ((yy - h / 2) / h) ** 2)
    return cv2.resize(np.clip(np.float32(color) * light[..., None] + grain[..., None], 0, 255).astype(np.uint8), (W, H), interpolation=cv2.INTER_CUBIC)


@lru_cache(maxsize=4)
def torn(w, h, color, seed):
    """찢은 종이 조각: 흰 속살이 보이는 가장자리"""
    r, pad = np.random.default_rng(seed), 24
    size = (h + 2 * pad, w + 2 * pad)

    def rough(n):
        at = np.arange(0, n + 40, 24)
        return np.interp(np.arange(n), at, r.uniform(-9, 9, len(at))) + r.uniform(-2, 2, n)
    yy, xx = np.arange(size[0])[:, None], np.arange(size[1])[None]
    top, low, left, right = pad + rough(size[1]), h + pad + rough(size[1]), pad + rough(size[0]), w + pad + rough(size[0])
    inside = lambda e: (yy > top[None] + e) & (yy < low[None] - e) & (xx > left[:, None] + e) & (xx < right[:, None] - e)
    out = np.dstack([np.full((*size, 3), 246, np.uint8), np.where(inside(0), 255, 0).astype(np.uint8)])
    core = inside(8)
    out[core] = np.dstack([paper(color)[:size[0], :size[1]], np.full(size, 255, np.uint8)])[core]
    return shadow(out)


# ── 움직이는 그림: (화면, 카드, 카드가 시작한 뒤 초, first 뒤 초, second 뒤 초)
def number(fr, c, t, first, _):
    if c.get('name'):
        paste(fr, plate(c['name'], 40, WHITE, (0, 0, 0, 210), 20, 14, 8, True), 540, MID - 170 + 20 * (1 - ease(t / .3)), 1, 0, ease(t / .3))
    value, unit = str(c['value']), c.get('unit') or ''
    whole = value.replace(',', '')
    shown = f'{round(int(whole) * ease(t / .9)):,}' if whole.isdigit() else value
    size = fitted(value, 210, 860 - 90 * len(unit))
    wide, small = han(size).getlength(value), round(size * .44)
    more = han(small).getlength(unit) + 14 if unit else 0
    x = 540 - (wide + more) / 2
    paste(fr, text(shown, size, YELLOW, 8), x + wide / 2, MID, 1 + .12 * max(0, 1 - abs(first) / .12))
    if unit:
        paste(fr, text(unit, small, YELLOW, 6), x + wide + more / 2 + 8, MID + size * .2, 1, 0, ease((t - .1) / .3))


def headline(head, mark, face, room=844):
    """기사 제목을 낱말로 줄 나눔 [[(낱말, 형광펜인지, x)]]"""
    a = head.find(mark) if mark else -1
    b, at, rows, x = a + len(mark or ''), 0, [[]], 0
    gap = face.getlength(' ')
    for w in head.split(' '):
        wide = face.getlength(w)
        if rows[-1] and x + wide > room:
            rows.append([])
            x = 0
        rows[-1].append((w, a >= 0 and at < b and at + len(w) > a, x))
        x += wide + gap
        at += len(w) + 1
    return rows


def news(fr, c, t, first, _):
    """기사 발췌: 제목 한 줄과 매체 · 날짜, 말에 맞춰 형광펜이 지나간다"""
    show, up = ease(t / .3), 40 * (1 - ease(t / .35))
    size = 62
    while size > 40 and len(headline(c['head'], c.get('mark'), pre(size, 'ExtraBold'))) > 3:
        size -= 4
    face = pre(size, 'ExtraBold')
    rows, line = headline(c['head'], c.get('mark'), face), size * 1.55
    y = MID - line * (len(rows) - 1) / 2 + 40 + up
    top = y - line / 2 - 60
    press = plate(c['press'], 34, BLACK, (*WHITE, 255), 16, 10, 4, True)
    paste(fr, press, 118 + press.shape[1] / 2, top, 1, 0, show)
    if c.get('date'):
        day = look.shaded(c['date'], pre(30, 'Regular'), (225, 225, 225))
        paste(fr, day, 118 + press.shape[1] + day.shape[1] / 2 - 6, top, 1, 0, show)
    done, gap = 0, face.getlength(' ')
    for row in rows:
        hot = [(x, face.getlength(w)) for w, on, x in row if on]
        if hot:
            x0, wide = 118 + hot[0][0] - 8, hot[-1][0] + hot[-1][1] - hot[0][0] + 16
            e = int(wide * ease((first - done * .38) / .42))
            done += 1
            if e > 6:
                cv2.rectangle(fr, (int(x0), int(y - size * .7)), (int(x0) + e, int(y + size * .66)), YELLOW, -1)
        for w, on, x in row:
            for ink, clip in ((WHITE, None), (BLACK, x0 + e if on else None)):
                if ink == BLACK and clip is None:
                    continue
                art = plain(w, size, ink)
                if clip is not None:
                    art = art[:, :max(0, int(clip - 118 - x + 4))]
                    if not art.shape[1]:
                        continue
                paste(fr, art, 118 + x - 4 + art.shape[1] / 2, y, 1, 0, show)
        y += line
    y = int(y - line / 2 + 16)
    cv2.line(fr, (118, y), (118 + int(844 * ease(t / .7)), y), (150, 150, 150), 2)


@lru_cache(maxsize=64)
def plain(s, size, ink):
    face = pre(size, 'ExtraBold')
    im, pen = canvas(round(face.getlength(s)) + 8, round(size * 1.6))
    pen.text((4, size * .8), s, font=face, fill=ink, anchor='lm')
    return np.asarray(im).copy()


def why(fr, c, t, first, _):
    paste(fr, text('왜?', 250, YELLOW, 10), 540, MID, back(t / .35), 4 * np.sin(int(t * 12) / 2))


def turn(fr, c, t, first, _):
    """종이 두 장: 왼쪽에서 오른쪽으로"""
    for x, color, ink, sheet, s, at in ((292, NAVY, WHITE, BLACK, c['from'], t), (788, GREEN, BLACK, YELLOW, c['to'], first)):
        p = ease((t - (0 if x < 540 else .12)) / .3)
        paste(fr, torn(400, 420, color, x), x, MID + (1 - p) * 560, 1, -2 if x < 540 else 2)
        k = back((at - .15) / .32)
        paste(fr, plate(s, fitted(s, 84, 310), ink, (*sheet, 255), 24, 16), x, MID, k, -3 if x < 540 else 3)
    go = ease(first / .35)
    if go > 0:
        a, b = 470, 470 + int(140 * go)
        cv2.arrowedLine(fr, (a, MID), (b, MID), WHITE, 34, cv2.LINE_AA, 0, .42)
        cv2.arrowedLine(fr, (a, MID), (b, MID), (235, 60, 50), 18, cv2.LINE_AA, 0, .42)


def weeks(start, end):
    """마지막 날이 든 주까지 많아야 세 주. 월요일부터"""
    a, b = date.fromisoformat(start), date.fromisoformat(end)
    last = b - timedelta(days=b.weekday())
    n = min(3, max(2, (last - (a - timedelta(days=a.weekday()))).days // 7 + 1))
    return a, b, [last - timedelta(days=7 * (n - 1 - i)) for i in range(n)]


def shut(hours):
    """운영 시간 글에서 쉬는 요일(월=0). '월 휴관' 이나, 하루만 빠진 '화~일 11:00~19:00' 이면 월요일. '월~목 …' 은 평일 시간만 적은 것일 수 있어 쉬는 날로 보지 않는다. src/lib/studio/reelTwo.ts shut 과 같은 규칙"""
    names, hours = '월화수목금토일', hours or ''
    rest = {names.index(d) for d in re.findall(r'(?<![가-힣])([월화수목금토일])(?:요일)?\s*휴[관무점]', hours)}
    left, open_ = re.sub(r'(?<![가-힣])[월화수목금토일](?:요일)?\s*휴[관무점]', '', hours), set()
    for m in re.finditer(r'(?<![가-힣])([월화수목금토일])(?:요일)?(?:\s*[~–-]\s*([월화수목금토일])(?:요일)?)?(?![가-힣])', left):
        x, y = names.index(m[1]), names.index(m[2] or m[1])
        open_ |= {(x + n) % 7 for n in range((y - x) % 7 + 1)}
    return rest | (set(range(7)) - open_ if len(open_) == 6 else set())


def calendar(fr, c, t, first, second):
    a, b, rows = weeks(c.get('open') or c['until'], c['until'])
    off = shut(c.get('hours'))
    high = 130 + 84 * len(rows)
    y0 = MID - (high + 70) / 2
    paste(fr, torn(900, high, (250, 248, 240), 12), 540, y0 + high / 2 - (1 - ease(t / .3)) * 700)
    paste(fr, text(f'{b.month}월 {b.day}일까지', 60, BLACK), 540, y0 + 56, back((t - .12) / .3))
    for r, monday in enumerate(rows):
        for d in range(7):
            day = monday + timedelta(days=d)
            q = back((t - .22 - (r * 7 + d) * .02) / .25)
            if q <= 0:
                continue
            x, y, on, lit = 186 + d * 118, y0 + 138 + r * 84, a <= day <= b and d not in off, day == b and first > 0
            paste(fr, plate(str(day.day), 46, BLACK if on else (170, 170, 170), (*(YELLOW if on else (232, 230, 222)), 255), 20, 10, 10), x, y, q * (1 + (.24 * ease(first / .2) if lit else 0)))
            if lit:
                cv2.ellipse(fr, (x, int(y)), (58, 50), -8, -90, -90 + int(360 * ease((first - .1) / .35)), (235, 40, 40), 7, cv2.LINE_AA)
    y = y0 + high + 34
    if c.get('hours'):
        paste(fr, plate(c['hours'], fitted(c['hours'], 46, 420 if c.get('book') else 860), WHITE, (*BLACK, 255), 22, 12), 300 if c.get('book') else 540, y, back((first - .3) / .3), -1.5)
    if c.get('book') and second > 0:
        paste(fr, plate(c['book'], fitted(c['book'], 46, 420 if c.get('hours') else 860), BLACK, (*YELLOW, 255), 22, 12), 776 if c.get('hours') else 540, y, back(second / .3), 1.5)


@lru_cache(maxsize=32)
def icon(name):
    """icons.json 의 도형으로 그린 그림 (200×200 자리)"""
    im, pen = canvas(800, 800)
    for kind, *v in json.loads(Path(__file__).with_name('icons.json').read_text('utf8'))[name]['art']:
        if kind == 'r':
            pen.rounded_rectangle([n * 4 for n in v[:4]], v[4] * 4, fill=v[5])
        elif kind == 'e':
            pen.ellipse([n * 4 for n in v[:4]], fill=v[4])
        elif kind == 'p':
            pen.polygon([n * 4 for n in v[0]], fill=v[1])
        else:
            pen.line([n * 4 for n in v[0]], fill=v[2], width=v[1] * 4)
    return np.asarray(im.resize((230, 230), Image.Resampling.LANCZOS)).copy()


def steps(fr, c, t, first, _):
    """번호 · 그림 · 이름이 말하는 차례대로 나타난다. 번호는 처음부터 보인다"""
    now, n = c['at'] / FPS + t, len(c['steps'])
    xs = (310, 770) if n == 2 else (200, 540, 880)
    for i, s in enumerate(c['steps']):
        u, x = now - c['marks'][i] / FPS, xs[i]
        if i and u > 0:
            a, gap = xs[i - 1], (x - xs[i - 1]) / 2
            for j in range(-1, 2):
                if ease(u / .3) * 3 > j + 1:
                    cv2.circle(fr, (int(a + gap + j * 20), MID), 6, WHITE, -1, cv2.LINE_AA)
        paste(fr, plate(str(i + 1), 46, WHITE if u > 0 else (200, 190, 235), (*(BLACK if u > 0 else (96, 72, 170)), 255), 22, 10, 30), x, MID - 180, 1 + .25 * max(0, 1 - abs(u) / .15))
        if u <= 0:
            continue
        paste(fr, icon(s['icon']) if s.get('icon') else text(str(i + 1), 190, YELLOW, 9), x, MID + (1 - ease(u / .3)) * 120, back(u / .34), 3 * np.sin(int(now * 12) / 2.4 + i))
        paste(fr, plate(s['label'], fitted(s['label'], 54, 270 if n == 3 else 380), BLACK, (*YELLOW, 255), 18, 12), x, MID + 172, back((u - .12) / .3), (-2, 1, 2)[i])


DRAW = dict(number=number, news=news, why=why, turn=turn, when=calendar, steps=steps)
NOTE = '*이해를 돕기 위한 그래픽입니다'
DIM = dict(number=.33, news=.48, why=.36)      # 2026-12-24 밝게


# ── 늘 있는 것
@lru_cache(maxsize=1)
def shade():
    """제목과 자막 뒤만 아주 옅게 어둡게 (곱하는 값 0..255). 글자 둘레의 그림자가 있어 더 어둡게 하지 않는다"""
    y = np.arange(H, dtype=np.float32)
    top, low = np.clip((560 - y) / 180, 0, 1), np.interp(y, [1030, 1120, 1330, 1460], [0, .2, .2, 0])
    return np.repeat(np.repeat((255 * (1 - .08 * top) * (1 - low)).astype(np.uint8)[:, None, None], W, 1), 3, 2)


@lru_cache(maxsize=16)
def title(first, second, bar=None):
    im = np.zeros((300, W, 4), np.uint8)
    for s, (ink, paper), y in zip((first, second), BARS.get(bar, DARK), (87, 213)):
        if not s:
            continue
        p = plate(s, fitted(s, 98, 940), ink, (*paper, 255), 20, 12, 10)
        h, w = p.shape[:2]
        x, top = (W - w) // 2, y - h // 2
        box = im[top:top + h, x:x + w]
        box[p[..., 3] > 0] = p[p[..., 3] > 0]
    return im


@lru_cache(maxsize=8)
def caption(rows, source, k):
    size = min(fitted(s, round(58 * k), 960, lambda n: pre(n, 'ExtraBold'), 34) for s in rows)
    face, line = pre(size, 'ExtraBold'), round(size * 1.24)
    ink = Image.new('L', (W, 320))
    pen = ImageDraw.Draw(ink)
    for i, s in enumerate(rows):
        pen.text((W / 2, 160 - line * (len(rows) - 1 - i)), s, font=face, fill=255, anchor='mm')
    if source:
        pen.text((W / 2, 160 + size * .5 + 26), source, font=pre(30, 'Regular'), fill=225, anchor='mm')
    ink = np.asarray(ink)
    a = ink / 255
    alpha = cv2.GaussianBlur(ink, (0, 0), 7) * (1 - a) + ink
    return np.dstack([np.float32(WHITE) * (ink[..., None] / np.maximum(alpha[..., None], 1)), alpha]).astype(np.uint8)


def nametag(fr, name, about, t, spot):
    """이름은 노란 판, 설명은 검은 판. 물건을 가리지 않게 자막 바로 위 한 줄"""
    k = spot.get('k') or 1
    size = lambda s: (round(60 * s * k), round(40 * s * k))
    room, s = 1000, 1.0
    wide = lambda s: han(size(s)[0]).getlength(name) + 44 + (pre(size(s)[1]).getlength(about) + 50 if about else 0)
    while s > .5 and wide(s) > room:
        s -= .04
    p = plate(name, size(s)[0], BLACK, (*YELLOW, 255), 22, 14)
    q = plate(about, size(s)[1], WHITE, (*BLACK, 255), 20, 18, 8, True) if about else None
    full = p.shape[1] + (q.shape[1] + 10 if about else 0)
    x, y = spot.get('x', NAME[0]) - full / 2, spot.get('y', NAME[1])
    paste(fr, p, x + p.shape[1] / 2, y, back(t / .3))
    if about:
        paste(fr, q, x + full - q.shape[1] / 2, y, back((t - .18) / .3))


def logo_card(fr, t):
    """앞 장면이 남색으로 어두워지고, 로고가 줄무늬로 깨졌다가 노랑을 지나 흰색으로 또렷해진다"""
    k = ease(t / .22) * .93
    fr[:] = cv2.addWeighted(fr, 1 - k, np.full_like(fr, (14, 18, 44)), k, 0)
    g = min(1, max(0, (t - .15) / .5))
    if g <= 0:
        return
    mark = big_mark().copy()
    if g < 1:
        r, out = np.random.default_rng(int(t * 15)), np.zeros_like(mark)
        for y in range(0, len(mark), 9):
            row = np.roll(mark[y:y + 9], int(r.uniform(-1, 1) * 130 * (1 - g) ** 1.5), 1)
            out[y:y + 9] = row if r.random() < .35 + g else 0
        mark = out
    color = np.float32(YELLOW) * (1 - g) + np.float32(WHITE) * g
    paste(fr, np.dstack([np.broadcast_to(color.astype(np.uint8), (*mark.shape, 3)), mark]), 540, MID, 1 + .04 * t)


@lru_cache(maxsize=1)
def big_mark():
    return look.draw_mark(520)


@lru_cache(maxsize=2)
def corner(width):
    return look.white(look.draw_mark(width))


def whirl(fr, k, way):
    """화면이 빙글 도는 흐림. k 1 이 가장 흐림"""
    w, h = W // 2, H // 2
    small, acc = cv2.resize(fr, (w, h), interpolation=cv2.INTER_AREA), np.zeros((h, w, 3), np.float32)
    for i in range(7):
        m = cv2.getRotationMatrix2D((w / 2, h / 2), way * 26 * k * (i / 7 + .3), 1 + .25 * k * (1 + i / 7))
        acc += cv2.warpAffine(small, m, (w, h), borderMode=cv2.BORDER_REFLECT_101)
    return cv2.resize((acc / 7).astype(np.uint8), (W, H), interpolation=cv2.INTER_LINEAR)


def extra_texts(frame, f, b):
    """사람이 더 넣은 글"""
    for t in b['texts']:
        if f < b['stop']:
            size = fitted(t['s'], round(60 * (t.get('k') or 1)), W - 40 - t['x'], lambda n: pre(n, 'ExtraBold'), 28)
            art = look.shaded(t['s'], pre(size, 'ExtraBold'), WHITE)
            paste(frame, art, t['x'] + art.shape[1] / 2, t['y'] + size * .65, 1, 0, min(1, (f - b['start'] + 1) / 9))


def dress(frame, f, b, following, plan):
    """촬영 화면 한 장에 이 릴스의 모든 것을 얹는다"""
    if series.of(plan):
        return series.dress(frame, f, b, plan)
    card = b['card'] if b['card'] and b['card']['at'] <= f < b['card']['end'] else None
    sec = lambda at: (f - at) / FPS
    if card:
        if card['kind'] in FULL:
            frame[:] = paper(dict(turn=CREAM, steps=PURPLE).get(card['kind'], BLUE))
        else:
            dim = DIM[card['kind']] * (ease(sec(card['at']) / .15) if card['kind'] == 'why' else 1)
            frame[:] = cv2.convertScaleAbs(frame, alpha=1 - dim)
        DRAW[card['kind']](frame, card, sec(card['at']), sec(card['first']), sec(card['second']))
    if b['ask'] is not None:
        if f >= b['stop']:
            logo_card(frame, sec(b['stop']))
        elif f >= b['ask']:
            paste(frame, text('?', 300, YELLOW, 10), 540, MID, back(sec(b['ask']) / .34), 6 * np.sin(int(sec(b['ask']) * 12) / 2))
    if b['whirl'] and f - b['start'] < TURN:
        frame[:] = whirl(frame, 1 - (f - b['start']) / TURN, -1)
    if following and following['whirl'] and b['end'] - f <= TURN:
        frame[:] = whirl(frame, (TURN + 1 - (b['end'] - f)) / TURN, 1)
    frame[:] = cv2.multiply(frame, shade(), scale=1 / 255)
    style = plan.get('look') or {}
    spot = style.get('logo') or {}
    if not spot.get('off'):
        art = corner(round(MARK[2] * (spot.get('k') or 1)))
        paste(frame, art, spot.get('x', MARK[0]) + art.shape[1] / 2, spot.get('y', MARK[1]) + art.shape[0] / 2)
    top = b['block'].get('top')
    paste(frame, title(*(top or (plan['title'], plan['place'])), plan.get('bar')), *TITLE, .85 + .15 * back(sec(b['start']) / .25) if top else 1)
    if b['name'] and b['name']['at'] <= f < b['name']['end']:
        nametag(frame, b['block']['label'], b['block'].get('about') or '', sec(b['name']['at']), b['put'].get('note') or {})
    extra_texts(frame, f, b)
    spot = b['put'].get('sub') or {}
    for s in b['says']:
        if s['at'] <= f < s['end']:
            paste(frame, caption(tuple(s['text']), b['block'].get('source') or (NOTE if card and card['kind'] == 'steps' else ''), spot.get('k') or 1), spot.get('x', SUB[0]), spot.get('y', SUB[1]))
