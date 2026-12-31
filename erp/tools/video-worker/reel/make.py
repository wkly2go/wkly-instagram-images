"""편집 지시서(plan.json) + 촬영 원본 → 릴스 한 편.
  python -m reel.make plan.json out.mp4 [--preview preview.mp4]
  python -m reel.make plan.json 폴더 --snaps      포인터로 누를 자리를 고를 화면들 (pointer.py)
  --voice voice.m4a 는 멘트만 이어 붙인 소리 (편집 화면에서 미리 듣는 것)
plan.json: {place, title, clips:[경로], voice:[wav 또는 null], outro:true (노란 끝 화면),
            blocks:[{role, label, say, facts:[[이름, 값]], point:{shot,x,y}, shots:[{clip,start,seconds,people,focus}]}]}
            role: open 시작 멘트 · brand 브랜드 소개 · space 공간 소개 · close 마지막 멘트
편집 화면(인트라넷)에서 고친 것은 덧붙는 칸이고, 없으면 늘 쓰는 모양이다 (값은 reel-plan.mjs tidy 가 확인):
  look: {logo · note · sub: {x, y, k(크기 배율), off}, mute: [끌 효과음]} 전체 · blocks[].put: {note, sub} 그 장면만
  blocks[].hold 컷 길이를 적은 초 그대로 · texts:[{s,x,y,k}] 더 넣은 글 · quiet 효과음 끔 · shots[].sound 컷이 바뀔 때 효과음
사람이 이야기하듯 목소리가 이끈다. 화면 글은 첫 제목 · 볼거리 이름 · 한 줄 자막 · 마지막 안내뿐이다.
움직이는 그림은 여는 로고 (look.Intro) 와 물건을 짚는 마우스 포인터뿐이고, 배경음악 없이 로고 · 글 · 끝 화면 · 누르는 때에만 짧은 효과음이 난다 (cues).
목소리가 없으면 읽는 속도로 길이를 잡는다.
form 이 'two' 면 질문으로 여는 새 모양이다 (two.py · 2026-12-24 부터 새 릴스는 모두 이것). cover_frame: 맨 앞 몇 프레임에 넣을 커버 그림."""
import argparse
import json
import re
import subprocess as sp
import tempfile
from itertools import islice
from pathlib import Path

import cv2
import numpy as np

from . import look, pointer, series, sound, two, words
from .look import FPS, H, W
from .shots import FFMPEG, FaceBlur, frames_of, probe

LEAD = 12              # 화면이 시작되고 첫 말이 나올 때까지
REST = 6               # 멘트 사이 쉬는 프레임
SHORT = 34             # 한 컷의 가장 짧은 길이
END = 66               # 노란 끝 화면
OPENING = 48           # 말이 없을 때 여는 로고가 머무는 프레임
MELT = 10              # 끝 화면으로 넘어가는 프레임
BEAT = 15              # 사람이 정한 컷의 가장 짧은 길이
SNAP = 540, 960        # 누를 자리를 고를 화면의 크기
COVER = 3              # 커버를 맨 앞에 보이는 프레임 (틱톡은 영상 속 한 장면만 커버로 쓸 수 있다)
LIMIT = 59 * FPS       # 질문으로 여는 릴스의 가장 긴 길이 (2026-12-24 대표 '59초로 만들어')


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


def held(size, wants):
    """사람이 정한 길이 그대로. 말보다 짧으면 마지막 컷이 말이 끝날 때까지 이어지고, 길면 말이 끝난 뒤에도 보여 준다"""
    cuts = [max(BEAT, round(w * FPS)) for w in wants]
    cuts[-1] += max(0, size - sum(cuts))
    return cuts


def shots_of(picks, cuts, at, durations, turn, stay=False):
    """컷마다 영상에서 가져올 자리와 속도. stay: 물건이 보이는 순간(start 부터 seconds)을 벗어나지 않게 먼저 느리게(0.5배까지) 하고, 그래도 모자라면 앞뒤로 고르게 넓힌다"""
    out = []
    for n, (want, frames) in enumerate(zip(picks, cuts)):
        length = durations[want['clip']]
        # 0.6배로도 못 채우는 짧은 파일만 0.4배까지 (그보다 모자라면 마지막 화면이 멈춰 있는다)
        slow = float(np.clip(length / (frames / FPS + .1), .4, .6))
        speed = float(np.clip(length / (frames / FPS + .1), slow, 1))
        begin = want.get('start') or 0
        if stay:
            need, room = frames / FPS, min(length - begin, max(.5, float(want.get('seconds') or 2)))
            speed = float(np.clip(room / (need + .1), min(slow, .5), 1))
            begin -= max(0, need * speed + .05 - room) / 2
        begin = float(np.clip(begin, 0, max(0, length - frames / FPS * speed - .05)))
        out.append(dict(clip=want['clip'], start=begin, frames=frames, speed=speed, at=at, people=bool(want.get('people')), clear=want.get('clear'), sound=want.get('sound'),
                        focus=float(np.clip(want.get('focus', .5), 0, 1)), push=.04 if (turn + n) % 2 == 0 else -.04))
        at += frames
    return out


def lines_at(rows, spot, start, end, y=400):
    """rows: [(글, 글꼴 만들기, 크기, 가장 작은 크기)]. 옮기거나 키운 자리(spot)를 따른다"""
    if spot.get('off'):
        return None
    k, x = spot.get('k') or 1, spot.get('x', 58)
    room = max(200, min(900 * max(1, k), W - 40 - x))
    return look.Lines([(t, look.fit(t, make, round(size * k), room, round(low * min(1, k)))) for t, make, size, low in rows], spot.get('y', y), start, end, x)


def timeline(plan, voices, durations):
    """멘트 · 컷 · 자막의 시작과 끝을 프레임으로 정한다"""
    if plan.get('form') == 'two':
        return two.timeline(plan, voices, durations, (split, held, shots_of))
    at, blocks, turn, last = 0, [], 0, len(plan['blocks']) - 1
    style = plan.get('look') or {}
    corner = look.Corner(style.get('logo'))
    for i, block in enumerate(plan['blocks']):
        say, wave = block['say'], voices[i]
        seconds = len(wave) / sound.RATE if wave is not None else look.syllables(say) / 6 if say else float(block.get('seconds') or 4)
        spoken = words.word_times(say, seconds, wave, sound.RATE) if say else []
        lead = LEAD if not i else 0
        size = lead + round(seconds * FPS) + (20 if i == last else REST)
        turns = [t for (w, _), (_, t) in zip(spoken, spoken[1:]) if re.search(r'[.!?…]$', w)]
        picks = [s for s in block['shots'] if 0 <= s['clip'] < len(durations)]
        wants = [max(.5, float(s.get('seconds') or 2)) for s in picks]
        cuts = held(size, wants) if block.get('hold') else split(size, wants, lead + round(turns[0] * FPS) if turns else 0)
        size = sum(cuts)
        put = {**style, **(block.get('put') or {})}
        spot, under = put.get('note') or {}, put.get('sub') or {}
        shots = shots_of(picks, cuts, at, durations, turn)
        turn += len(shots)
        end, said = at + size, at + lead + round(seconds * FPS)
        times = [(w, at + lead + round(t * FPS)) for w, t in spoken]
        parts = words.chunks(say) if spoken and not under.get('off') else []
        says = []
        for n, part in enumerate(parts):
            stop = times[parts[n + 1][0]][1] if n + 1 < len(parts) else said + 5
            says.append(words.Subtitle(' '.join(times[j][0] for j in part), times[part[0]][1] - 1, stop, under))
        note = intro = None
        if not i:
            intro = look.Intro(at, at + (min(75, max(36, lead + round(turns[0] * FPS))) if turns else OPENING), corner)
            note = lines_at([(plan['place'], look.body_font, 46, 30), (plan['title'], look.title_font, 118, 48)], spot, intro.end - 3, end)
        elif i == 1 and block.get('role') == 'brand':
            # 여는 소개가 이어지는 동안 제목을 그대로 둔다
            note = blocks[0]['note']
            if note:
                note.end = end
        elif i == last and block.get('facts'):
            # 언제 · 어디인지 말하는 동안 왼쪽 위에 적어 둔다
            note = lines_at([(v, look.title_font, 58, 36) for _, v in block['facts']], spot, at + 6, end + 99)
        point = block.get('point') if block.get('role') in ('brand', 'space') and pointer.usable(block.get('point'), shots) else None
        click = shots[point['shot']]['at'] + pointer.CLICK if point else None
        if block.get('label') and block.get('role') == 'space':
            # 첫 컷에서 누르면 이름도 그때 함께 나온다
            note = lines_at([(block['label'], look.title_font, 76, 48)], spot, click if point and not point['shot'] else at + 2, end)
        texts = [lines_at([(t['s'], look.title_font, 60, 28)], t, at + 2, end) for t in block.get('texts') or [] if t.get('s')]
        blocks.append(dict(texts=texts, quiet=bool(block.get('quiet')), heard=dict(seconds=round(seconds, 3), words=[round(t, 3) for _, t in spoken]),
                           intro=intro, start=at, end=end, shots=shots, says=says, voice_at=at + lead, note=note, point=point, click=click))
        at = end
    return blocks, at + (END if plan.get('outro') else 0)


def cues(blocks, total, mute=()):
    """효과음이 나는 때 [(프레임, 종류)]. 첫 낱말을 가리지 않게 글보다 조금 먼저 낸다. mute: 끈 것 (logo · title · label · click · end)"""
    out, seen, extra = [], None, []
    for b in blocks:
        extra += [(s['at'], s['sound']) for s in b['shots'] if s.get('sound')]
        if b['intro']:
            out += [(b['intro'].rise(i), f'letter{i}') for i in range(len(look.MARK))] + [(b['intro'].leave - 2, 'move')]
        if b['note'] and b['note'] is not seen:
            seen = b['note']
            if seen.start != b['click'] and not b['quiet']:
                out.append((seen.start, 'title') if b['intro'] else (seen.start - 5, 'label'))
        if b['click'] is not None and not b['quiet']:
            out.append((b['click'], 'click'))
    if total > blocks[-1]['end']:
        out.append((blocks[-1]['end'], 'end'))
    # 컷에 직접 붙인 소리(extra)는 끈 종류와 상관없이 난다
    group = lambda kind: 'logo' if kind == 'move' or kind.startswith('letter') else kind
    return [c for c in out if group(c[1]) not in mute] + extra


def picture(plan, blocks, total):
    faces, fresh = FaceBlur() if any(s['people'] for b in blocks for s in b['shots']) else None, plan.get('form') == 'two'
    frame, corner = None, None if fresh else blocks[0]['intro'].to
    for b, following in zip(blocks, [*blocks[1:], None]):
        for i, shot in enumerate(b['shots']):
            clean = frames_of(plan['clips'][shot['clip']], dict(shot, bright=fresh), faces)
            here = b['point'] and b['point']['shot'] == i
            for frame, k, spot in pointer.follow(clean, b['point']) if here else ((c, k, None) for k, c in enumerate(clean)):
                if fresh:
                    two.dress(frame, shot['at'] + k, b, following, plan)
                else:
                    pointer.draw(frame, k, spot, shot['frames'])
                    dress(frame, shot['at'] + k, b, corner)
                yield frame
    last = look.end_card()
    for k in range(total - blocks[-1]['end']):
        card, a = last, min(1, (k + 1) / MELT)
        yield card if a == 1 else (frame * (1 - a) + card * a).astype(np.uint8)


def dress(frame, f, b, corner):
    intro = b['intro'] if b['intro'] and f < b['intro'].end else None
    if intro:
        intro.draw(frame, f)
    else:
        corner.draw(frame)
    look.base(frame)
    for note in (b['note'], *b['texts']):
        if note:
            note.draw(frame, f)
    for s in b['says']:
        if s.start <= f < s.end:
            s.draw(frame, f)


def snaps(plan, folder):
    """브랜드 · 공간 멘트의 컷마다 포인터가 누를 순간의 화면 한 장. 여기서 고른 자리가 영상에서도 같은 자리다"""
    out, names, faces = [], [b['label'] for b in plan['blocks']], None
    for n, b in enumerate(prepare(plan)[1]):
        point = plan['blocks'][n].get('point') or {}
        if plan['blocks'][n]['role'] not in ('brand', 'space') or plan['blocks'][n].get('nopoint') or point.get('hand'):
            continue
        for i, shot in enumerate(b['shots']):
            if shot['frames'] <= pointer.CLICK + 8:
                continue
            frame = next(islice(frames_of(plan['clips'][shot['clip']], shot), pointer.CLICK, None)).copy()
            # 이 화면은 서버와 AI 로 나간다. 얼굴이 보인다는 표시가 없어도 늘 찾아 가린다
            faces = faces or FaceBlur()
            faces(frame)
            file = Path(folder) / f'snap{n:02}-{i}.jpg'
            cv2.imwrite(str(file), cv2.cvtColor(cv2.resize(frame, SNAP, interpolation=cv2.INTER_AREA), cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 82])
            out.append(dict(block=n, shot=i, label=names[n], say=plan['blocks'][n]['say'], file=str(file)))
    return out


def prepare(plan, durations=None):
    voices = [sound.load(v, plan.get('voice_ready', False)) if v else None for v in (plan.get('voice') or [None] * len(plan['blocks']))]
    return voices, *timeline(plan, voices, durations or [probe(c) for c in plan['clips']])


def loudness(src, dst):
    sp.run([FFMPEG, '-v', 'error', '-y', '-i', str(src), '-af', 'loudnorm=I=-14.5:TP=-1.5:LRA=9', '-ar', '48000', str(dst)], check=True, timeout=300)


def spoken_track(voices, out):
    """멘트만 0.4초 띄워 이어 붙인 소리와 저마다의 시작 초"""
    gap, parts, at, spots = np.zeros(round(.4 * sound.RATE), np.float32), [], 0, []
    for v in voices:
        spots.append(None if v is None else round(at / sound.RATE, 3))
        if v is not None:
            parts += [v, gap]
            at += len(v) + len(gap)
    if parts:
        sp.run([FFMPEG, '-v', 'error', '-y', '-f', 'f32le', '-ar', str(sound.RATE), '-ac', '1', '-i', '-', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', str(out)],
               input=np.concatenate(parts).tobytes(), check=True, timeout=120)
    return spots


def shorten(plan, voices, blocks, total, durations):
    """59초를 넘으면 셋째 아이템부터(요청한 사람이 꼽은 것은 남김), 둘만 남으면 '바뀐 것' · '왜' 를 먼저 뺀다. 말을 빠르게 하지는 않는다. 사람이 고친 지시서(keep)는 그대로 둔다. 뺀 장면의 번호도 돌려준다"""
    gone, keep = [], list(range(len(plan['blocks'])))
    while plan.get('form') == 'two' and not plan.get('keep') and total > LIMIT:
        kind = lambda b: (b.get('card') or {}).get('kind')
        free = [i for i, b in enumerate(plan['blocks']) if b['role'] == 'space' and not b.get('card')]
        spare = [i for i in free if not plan['blocks'][i].get('asked')] if len(free) > 2 else []
        free = spare or [i for k in ('why', 'turn') for i, b in enumerate(plan['blocks']) if kind(b) == k] or free
        if not free or len(plan['blocks']) <= 4:
            break
        i = free[-1]
        gone.append(keep.pop(i))
        plan = {**plan, 'blocks': plan['blocks'][:i] + plan['blocks'][i + 1:]}
        voices = voices[:i] + voices[i + 1:]
        blocks, total = timeline(plan, voices, durations)
    return plan, voices, blocks, total, sorted(gone)


MUSIC = {'arpent': Path(__file__).with_name('music-arpent.mp3')}


def pace(look, seconds):
    """완성본의 빠르기와 조용한 배경음악 (2026-12-31 대표 '나레이션과 흐름을 조금 더 빠르게 하고 배경음악 신나는거 조용하게' · 제작 규칙 makeRules.ts).
    높이는 그대로 두고 빠르게만. 음악은 말할 때 더 작아진다. (음악 파일, 화면과 소리 거르개, 길이) 를 준다"""
    speed, music = min(1.3, max(1, float(look.get('speed') or 1))), MUSIC.get(look.get('music'))
    end = seconds / speed
    said = f'[1:a]aresample=48000,aformat=channel_layouts=stereo' + (f',atempo={speed}' if speed > 1 else '')
    if music:
        said += (f',asplit=2[a][k];[2:a]aresample=48000,aformat=channel_layouts=stereo,volume=-13dB,afade=t=in:d=0.2,afade=t=out:st={end - .7:.3f}:d=0.7[m];'
                 '[m][k]sidechaincompress=threshold=0.06:ratio=2:attack=30:release=300[md];[a][md]amix=inputs=2:duration=first:normalize=0,alimiter=limit=0.84:level=false')
    return music, f'[0:v]setpts=PTS/{speed},fps={FPS},scale=out_color_matrix=bt709:out_range=tv[v];{said}[o]', end


def covered(frames, file):
    """맨 앞 세 프레임은 커버 그림(썸네일)"""
    card = cv2.cvtColor(cv2.resize(cv2.imread(str(file)), (W, H), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2RGB)
    for k, frame in enumerate(frames):
        yield card if k < COVER else frame


def make(plan, out, preview=None, voice=None):
    durations = [probe(c) for c in plan['clips']]
    voices, blocks, total = prepare(plan, durations)
    plan, voices, blocks, total, gone = shorten(plan, voices, blocks, total, durations)
    with tempfile.TemporaryDirectory() as tmp:
        raw, wav = Path(tmp) / 'raw.wav', Path(tmp) / 'mix.wav'
        said = [(b['voice_at'], v) for b, v in zip(blocks, voices) if v is not None]
        sound.mix(raw, total, said, sound.effects(total, (two.cues if plan.get('form') == 'two' else cues)(blocks, total, (plan.get('look') or {}).get('mute') or ())))
        if said:
            loudness(raw, wav)
        else:
            # 말이 없으면 효과음뿐이라 크기를 맞추지 않는다 (짧은 소리만 커진다)
            wav = raw
        music, mixed, end = pace(plan.get('look') or {}, total / FPS)
        cmd = [FFMPEG, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-', '-i', str(wav), *(['-stream_loop', '-1', '-i', str(music)] if music else []),
               '-filter_complex', mixed, '-map', '[v]', '-map', '[o]',
               '-c:v', 'libx264', '-preset', 'medium', '-crf', '17', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
               '-c:a', 'aac', '-b:a', '256k', '-t', f'{end:.3f}', '-movflags', '+faststart', str(out)]
        with sp.Popen(cmd, stdin=sp.PIPE) as proc:
            frames = picture(plan, blocks, total)
            for frame in covered(frames, plan['cover_frame']) if plan.get('cover_frame') else frames:
                proc.stdin.write(frame.tobytes())
            proc.stdin.close()
            if proc.wait():
                raise RuntimeError('영상 저장에 실패했습니다.')
    if preview:
        sp.run([FFMPEG, '-v', 'error', '-y', '-i', str(out), '-vf', 'scale=720:1280', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '25', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', str(preview)], check=True, timeout=900)
    return dict(gone=gone, heard=[b['heard'] for b in blocks], spots=spoken_track(voices, voice) if voice else None, seconds=round(end, 1), cuts=sum(len(b['shots']) for b in blocks), clips=len({s['clip'] for b in blocks for s in b['shots']}),
                voice=any(v is not None for v in voices), points=sum(b['point'] is not None for b in blocks), segments=[dict(clip=s['clip'] + 1, start=round(s['start'], 2), duration=round(s['frames'] / FPS, 2), caption=block.get('label', '') if j == 0 else '')
                                                                    for b, block in zip(blocks, plan['blocks']) for j, s in enumerate(b['shots'])])


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('plan')
    ap.add_argument('out')
    ap.add_argument('--preview')
    ap.add_argument('--voice')
    ap.add_argument('--snaps', action='store_true')
    a = ap.parse_args()
    todo = json.loads(Path(a.plan).read_text())
    print(json.dumps(snaps(todo, a.out) if a.snaps else make(todo, a.out, a.preview, a.voice), ensure_ascii=False))
