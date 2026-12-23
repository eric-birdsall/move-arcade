"""Turn one long recording (e.g. from openai.fm) into one clip per sentence.

  split_recording.py sheet [<group>] [--tag f]
      Writes the text to paste: voice/recorded/<tag>/<group>/batches/batch-1.txt, -2.txt, ...
      (each under 1000 characters, the openai.fm limit). Without a group: every group, plus
      voice/recorded/<tag>/scripts.html, a page with a Copy button for each script.
      One sentence per paragraph, with "..." between.

  split_recording.py cut <group> <batch number> <audio file> [--tag f] [--force]
      Cuts the recording of that batch into voice/recorded/<tag>/<group>/<sentence>.wav.
      Then rebuild the sprite with make_voice.py --only <group>.

  split_recording.py piece <group> <batch number> <first> <count> <audio in> <wav out> [--tag f]
      Used by record_server.py, which records a batch a few sentences at a time. Checks that the audio
      holds those sentences, and writes them with an even pause after each. Exits 1 if it doesn't.

How it cuts: it finds the pauses, then picks the ones that best separate the batch's sentences,
judging by the length of the pause and by how long each sentence takes in the current voice.
If a cut looks doubtful (extra, missing or changed words, pauses too short) it saves nothing and
says where; --force saves anyway. It can't hear words, so listen to the clips before shipping.

Needs numpy, soundfile and ffmpeg (the Kokoro venv has the first two).
"""
import argparse, json, math, os, re, sys
import numpy as np
import soundfile as sf
from make_voice import ROOT, RECORDED, SR, cached_clip, decode, file_key

BREAK = "\n\n...\n\n"  # between sentences: the dots make the voice pause longer
LIMIT = 1000  # characters in the openai.fm script box
FRAME = 0.01  # s
PIECE_GAP = 0.8  # s of silence after each sentence recorded through record_server.py
MIN_GAP = 0.09  # s, the shortest quiet stretch that counts as a pause
DOUBT = 0.55  # log ratio: a clip over 1.7x longer or shorter than expected is suspicious


def batch_path(tag, group, n):
    return os.path.join(RECORDED, tag, group, "batches", f"batch-{n}.txt")


def load_lines(group):
    with open(os.path.join(ROOT, "voice", "lines.json")) as f:
        groups = json.load(f)
    if group not in groups:
        sys.exit(f"unknown group: {group}")
    return groups[group]


def to_record(lines):
    """The sentences to speak. "Jump!" and "Jump" share a recording: the livelier one is spoken."""
    pick = {}
    for text in lines.values():
        text = text if text[-1] in ".!?" else text + "."
        name = file_key(text)
        if name not in pick or text[-1] == "!":
            pick[name] = text
    return list(pick.values())


def write_sheet(tag, group):
    """Writes the group's batches and returns them as [text to paste]."""
    batches, size = [[]], 0
    for text in to_record(load_lines(group)):
        if batches[-1] and size + len(BREAK) + len(text) >= LIMIT:
            batches.append([])
        size = size + len(BREAK) + len(text) if batches[-1] else len(text)
        batches[-1].append(text)
    folder = os.path.dirname(batch_path(tag, group, 1))
    os.makedirs(folder, exist_ok=True)
    for old in os.listdir(folder):
        if re.fullmatch(r"batch-\d+\.txt", old):
            os.remove(os.path.join(folder, old))
    pastes = [BREAK.join(texts) for texts in batches]
    for n, paste in enumerate(pastes, 1):
        with open(batch_path(tag, group, n), "w") as f:
            f.write(paste + "\n")
    print(f"{group}: {len(pastes)} scripts, {sum(map(len, batches))} sentences")
    return pastes


def sheet(args):
    if args.group:
        write_sheet(args.tag, args.group)
        return
    with open(os.path.join(ROOT, "voice", "lines.json")) as f:
        groups = {g: write_sheet(args.tag, g) for g in json.load(f)}
    # Shortest games first, so whole games get finished early
    order = sorted(groups, key=lambda g: (len(groups[g]), sum(map(len, groups[g]))))
    items = [{"name": f"{g}-{n}", "group": g, "n": n, "of": len(groups[g]), "text": t}
             for g in order for n, t in enumerate(groups[g], 1)]
    with open(os.path.join(ROOT, "tools", "recording-scripts.template.html")) as f:
        page = f.read()
    data = json.dumps(items, ensure_ascii=False).replace("<", "\\u003c")
    out = os.path.join(RECORDED, args.tag, "scripts.html")
    with open(out, "w") as f:
        f.write(page.replace("/*ITEMS*/[]", data))
    print(f"{len(items)} scripts in all. Copy page: {os.path.relpath(out, ROOT)}")


def speech_runs(a):
    """[(start_s, end_s)] of the stretches of sound between pauses."""
    n = int(FRAME * SR)
    a = a[: len(a) // n * n]
    rms = np.sqrt((a.reshape(-1, n) ** 2).mean(axis=1))
    loud = rms > np.percentile(rms, 95) * 0.03
    runs = []
    for i in np.where(loud)[0]:
        t = i * FRAME
        if runs and t - runs[-1][1] < MIN_GAP:
            runs[-1][1] = t + FRAME
        else:
            runs.append([t, t + FRAME])
    # Clicks and breaths: very short sounds standing alone
    return [r for r in runs if r[1] - r[0] >= 0.04]


def align(runs, expected):
    """Group the runs into len(expected) consecutive sentences. Returns [(first, last)] runs."""
    m, n = len(runs), len(expected)
    scale = sum(e - s for s, e in runs) / sum(expected)
    gaps = [runs[i + 1][0] - runs[i][1] for i in range(m - 1)]
    typical = float(np.median(sorted(gaps, reverse=True)[: max(1, n - 1)])) if gaps else 1.0
    worth = [min(g / typical, 1.5) for g in gaps]
    inside = np.concatenate([[0], np.cumsum(worth)]) if worth else np.zeros(1)
    best = np.full((n + 1, m + 1), math.inf)
    back = np.zeros((n + 1, m + 1), int)
    best[0][0] = 0
    for i in range(1, n + 1):
        for j in range(i, m + 1):
            for k in range(i - 1, j):
                if best[i - 1][k] == math.inf:
                    continue
                length = runs[j - 1][1] - runs[k][0]
                off = math.log(length / (expected[i - 1] * scale))
                cost = best[i - 1][k] + 2 * off * off + (inside[j - 1] - inside[k])
                if cost < best[i][j]:
                    best[i][j], back[i][j] = cost, k
    cuts, j = [], m
    for i in range(n, 0, -1):
        k = back[i][j]
        cuts.append((k, j - 1))
        j = k
    return cuts[::-1]


def split(audio, expected):
    """Returns ([(start_s, end_s)], [doubt or '']) for the sentences, in order."""
    runs = speech_runs(audio)
    if len(runs) < len(expected):
        sys.exit(f"Heard only {len(runs)} separate phrases, expected {len(expected)}. Some are missing or run "
                 "together. Generate it again, asking for a longer pause between lines.")
    cuts = align(runs, expected)
    spans = [(runs[a][0], runs[b][1]) for a, b in cuts]
    ratios = [math.log((e - s) / x) for (s, e), x in zip(spans, expected)]
    pace = float(np.median(ratios))
    between = [q[0] - p[1] for p, q in zip(spans, spans[1:])]
    usual = float(np.median(between)) if between else 0
    doubts = []
    for i, ((a, b), r) in enumerate(zip(cuts, ratios)):
        inner = max([runs[k + 1][0] - runs[k][1] for k in range(a, b)], default=0)
        outer = min(between[max(0, i - 1):i + 1], default=math.inf)  # the pauses before and after it
        why = []
        if abs(r - pace) > DOUBT:
            why.append("much longer than expected" if r > pace else "much shorter than expected")
        if outer < usual * 0.45:
            why.append("the pause beside it is unusually short")
        if inner >= outer:
            why.append("a pause inside it is as long as the pause beside it")
        doubts.append(", ".join(why))
    return spans, doubts


def read_batch(args):
    """(texts, file names, expected seconds) of a batch's sentences."""
    lines = load_lines(args.group)
    by_name = {file_key(k): k for k in lines}
    path = batch_path(args.tag, args.group, args.batch)
    if not os.path.exists(path):
        sys.exit(f"{path} is missing: run the sheet command first")
    with open(path) as f:
        texts = [t.strip() for t in f if file_key(t)]  # skips blank lines and the dots
    names = [file_key(t) for t in texts]
    stray = [t for t, n in zip(texts, names) if n not in by_name]
    if stray:
        sys.exit("not sentences of this game: " + "; ".join(stray))
    sprite = os.path.join(ROOT, "voice", f"{args.group}-{args.tag}.json")
    current = {}
    if os.path.exists(sprite):
        with open(sprite) as f:
            current = json.load(f)
    # Trimmed clips keep 0.04 s of padding at each end. A sentence without a clip yet is guessed.
    expected = [max(0.15, current[by_name[n]][1] - 0.08) if by_name[n] in current else 0.3 + 0.045 * len(n)
                for n in names]
    return texts, names, expected


def edges(spans, i, total):
    """Where to cut sentence i: keeps soft starts and endings, but never past the middle of the pause."""
    s, e = spans[i]
    lo = max(s - 0.12, (spans[i - 1][1] + s) / 2 if i else 0)
    hi = min(e + 0.2, (e + spans[i + 1][0]) / 2 if i + 1 < len(spans) else total)
    return int(lo * SR), int(hi * SR)


def sound_shape(x):
    """How a sound changes over time (mel cepstrum, 100 frames a second), to compare two voices."""
    mel = lambda f: 2595 * np.log10(1 + f / 700)
    freqs, e = mel(np.fft.rfftfreq(1024, 1 / SR)), np.linspace(mel(80), mel(8000), 42)
    bank = np.array([np.clip(np.minimum((freqs - a) / (b - a), (c - freqs) / (c - b)), 0, None)
                     for a, b, c in zip(e, e[1:], e[2:])])
    dct = np.cos(np.pi / 40 * (np.arange(40) + 0.5)[None] * np.arange(1, 14)[:, None])
    frames = np.array([np.abs(np.fft.rfft(x[i:i + 600] * np.hanning(600), 1024)) ** 2
                       for i in range(0, len(x) - 600, 240)])
    c = np.log(frames @ bank.T + 1e-5) @ dct.T
    c = (c - c.mean(0)) / (c.std(0) + 1e-6)
    return np.hstack([c, np.gradient(c, axis=0) * 2])


def difference(x, y):
    """Dynamic time warping distance between two sound shapes."""
    far = np.sqrt(((x[:, None] - y[None]) ** 2).mean(2))
    d = np.full((len(x) + 1, len(y) + 1), math.inf)
    d[0, 0] = 0
    for i in range(len(x)):
        near = np.minimum(d[i, :-1], d[i, 1:])
        for j in range(len(y)):
            d[i + 1, j + 1] = far[i, j] + min(near[j], d[i + 1, j])
    return d[-1, -1] / (len(x) + len(y))


def shifted(audio, spans, texts, clips):
    """Sentences whose sound fits better elsewhere, or that seem to be missing, going by the Kokoro
    clips of the same sentences. Catches a dropped sentence hidden by a pause inside another one,
    where the number of pauses still comes out right."""
    if len(texts) < 2 or any(c is None for c in clips):
        return []
    runs = speech_runs(audio)
    n, m = len(texts), len(runs)
    owner = [next((k for k, s in enumerate(spans) if e <= s[1] + 0.03), n - 1) for _, e in runs]
    shapes, lengths = [sound_shape(c) for c in clips], [len(c) / SR - 0.08 for c in clips]
    best, back = np.full((n + 1, m + 1), math.inf), {}
    best[0, 0] = 0
    for k in range(n):
        for j in range(m + 1):
            options = [(best[k, j] + 0.62 * min(lengths[k], 1.5), j)]  # the price of a missing sentence
            for i in range(max(0, j - 7), j):
                sound = sum(e - s for s, e in runs[i:j])  # without pauses, which may be dramatic
                if best[k, i] == math.inf or abs(owner[i] - k) > 3 or not 0.3 < sound / lengths[k] < 3:
                    continue
                part = audio[int(max(0, runs[i][0] - 0.03) * SR):int((runs[j - 1][1] + 0.05) * SR)]
                off = difference(sound_shape(part), shapes[k]) + 0.35 * abs(math.log(sound / lengths[k]))
                options.append((best[k, i] + off * sound, i))
            best[k + 1, j], back[k + 1, j] = min(options)
    if best[n, m] == math.inf:
        return list(texts)
    wrong, j = [], m
    for k in range(n, 0, -1):
        i = back[k, j]
        if list(range(i, j)) != [q for q in range(m) if owner[q] == k - 1]:
            wrong.append(texts[k - 1])
        j = i
    return wrong[::-1]


def piece(args):
    texts, _, expected = read_batch(args)
    lines = {file_key(k): t for k, t in load_lines(args.group).items()}
    part = slice(args.first, args.first + args.count)
    texts, expected = texts[part], expected[part]
    audio = decode(args.audio)
    spans, doubts = split(audio, expected)
    pace = sum(e - s for s, e in spans) / sum(expected)
    if not 0.45 < pace < 2.2:
        sys.exit(f"{pace:.1f} times the expected length")
    if any(doubts):
        sys.exit("; ".join(f"{t} {d}" for t, d in zip(texts, doubts) if d))
    clips = [next((c for c in map(cached_clip, (t, lines[file_key(t)])) if c is not None), None) for t in texts]
    wrong = shifted(audio, spans, texts, clips)
    if wrong:
        sys.exit("sounds missing or shifted: " + "; ".join(wrong))
    out = []
    for i in range(len(spans)):
        lo, hi = edges(spans, i, len(audio) / SR)
        out += [audio[lo:hi], np.zeros(int(PIECE_GAP * SR), np.float32)]
    sf.write(args.out, np.concatenate(out), SR, subtype="PCM_16")


def joined_spans(audio, count):
    """The sentences of a recording put together by record_server.py, which has a stretch of exact
    silence after each one; None for any other recording. Never guesses, unlike split()."""
    quiet = np.concatenate([[0], (audio == 0).astype(np.int8), [0]])
    starts, ends = (np.where(np.diff(quiet) == d)[0] for d in (1, -1))
    long = (ends - starts) >= int(PIECE_GAP * SR) - 1
    starts, ends = starts[long] / SR, ends[long] / SR
    if len(starts) != count or ends[-1] < len(audio) / SR - 0.001:
        return None
    return list(zip([0.0, *ends[:-1]], starts))


def locate(audio, expected):
    spans = joined_spans(audio, len(expected))
    if spans is None:
        return split(audio, expected)
    ratios = [math.log(max(0.01, e - s) / x) for (s, e), x in zip(spans, expected)]
    pace = float(np.median(ratios))
    return spans, ["" if abs(q - pace) <= DOUBT else "much longer than expected" if q > pace else
                   "much shorter than expected" for q in ratios]


def cut(args):
    texts, names, expected = read_batch(args)
    audio = decode(args.audio)
    spans, doubts = locate(audio, expected)
    for text, (s, e), doubt in zip(texts, spans, doubts):
        print(f"{s:7.2f} - {e:6.2f}  {text}" + (f"   <-- CHECK: {doubt}" if doubt else ""))
    if any(doubts) and not args.force:
        sys.exit("\nNothing saved: check the marked lines. Generate it again, or use --force if they sound right.")
    folder = os.path.join(RECORDED, args.tag, args.group)
    for i, name in enumerate(names):
        lo, hi = edges(spans, i, len(audio) / SR)
        sf.write(os.path.join(folder, name + ".wav"), audio[lo:hi], SR)
    print(f"\nSaved {len(names)} clips in {os.path.relpath(folder, ROOT)}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(required=True)
    p = sub.add_parser("sheet")
    p.set_defaults(run=sheet)
    p.add_argument("group", nargs="?")
    p.add_argument("--tag", default="f", choices=["f", "m"])
    p = sub.add_parser("cut")
    p.set_defaults(run=cut)
    p.add_argument("group")
    p.add_argument("batch", type=int)
    p.add_argument("audio")
    p.add_argument("--tag", default="f", choices=["f", "m"])
    p.add_argument("--force", action="store_true")
    p = sub.add_parser("piece")
    p.set_defaults(run=piece)
    p.add_argument("group")
    p.add_argument("batch", type=int)
    p.add_argument("first", type=int)
    p.add_argument("count", type=int)
    p.add_argument("audio")
    p.add_argument("out")
    p.add_argument("--tag", default="f", choices=["f", "m"])
    args = ap.parse_args()
    args.run(args)


if __name__ == "__main__":
    main()
