"""편집 지시서(plan.json) + 촬영 원본 → 릴스 한 편.
  python -m reel.make plan.json out.mp4 [--preview preview.mp4]
plan.json: {place, title, clips:[경로], voice:[wav 또는 null], music:true,
            extra_voice:{name} (여는 화면에서 이름 부르는 말 wav),
            intro:{name, say, tags:[볼거리 이름], lines:[안내 줄], shots:[…]} (없으면 여는 화면 없음), outro:true (노란 끝 화면),
            blocks:[{role, label, say, hits:[크게 나올 낱말], facts:[[이름, 값]], shots:[{clip,start,seconds,people,focus}]}]}
            role: open 시작 멘트 · brand 브랜드 소개 · space 공간 소개 · close 마지막 멘트
컷은 박자에 맞추고, 글은 말에 맞춘다. 목소리가 없으면 읽는 속도로 길이를 잡는다."""
import argparse
import json
import subprocess as sp
import tempfile
from pathlib import Path

import cv2
import numpy as np

from . import kinetic, look, motion, sound
from .look import FPS, H, W
from .shots import FFMPEG, FaceBlur, frames_of, probe

FPB = 14               # 한 박자 = 14프레임 (분당 128.6박)
MIN_BEATS = 2          # 한 컷의 가장 짧은 길이 (0.93초)
SLIDE = 7              # 볼거리가 바뀔 때 미는 프레임 수


def split_beats(total, wants):
    """블록 길이를 컷마다 나눈다. 컷이 너무 짧아지면 뒤 컷을 뺀다"""
    wants = wants[:max(1, total // MIN_BEATS)]
    left, out = total, []
    for i, want in enumerate(wants):
        rest = len(wants) - i - 1
        n = left if not rest else round(left * want / max(.01, sum(wants[i:])))
        n = max(MIN_BEATS, min(n, left - rest * MIN_BEATS))
        out.append(n)
        left -= n
    return out


def share(total, wants, pin=0):
    """컷 길이 나누기. pin(둘째 문장이 시작되는 박자)이 있으면 컷 하나를 거기서 바꾼다 (말하는 것과 보이는 것이 같게)"""
    n, whole = min(len(wants), max(1, total // MIN_BEATS)), sum(wants)
    fits = [m for m in range(1, n) if pin >= m * MIN_BEATS and total - pin >= (n - m) * MIN_BEATS]
    if not pin or not fits:
        return split_beats(total, wants)
    m = min(fits, key=lambda m: abs(sum(wants[:m]) / whole * total - pin))
    return split_beats(pin, wants[:m]) + split_beats(total - pin, wants[m:n])


def signature():
    """여닫는 화면에서 늘 하는 두 마디"""
    return {k: sound.load(look.HERE / 'voice' / f'{k}.wav', True) for k in ('intro', 'outro')}


def role_of(plan, i):
    return plan['blocks'][i].get('role') or ('open' if not i else 'close' if i == len(plan['blocks']) - 1 else 'space')


def spoken(say, wave, rest=0.0):
    """말의 길이(초)와 낱말마다 시작하는 때. 목소리가 없으면 읽는 속도로 잡는다"""
    if wave is not None:
        seconds = len(wave) / sound.RATE
    else:
        seconds = look.syllables(say) / 6.0 if say else rest
    return seconds, kinetic.word_times(say, seconds, wave, sound.RATE) if say else []


def intro_cues(plan, voices):
    """여는 화면의 때: 물음 → 더위클리 → 표지"""
    ask, words = spoken(motion.INTRO_SAY, voices.get('intro'))
    name, _ = spoken(plan['intro'].get('say') or '', voices.get('name'))
    burst = 2 + round(words[-1][1] * FPS)
    cover = 2 + round(ask * FPS) + 5
    total = -(-(cover + max(48, round(name * FPS) + 14)) // FPB) * FPB
    return dict(ask=[(w, 2 + round(t * FPS)) for w, t in words[:-1]], burst=burst, cover=cover, total=total, voices=[(2, 'intro'), (cover + 1, 'name')])


def outro_cues(voices):
    length, words = spoken(motion.OUTRO_SAY, voices.get('outro'))
    burst, lock = 5 + round(words[-1][1] * FPS), 5 + round(length * FPS) + 8
    return dict(ask=[(w, 5 + round(t * FPS)) for w, t in words[:-1]], burst=burst, lock=lock, total=-(-(lock + 48) // FPB) * FPB, voices=[(5, 'outro')])


CHAPTERS = {'brand': ('브랜드 소개', kinetic.YELLOW, kinetic.BLACK), 'space': ('공간 소개', kinetic.PURPLE, kinetic.WHITE), 'close': ('마지막으로', kinetic.YELLOW, kinetic.BLACK)}


def timeline(plan, voices, durations, extra):
    """블록 · 컷 · 글의 시작과 끝을 프레임으로 정한다"""
    at, blocks, turn = 0, [], 0
    last = len(plan['blocks']) - 1
    seen = set()

    def cut(picks, frames, start, pin=0):
        """컷마다 길이를 박자로 나누고, 원본이 짧으면 조금 느리게 한다"""
        nonlocal turn
        shots, beats, spare = [], frames // FPB, frames % FPB
        picks = [s for s in picks if 0 <= s['clip'] < len(durations)]
        for n, (want, size) in enumerate(zip(picks, share(beats, [max(.5, float(s.get('seconds') or 2)) for s in picks], pin))):
            count, length = size * FPB + (0 if n else spare), durations[want['clip']]
            need = count / FPS
            speed = float(np.clip(length / (need + .1), .6, 1.0))
            begin = float(np.clip(want.get('start') or 0, 0, max(0, length - need * speed - .05)))
            shots.append(dict(clip=want['clip'], start=begin, frames=count, speed=speed, at=start, people=bool(want.get('people')),
                              focus=float(np.clip(want.get('focus', .5), 0, 1)), push=.09 if turn % 2 == 0 else -.09,
                              # 긴 컷은 가운데 박자에서 한 번 확 다가간다
                              jump=count // FPB // 2 * FPB if count >= 4 * FPB else 0))
            start += count
            turn += 1
        return shots, start

    if plan.get('intro'):
        cues = intro_cues(plan, extra)
        shots, at = cut((plan['intro']['shots'] * 4)[:max(2, min(4, len(plan['intro']['shots'])))], cues['total'], 0)
        blocks.append(dict(role='intro', start=0, end=at, shots=shots, says=[], cues=cues, chapter=None, tag=None, facts=None))
    spaces = [i for i in range(last + 1) if role_of(plan, i) == 'space' and plan['blocks'][i].get('label')]
    for i, block in enumerate(plan['blocks']):
        role, wave = role_of(plan, i), voices[i]
        seconds, words = spoken(block['say'], wave, float(block.get('seconds') or 4))
        chapter = None
        if role in CHAPTERS and role not in seen and block['say']:
            title, back, ink = CHAPTERS[role]
            sub = {'brand': block.get('label') or plan['title'], 'space': f'볼거리 {len(spaces)}가지' if len(spaces) > 1 else block.get('label') or plan['title'], 'close': '언제, 어디서?' if block.get('facts') else plan['title']}[role]
            chapter = kinetic.Chapter(title, sub, back, ink)
        seen.add(role)
        lead = kinetic.CHAPTER_LEAD if chapter else 4
        beats = max(4, -(-(lead + round(seconds * FPS) + (6 if i < last else 12)) // FPB))
        if not i:
            beats = max(beats, MIN_BEATS * min(3, len(block['shots'])))     # 여는 말은 짧아도 컷 세 개는 보이게
        turns = [t for (w, _), (_, t) in zip(words, words[1:]) if w[-1] in '.!?…']
        shots, end = cut(block['shots'], beats * FPB, at, round((lead + turns[0] * FPS) / FPB) if turns else 0)
        times = [(w, at + lead + round(t * FPS)) for w, t in words]
        parts = [[times[j] for j in part] for part in kinetic.chunks(block['say'])] if words else []
        says = []
        for n, part in enumerate(parts):
            stop = parts[n + 1][0][1] - 1 if n + 1 < len(parts) else end
            says.append(kinetic.Caption(part, part[0][1], stop, block.get('hits') or [], len(blocks) + n, 1.25 if role == 'open' else 1.0))
        tag = None
        if role == 'space' and i in spaces:
            tag = kinetic.Tag(spaces.index(i) + 1, len(spaces), block['label'])
        elif role == 'brand' and block.get('label'):
            tag = kinetic.Tag(0, 0, block['label'])
        facts = kinetic.Facts(block['facts'], [at + lead + 14 + 9 * n for n in range(3)]) if block.get('facts') else None
        blocks.append(dict(role=role, start=at, end=end, shots=shots, says=says, voice_at=at + lead, chapter=chapter, tag=tag, facts=facts, label=block.get('label') or ''))
        at = end
    if plan.get('outro'):
        cues = outro_cues(extra)
        # 마지막 컷이 뒤에서 계속 움직이도록 끝 화면에도 컷을 하나 둔다
        shots, _ = cut([dict((plan.get('intro') or plan['blocks'][0])['shots'][0], seconds=9)], -(-cues['burst'] // FPB + -1) * FPB, at)
        blocks.append(dict(role='outro', start=at, end=at + cues['total'], shots=shots, says=[], cues=cues, chapter=None, tag=None, facts=None))
        at += cues['total']
    return blocks, at


def dress(frame, f, b, ends):
    """한 프레임 위에 글과 움직임을 얹는다"""
    t = f - b['start']
    if b['role'] in ends:
        ends[b['role']].draw(frame, t)
        return
    clean = frame.copy() if any(s.slot is None and f >= s.start - 2 for s in b['says']) else None
    look.base(frame, f)
    if b['tag']:
        b['tag'].draw(frame, t - (kinetic.CHAPTER - 10 if b['chapter'] else 3))
    if b['facts']:
        b['facts'].draw(frame, f)
    last = None
    for s in b['says']:
        if s.slot is None and clean is not None and f >= s.start - 2:
            s.place(clean, last, (2,) if b['facts'] else ())
        last = s.slot
        if s.start - 2 <= f < s.end:
            s.draw(frame, f)
    if b['chapter'] and t < kinetic.CHAPTER + 4:
        b['chapter'].draw(frame, t)


def picture(plan, blocks):
    faces = FaceBlur() if any(s['people'] for b in blocks for s in b['shots']) else None
    tail = None
    for i, b in enumerate(blocks):
        side, f = 1 if i % 2 else -1, b['start']
        for j, shot in enumerate(b['shots']):
            for k, frame in enumerate(frames_of(plan['clips'][shot['clip']], shot, faces)):
                f = shot['at'] + k
                if f >= b['end']:
                    break
                if tail is not None and not j and k < SLIDE and not b['chapter']:
                    x = 1 - (1 - (k + 1) / (SLIDE + 1)) ** 3
                    cut = round(W * x)
                    joined = np.empty_like(frame)
                    if side > 0:
                        joined[:, :W - cut], joined[:, W - cut:] = tail[:, cut:], frame[:, :cut]
                    else:
                        joined[:, cut:], joined[:, :cut] = tail[:, :W - cut], frame[:, W - cut:]
                    blur = round(70 * (1 - x)) | 1
                    out = cv2.blur(joined, (blur, 1)) if blur > 3 else joined
                else:
                    out = tail if b['chapter'] and tail is not None and not j and k < 7 else frame
                clean = frame
                yield f, b, out.copy()
        tail = clean
        for f in range(f + 1, b['end']):
            yield f, b, tail.copy()


def soundtrack(path, blocks, total, voices, extra, with_music):
    fx = sound.Desk(total, 77)
    said = []
    for i, b in enumerate(blocks):
        at = b['start']
        if b['role'] in ('intro', 'outro'):
            c = b['cues']
            for n, (_, f) in enumerate(c['ask']):
                sound.pop(fx, at + f, n)
            sound.stamp(fx, at + c['burst'])
            sound.whoosh(fx, at + c['burst'], 1)
            for n, note in enumerate((69, 73, 76, 81)):
                sound.knock(fx, at + c['burst'] + 3 + n * 2, note, False)
            later = at + c.get('cover', c.get('lock', 0))
            sound.whoosh(fx, later, -1)
            sound.stamp(fx, later + 24 if b['role'] == 'intro' else later + 5)
            if b['role'] == 'intro':
                sound.knock(fx, later + 45, 88, False)
            said += [(at + f, extra[key]) for f, key in c['voices'] if extra.get(key) is not None]
            continue
        if b['chapter']:
            sound.whoosh(fx, at + 2, 1)
            sound.stamp(fx, at + 5)
            sound.whoosh(fx, at + kinetic.CHAPTER - 6, -1)
        elif i:
            sound.whoosh(fx, at, 1 if i % 2 else -1)
            sound.knock(fx, at + 2, (69, 73, 76, 81)[i % 4], True)
        for n, s in enumerate(b['says']):
            for f in s.heavy:
                sound.pop(fx, f, n)
        for f in b['facts'].starts[:len(b['facts'].rows)] if b['facts'] else ():
            sound.knock(fx, f + 4, 76, False)
        for shot in b['shots'][1:]:
            sound.knock(fx, shot['at'], 64, False)
    spoken_blocks = [b for b in blocks if b['role'] not in ('intro', 'outro')]
    said += [(b['voice_at'], v) for b, v in zip(spoken_blocks, voices) if v is not None]
    # 드럼은 '더위클리!'와 함께 들어와 끝 화면까지 간다
    first, end = blocks[0], blocks[-1]
    bed = sound.music(total, FPB, first['cues']['burst'] // FPB if first['role'] == 'intro' else 2, (end['start'] + end['cues']['lock']) // FPB + 1 if end['role'] == 'outro' else end['start'] // FPB + 2) if with_music else None
    sound.mix(path, total, bed, fx.out, said)


def loudness(src, dst):
    sp.run([FFMPEG, '-v', 'error', '-y', '-i', str(src), '-af', 'loudnorm=I=-14.5:TP=-1.5:LRA=9', '-ar', '48000', str(dst)], check=True, timeout=300)


def make(plan, out, preview=None):
    voices = [sound.load(v, plan.get('voice_ready', False)) if v else None for v in (plan.get('voice') or [None] * len(plan['blocks']))]
    extra = {k: sound.load(v, plan.get('voice_ready', False)) for k, v in (plan.get('extra_voice') or {}).items() if v}
    if any(v is not None for v in voices):
        extra = {**signature(), **extra}
    durations = [probe(c) for c in plan['clips']]
    blocks, total = timeline(plan, voices, durations, extra)
    ends = {}
    if plan.get('intro'):
        ends['intro'] = motion.Intro(plan['intro'].get('name') or plan['title'], plan['intro'].get('tags') or [], plan['intro'].get('lines') or [], blocks[0]['cues'])
    if plan.get('outro'):
        ends['outro'] = motion.Outro(blocks[-1]['cues'])
    with tempfile.TemporaryDirectory() as tmp:
        raw, wav = Path(tmp) / 'raw.wav', Path(tmp) / 'mix.wav'
        soundtrack(raw, blocks, total, voices, extra, plan.get('music', True))
        loudness(raw, wav)
        cmd = [FFMPEG, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-i', str(wav),
               '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
               '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-c:a', 'aac', '-b:a', '256k', '-t', f'{total / FPS:.3f}', '-movflags', '+faststart', str(out)]
        with sp.Popen(cmd, stdin=sp.PIPE) as proc:
            for f, b, frame in picture(plan, blocks):
                dress(frame, f, b, ends)
                proc.stdin.write(frame.tobytes())
            proc.stdin.close()
            if proc.wait():
                raise RuntimeError('영상 저장에 실패했습니다.')
    if preview:
        sp.run([FFMPEG, '-v', 'error', '-y', '-i', str(out), '-vf', 'scale=720:1280', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', str(preview)], check=True, timeout=900)
    return dict(seconds=round(total / FPS, 1), cuts=sum(len(b['shots']) for b in blocks), clips=len({s['clip'] for b in blocks for s in b['shots']}),
                voice=any(v is not None for v in voices), segments=[dict(clip=s['clip'] + 1, start=round(s['start'], 2), duration=round(s['frames'] / FPS, 2), caption=b.get('label', '') if j == 0 else '')
                                                                    for b in blocks for j, s in enumerate(b['shots'])])


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('plan')
    ap.add_argument('out')
    ap.add_argument('--preview')
    a = ap.parse_args()
    print(json.dumps(make(json.loads(Path(a.plan).read_text()), a.out, a.preview), ensure_ascii=False))
