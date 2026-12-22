"""편집 지시서(plan.json) + 촬영 원본 → 릴스 한 편.
  python -m reel.make plan.json out.mp4 [--preview preview.mp4]
plan.json: {place, title, clips:[경로], voice:[wav 또는 null], music:true,
            intro:{name, tags:[볼거리 이름], lines:[안내 줄], shots:[…]} (없으면 여는 화면 없음), outro:true (노란 끝 화면),
            blocks:[{role, label, say, facts:[[이름, 값]], shots:[{clip,start,seconds,people,focus}]}]}
            role: open 시작 멘트 · brand 브랜드 소개 · space 공간 소개 · close 마지막 멘트
컷은 박자에 맞추고, 글은 말에 맞춘다. 목소리가 없으면 읽는 속도로 길이를 잡는다."""
import argparse
import json
import subprocess as sp
import tempfile
from pathlib import Path

import cv2
import numpy as np

from . import look, motion, sound
from .look import FPS, H, W
from .shots import FFMPEG, FaceBlur, frames_of, probe

FPB = 14               # 한 박자 = 14프레임 (분당 128.6박)
MIN_BEATS = 2          # 한 컷의 가장 짧은 길이 (0.93초)
SLIDE = 7              # 장이 바뀔 때 미는 프레임 수
VOICE_LEAD = 3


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


def role_of(plan, i):
    return plan['blocks'][i].get('role') or ('open' if not i else 'close' if i == len(plan['blocks']) - 1 else 'space')


def timeline(plan, voices, durations):
    """블록 · 컷 · 글의 시작과 끝을 프레임으로 정한다"""
    at, blocks, turn = 0, [], 0
    last = len(plan['blocks']) - 1
    lead = motion.INTRO_BEATS if plan.get('intro') else 0

    def cut(picks, beats, start):
        """컷마다 길이를 나누고, 원본이 짧으면 조금 느리게 한다"""
        nonlocal turn
        shots = []
        picks = [s for s in picks if 0 <= s['clip'] < len(durations)]
        for want, n in zip(picks, split_beats(beats, [max(.5, float(s.get('seconds') or 2)) for s in picks])):
            frames, length = n * FPB, durations[want['clip']]
            need = frames / FPS
            speed = float(np.clip(length / (need + .1), .6, 1.0))
            begin = float(np.clip(want.get('start') or 0, 0, max(0, length - need * speed - .05)))
            shots.append(dict(clip=want['clip'], start=begin, frames=frames, speed=speed, at=start, people=bool(want.get('people')),
                              focus=float(np.clip(want.get('focus', .5), 0, 1)), push=.045 if turn % 2 == 0 else -.045))
            start += frames
            turn += 1
        return shots, start

    if lead:
        shots, at = cut(plan['intro']['shots'], lead, 0)
        blocks.append(dict(role='intro', start=0, end=at, shots=shots, says=[], label='', facts=[], voice_at=0))
    for i, block in enumerate(plan['blocks']):
        if voices[i] is not None:
            spoken = round(len(voices[i]) / sound.SAMPLE)
        else:
            spoken = round((look.syllables(block['say']) / 6.0 if block['say'] else float(block.get('seconds') or 4)) * FPS)
        beats = max(4, -(-(spoken + VOICE_LEAD + (9 if i < last else 16)) // FPB))
        if not i:
            beats = max(beats, MIN_BEATS * min(3, len(block['shots'])))     # 여는 말은 짧아도 컷 세 개는 보이게
        if i == last:
            beats += -(at // FPB + beats + (motion.OUTRO_BEATS if plan.get('outro') else 0)) % 4
        shots, start = cut(block['shots'], beats, at)
        lines, pos = look.phrases(block['say']), at + VOICE_LEAD
        weight = sum(look.syllables(x) + 1.5 for x in lines)
        says = []
        for x in lines:
            end = pos + spoken * (look.syllables(x) + 1.5) / weight
            says.append(dict(text=x, start=round(pos), end=round(end)))
            pos = end
        for a, b in zip(says, says[1:]):
            a['end'] = b['start']
        if says:
            says[-1]['end'] = start
        blocks.append(dict(role=role_of(plan, i), start=at, end=start, shots=shots, says=says, label=block.get('label') or '', facts=block.get('facts') or [], voice_at=at + VOICE_LEAD))
        at = start
    if plan.get('outro'):
        blocks.append(dict(role='outro', start=at, end=at + motion.OUTRO_BEATS * FPB, shots=[], says=[], label='', facts=[], voice_at=at))
        at += motion.OUTRO_BEATS * FPB
    return blocks, at


def lettering(plan, blocks):
    """블록마다 머리글 · 제목 · 본문 글 층을 미리 그린다"""
    count = 0
    for b in blocks:
        b['kicker'] = b['title'] = None
        ends = b['role'] in ('open', 'close')
        if b['role'] in ('intro', 'outro') or not ends and not b['label']:
            continue
        count += b['role'] == 'space'
        title = plan['title'] if ends else b['label'] if b['role'] == 'brand' else f'{count:02} {b["label"]}'
        kicker = {'open': plan['place'], 'brand': 'BRAND', 'close': 'VENUE' if b['facts'] else plan['place']}.get(b['role'], f'POPUP ITEM · {b["label"]}')
        face = look.fit(title, look.title_font, 84 if ends else 80, look.MAX_TEXT, 48)
        b['kicker'] = look.Layer(kicker, look.fit(kicker, look.body_font, 36, look.MAX_TEXT, 24), look.LEFT, look.KICKER_Y - 8)
        b['title'] = look.Layer(title, face, look.LEFT, look.TITLE_Y + 40 - face.size // 2)
        face = look.font('Pretendard-ExtraBold.woff2', 36)
        b['rows'] = [(look.Layer(k, face, look.LEFT, 1492 + 54 * n), look.Layer(v, face, look.LEFT + 130, 1492 + 54 * n)) for n, (k, v) in enumerate(b['facts'][:3])]
        for s in b['says']:
            size = 46
            while size > 34 and len(look.wrap(s['text'], look.body_font(size))) > 2:
                size -= 2
            face = look.body_font(size)
            s['layers'] = [look.Layer(line, face, look.LEFT, look.BODY_Y + j * look.BODY_STEP) for j, line in enumerate(look.wrap(s['text'], face))]


def write_text(frame, f, b):
    t = f - b['start']
    if b['title']:
        b['kicker'].draw(frame, t * 1.8)
        b['title'].draw(frame, (t - 2) / 1.6)
        for n, row in enumerate(b['rows']):
            for layer in row:
                layer.draw(frame, (t - 14 - 7 * n) * 1.4)
    for s in b['says']:
        if s['start'] <= f < s['end']:
            shown = (f - s['start'] + 1) * max(1.0, len(s['text']) / max(6, (s['end'] - s['start']) * .55))
            for layer in s['layers']:
                layer.draw(frame, shown)
                shown -= len(layer.text)


def dress(frame, f, b, opener):
    """한 프레임 위에 글과 움직임을 얹는다"""
    if b['role'] == 'intro':
        opener.draw(frame, f - b['start'], b['end'] - b['start'])
        return
    look.base(frame)
    write_text(frame, f, b)
    if b['role'] == 'outro':
        motion.outro(frame, f - b['start'], b['end'] - b['start'])


def picture(plan, blocks):
    faces = FaceBlur() if any(s['people'] for b in blocks for s in b['shots']) else None
    tail = None
    for i, b in enumerate(blocks):
        if b['role'] == 'outro':
            for f in range(b['start'], b['end']):
                yield f, b, tail.copy()
            continue
        side = 1 if i % 2 else -1
        for j, shot in enumerate(b['shots']):
            for k, frame in enumerate(frames_of(plan['clips'][shot['clip']], shot, faces)):
                if tail is not None and not j and k < SLIDE:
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
                    out = frame
                clean = frame
                yield shot['at'] + k, b, out.copy()
        tail = clean


def soundtrack(path, blocks, total, voices, with_music):
    fx = sound.Desk(total, 77)
    for i, b in enumerate(blocks):
        if b['role'] == 'intro':
            for f, note in ((1, 69), (6, 76)):
                sound.knock(fx, f, note, True)
            sound.whoosh(fx, 9, 1)
            sound.stamp(fx, 19)
            sound.whoosh(fx, 24, -1)
            sound.knock(fx, 57, 88, False)
            continue
        if i:
            sound.whoosh(fx, b['start'], 1 if i % 2 else -1)
        if b['role'] == 'outro':
            sound.stamp(fx, b['start'] + 9)
            for n, note in enumerate((69, 73, 76, 81)):
                sound.knock(fx, b['start'] + 9 + n * 2, note, False)
            continue
        sound.knock(fx, b['start'] + 2, (69, 73, 76, 81)[i % 4], True)
        for j in range(0, min(len(b['title'].text), 14) if b['title'] else 0, 2):
            sound.tick(fx, b['start'] + 3 + j * 1.6, j)
        for shot in b['shots'][1:]:
            sound.knock(fx, shot['at'], 64, False)
    # 드럼은 여는 화면이 끝나면서 들어오고, 끝 화면(없으면 마지막 멘트)에서 빠진다
    bed = sound.music(total, FPB, blocks[1]['start'] // FPB if blocks[0]['role'] == 'intro' else 2, blocks[-1]['start'] // FPB + (0 if blocks[-1]['role'] == 'outro' else 2)) if with_music else None
    sound.mix(path, total, bed, fx.out, [(b['voice_at'], v) for b, v in zip([b for b in blocks if b['role'] not in ('intro', 'outro')], voices) if v is not None])


def loudness(src, dst):
    sp.run([FFMPEG, '-v', 'error', '-y', '-i', str(src), '-af', 'loudnorm=I=-14.5:TP=-1.5:LRA=9', '-ar', '48000', str(dst)], check=True, timeout=300)


def make(plan, out, preview=None):
    voices = [sound.load(v, plan.get('voice_ready', False)) if v else None for v in (plan.get('voice') or [None] * len(plan['blocks']))]
    durations = [probe(c) for c in plan['clips']]
    blocks, total = timeline(plan, voices, durations)
    lettering(plan, blocks)
    opener = motion.Intro(plan['intro'].get('name') or plan['title'], plan['intro'].get('tags') or [], plan['intro'].get('lines') or []) if plan.get('intro') else None
    with tempfile.TemporaryDirectory() as tmp:
        raw, wav = Path(tmp) / 'raw.wav', Path(tmp) / 'mix.wav'
        soundtrack(raw, blocks, total, voices, plan.get('music', True))
        loudness(raw, wav)
        cmd = [FFMPEG, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-i', str(wav),
               '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
               '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-c:a', 'aac', '-b:a', '256k', '-t', f'{total / FPS:.3f}', '-movflags', '+faststart', str(out)]
        with sp.Popen(cmd, stdin=sp.PIPE) as proc:
            for f, b, frame in picture(plan, blocks):
                dress(frame, f, b, opener)
                proc.stdin.write(frame.tobytes())
            proc.stdin.close()
            if proc.wait():
                raise RuntimeError('영상 저장에 실패했습니다.')
    if preview:
        sp.run([FFMPEG, '-v', 'error', '-y', '-i', str(out), '-vf', 'scale=720:1280', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', str(preview)], check=True, timeout=900)
    return dict(seconds=round(total / FPS, 1), cuts=sum(len(b['shots']) for b in blocks), clips=len({s['clip'] for b in blocks for s in b['shots']}),
                voice=any(v is not None for v in voices), segments=[dict(clip=s['clip'] + 1, start=round(s['start'], 2), duration=round(s['frames'] / FPS, 2), caption=b['label'] if j == 0 else '')
                                                                    for b in blocks for j, s in enumerate(b['shots'])])


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('plan')
    ap.add_argument('out')
    ap.add_argument('--preview')
    a = ap.parse_args()
    print(json.dumps(make(json.loads(Path(a.plan).read_text()), a.out, a.preview), ensure_ascii=False))
