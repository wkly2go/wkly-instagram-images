"""편집 지시서(plan.json) + 촬영 원본 → 릴스 한 편.
  python -m reel.make plan.json out.mp4 [--preview preview.mp4]
  python -m reel.make plan.json 폴더 --snaps      포인터로 누를 자리를 고를 화면들 (pointer.py)
plan.json: {place, title, clips:[경로], voice:[wav 또는 null], outro:true (노란 끝 화면),
            blocks:[{role, label, say, facts:[[이름, 값]], point:{shot,x,y}, shots:[{clip,start,seconds,people,focus}]}]}
            role: open 시작 멘트 · brand 브랜드 소개 · space 공간 소개 · close 마지막 멘트
사람이 이야기하듯 목소리가 이끈다. 화면 글은 첫 제목 · 볼거리 이름 · 한 줄 자막 · 마지막 안내뿐이다.
움직이는 그림은 여는 로고 (look.Intro) 와 물건을 짚는 마우스 포인터뿐이고, 배경음악 없이 로고 · 글 · 끝 화면 · 누르는 때에만 짧은 효과음이 난다 (cues).
목소리가 없으면 읽는 속도로 길이를 잡는다."""
import argparse
import json
import re
import subprocess as sp
import tempfile
from itertools import islice
from pathlib import Path

import cv2
import numpy as np

from . import look, pointer, sound, words
from .look import FPS, H, W
from .shots import FFMPEG, FaceBlur, frames_of, probe

LEAD = 12              # 화면이 시작되고 첫 말이 나올 때까지
REST = 6               # 멘트 사이 쉬는 프레임
SHORT = 34             # 한 컷의 가장 짧은 길이
END = 66               # 노란 끝 화면
OPENING = 48           # 말이 없을 때 여는 로고가 머무는 프레임
MELT = 10              # 끝 화면으로 넘어가는 프레임
SNAP = 540, 960        # 누를 자리를 고를 화면의 크기


def split(total, wants, pin=0):
    """멘트 길이를 컷마다 나눈다. 너무 짧아지면 뒤 컷을 뺀다. pin(둘째 문장의 시작)이 있으면 컷 하나를 거기서 바꾼다"""
    n = min(len(wants), max(1, total // SHORT))
    wants, edges = np.array(wants[:n], float), []
    if n > 1:
        edges = [round(x) for x in np.cumsum(wants)[:-1] / wants.sum() * total]
        if pin:
            edges[min(range(n - 1), key=lambda i: abs(edges[i] - pin))] = pin
        for i in range(n - 1):
            edges[i] = int(np.clip(edges[i], (edges[i - 1] if i else 0) + SHORT, total - (n - 1 - i) * SHORT))
    return np.diff([0, *edges, total]).tolist()


def timeline(plan, voices, durations):
    """멘트 · 컷 · 자막의 시작과 끝을 프레임으로 정한다"""
    at, blocks, turn, last = 0, [], 0, len(plan['blocks']) - 1
    for i, block in enumerate(plan['blocks']):
        say, wave = block['say'], voices[i]
        seconds = len(wave) / sound.RATE if wave is not None else look.syllables(say) / 6 if say else float(block.get('seconds') or 4)
        spoken = words.word_times(say, seconds, wave, sound.RATE) if say else []
        lead = LEAD if not i else 0
        size = lead + round(seconds * FPS) + (20 if i == last else REST)
        turns = [t for (w, _), (_, t) in zip(spoken, spoken[1:]) if re.search(r'[.!?…]$', w)]
        picks = [s for s in block['shots'] if 0 <= s['clip'] < len(durations)]
        shots, start = [], at
        for want, frames in zip(picks, split(size, [max(.5, float(s.get('seconds') or 2)) for s in picks], lead + round(turns[0] * FPS) if turns else 0)):
            length = durations[want['clip']]
            speed = float(np.clip(length / (frames / FPS + .1), .6, 1))
            begin = float(np.clip(want.get('start') or 0, 0, max(0, length - frames / FPS * speed - .05)))
            shots.append(dict(clip=want['clip'], start=begin, frames=frames, speed=speed, at=start, people=bool(want.get('people')),
                              focus=float(np.clip(want.get('focus', .5), 0, 1)), push=.04 if turn % 2 == 0 else -.04))
            start += frames
            turn += 1
        end, said = at + size, at + lead + round(seconds * FPS)
        times = [(w, at + lead + round(t * FPS)) for w, t in spoken]
        parts = words.chunks(say) if spoken else []
        says = []
        for n, part in enumerate(parts):
            stop = times[parts[n + 1][0]][1] if n + 1 < len(parts) else said + 5
            says.append(words.Subtitle(' '.join(times[j][0] for j in part), times[part[0]][1] - 1, stop))
        note = intro = None
        if not i:
            intro = look.Intro(at, at + (min(75, max(36, lead + round(turns[0] * FPS))) if turns else OPENING))
            title = look.fit(plan['title'], look.title_font, 118, 900, 48)
            note = look.Lines([(plan['place'], look.fit(plan['place'], look.body_font, 46, 900, 30)), (plan['title'], title)], 400, intro.end - 3, end)
        elif i == 1 and block.get('role') == 'brand':
            # 여는 소개가 이어지는 동안 제목을 그대로 둔다
            note = blocks[0]['note']
            note.end = end
        elif i == last and block.get('facts'):
            # 언제 · 어디인지 말하는 동안 왼쪽 위에 적어 둔다
            note = look.Lines([(v, look.fit(v, look.title_font, 58, 900, 36)) for _, v in block['facts']], 400, at + 6, end + 99)
        point = block.get('point') if block.get('role') in ('brand', 'space') and pointer.usable(block.get('point'), shots) else None
        click = shots[point['shot']]['at'] + pointer.CLICK if point else None
        if block.get('label') and block.get('role') == 'space':
            # 첫 컷에서 누르면 이름도 그때 함께 나온다
            note = look.Lines([(block['label'], look.fit(block['label'], look.title_font, 76, 900, 48))], 400, click if point and not point['shot'] else at + 2, end)
        blocks.append(dict(intro=intro, start=at, end=end, shots=shots, says=says, voice_at=at + lead, note=note, point=point, click=click))
        at = end
    return blocks, at + (END if plan.get('outro') else 0)


def cues(blocks, total):
    """효과음이 나는 때 [(프레임, 종류)]. 첫 낱말을 가리지 않게 글보다 조금 먼저 낸다"""
    out, seen = [], None
    for b in blocks:
        if b['intro']:
            out += [(b['intro'].rise(i), f'letter{i}') for i in range(len(look.MARK))] + [(b['intro'].leave - 2, 'move')]
        if b['note'] and b['note'] is not seen:
            seen = b['note']
            if seen.start != b['click']:
                out.append((seen.start, 'title') if b['intro'] else (seen.start - 5, 'label'))
        if b['click'] is not None:
            out.append((b['click'], 'click'))
    if total > blocks[-1]['end']:
        out.append((blocks[-1]['end'], 'end'))
    return out


def picture(plan, blocks, total):
    faces = FaceBlur() if any(s['people'] for b in blocks for s in b['shots']) else None
    frame, corner = None, look.Calm(*look.CORNER, *look.logo().shape[::-1])
    for b in blocks:
        for i, shot in enumerate(b['shots']):
            clean = frames_of(plan['clips'][shot['clip']], shot, faces)
            here = b['point'] and b['point']['shot'] == i
            for frame, k, spot in pointer.follow(clean, b['point']) if here else ((c, k, None) for k, c in enumerate(clean)):
                pointer.draw(frame, k, spot, shot['frames'])
                dress(frame, shot['at'] + k, b, corner)
                yield frame
    for k in range(total - blocks[-1]['end']):
        card, a = look.end_card(), min(1, (k + 1) / MELT)
        yield card if a == 1 else (frame * (1 - a) + card * a).astype(np.uint8)


def dress(frame, f, b, corner):
    intro = b['intro'] if b['intro'] and f < b['intro'].end else None
    if intro:
        intro.draw(frame, f)
    else:
        corner.draw(frame)
    look.base(frame, corner=not intro)
    if b['note']:
        b['note'].draw(frame, f)
    for s in b['says']:
        if s.start <= f < s.end:
            s.draw(frame, f)


def snaps(plan, folder):
    """브랜드 · 공간 멘트의 컷마다 포인터가 누를 순간의 화면 한 장. 여기서 고른 자리가 영상에서도 같은 자리다"""
    out, names = [], [b['label'] for b in plan['blocks']]
    for n, b in enumerate(prepare(plan)[1]):
        if plan['blocks'][n]['role'] not in ('brand', 'space'):
            continue
        for i, shot in enumerate(b['shots']):
            if shot['frames'] <= pointer.CLICK + 8:
                continue
            frame = next(islice(frames_of(plan['clips'][shot['clip']], shot), pointer.CLICK, None))
            file = Path(folder) / f'snap{n:02}-{i}.jpg'
            cv2.imwrite(str(file), cv2.cvtColor(cv2.resize(frame, SNAP, interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 82])
            out.append(dict(block=n, shot=i, label=names[n], say=plan['blocks'][n]['say'], file=str(file)))
    return out


def prepare(plan):
    voices = [sound.load(v, plan.get('voice_ready', False)) if v else None for v in (plan.get('voice') or [None] * len(plan['blocks']))]
    return voices, *timeline(plan, voices, [probe(c) for c in plan['clips']])


def loudness(src, dst):
    sp.run([FFMPEG, '-v', 'error', '-y', '-i', str(src), '-af', 'loudnorm=I=-14.5:TP=-1.5:LRA=9', '-ar', '48000', str(dst)], check=True, timeout=300)


def make(plan, out, preview=None):
    voices, blocks, total = prepare(plan)
    with tempfile.TemporaryDirectory() as tmp:
        raw, wav = Path(tmp) / 'raw.wav', Path(tmp) / 'mix.wav'
        said = [(b['voice_at'], v) for b, v in zip(blocks, voices) if v is not None]
        sound.mix(raw, total, said, sound.effects(total, cues(blocks, total)))
        if said:
            loudness(raw, wav)
        else:
            # 말이 없으면 효과음뿐이라 크기를 맞추지 않는다 (짧은 소리만 커진다)
            wav = raw
        cmd = [FFMPEG, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-i', str(wav),
               '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
               '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-c:a', 'aac', '-b:a', '256k', '-t', f'{total / FPS:.3f}', '-movflags', '+faststart', str(out)]
        with sp.Popen(cmd, stdin=sp.PIPE) as proc:
            for frame in picture(plan, blocks, total):
                proc.stdin.write(frame.tobytes())
            proc.stdin.close()
            if proc.wait():
                raise RuntimeError('영상 저장에 실패했습니다.')
    if preview:
        sp.run([FFMPEG, '-v', 'error', '-y', '-i', str(out), '-vf', 'scale=720:1280', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', str(preview)], check=True, timeout=900)
    return dict(seconds=round(total / FPS, 1), cuts=sum(len(b['shots']) for b in blocks), clips=len({s['clip'] for b in blocks for s in b['shots']}),
                voice=any(v is not None for v in voices), points=sum(b['point'] is not None for b in blocks), segments=[dict(clip=s['clip'] + 1, start=round(s['start'], 2), duration=round(s['frames'] / FPS, 2), caption=block.get('label', '') if j == 0 else '')
                                                                    for b, block in zip(blocks, plan['blocks']) for j, s in enumerate(b['shots'])])


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('plan')
    ap.add_argument('out')
    ap.add_argument('--preview')
    ap.add_argument('--snaps', action='store_true')
    a = ap.parse_args()
    todo = json.loads(Path(a.plan).read_text())
    print(json.dumps(snaps(todo, a.out) if a.snaps else make(todo, a.out, a.preview), ensure_ascii=False))
