"""Speak every sentence in voice/lines.json with Kokoro and pack one MP3 sprite per group.

For each group (common, and one per game) writes voice/<group>-<tag>.mp3 (clips back to back,
0.35 s of silence between) and voice/<group>-<tag>.json ({clipKey: [start_s, dur_s]}).
Clips are cached in tools/.voice-cache/, so re-running after adding lines only speaks the new ones.

Recorded clips win over Kokoro: put audio files made elsewhere (openai.fm, a microphone) in
voice/recorded/<tag>/<group>/, each named after its sentence without the end punctuation, e.g.
voice/recorded/f/scratch-magic/almost there.wav. Capitals and extra punctuation don't matter.
A file whose name matches no sentence in the group is an error. See voice/recorded/README.md.

Needs kokoro-onnx, soundfile, numpy, Homebrew espeak-ng and lame, plus the Kokoro model files
(kokoro-v1.0.int8.onnx saved as kokoro.onnx, voices-v1.0.bin saved as voices.bin) in --models.
Usage: python make_voice.py --models <dir> <kokoro_voice> <tag>
  e.g. make_voice.py --models ~/kokoro af_heart f   and   make_voice.py --models ~/kokoro am_puck m
Add --only <group> (repeatable) to rebuild just some groups. Kokoro is only loaded if a sentence
has neither a recording nor a cached clip.
Normally run through tools/make_voice.sh, which does both voices.
"""
import argparse, hashlib, json, os, re, subprocess, sys, tempfile
import numpy as np
import soundfile as sf

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
RECORDED = os.path.join(ROOT, "voice", "recorded")
AUDIO = (".wav", ".mp3", ".m4a", ".aac", ".flac", ".ogg", ".opus")
CACHE = os.path.join(HERE, ".voice-cache")
SR = 24000
GAP = 0.35
SPEED = 0.9  # a little slow, for young kids


def trim(a, thresh=0.01, pad=0.04):
    idx = np.where(np.abs(a) > thresh)[0]
    if len(idx) == 0:
        return a
    s = max(0, idx[0] - int(pad * SR))
    e = min(len(a), idx[-1] + int(pad * SR))
    return a[s:e]


def file_key(name):
    """A sentence key or file name without punctuation or case, so either can find the other."""
    name = name.lower().replace("\u2019", "'").replace("-", " ").replace("_", " ")
    return " ".join(re.sub(r"[^a-z0-9' ]+", " ", name).split())


def find_recordings(tag, group, lines):
    """{clipKey: path} for the audio files in voice/recorded/<tag>/<group>/."""
    folder = os.path.join(RECORDED, tag, group)
    if not os.path.isdir(folder):
        return {}
    keys = {}
    for key in lines:
        keys.setdefault(file_key(key), []).append(key)
    found, problems = {}, []
    for name in sorted(os.listdir(folder)):
        stem, ext = os.path.splitext(name)
        if ext.lower() not in AUDIO:
            continue
        match = keys.get(file_key(stem))
        if not match:
            problems.append(f"{name}: no such sentence in {group}")
            continue
        for key in match:  # "Jump!" and "Jump?" share a file name, so they share the recording
            if key in found:
                problems.append(f"{name}: a second recording of '{key}'")
            found[key] = os.path.join(folder, name)
    if problems:
        sys.exit("voice/recorded problems:\n  " + "\n  ".join(problems))
    return found


def cached_clip(text, voice="af_heart"):
    """The Kokoro clip of a sentence, if it has been spoken before; else None."""
    p = os.path.join(CACHE, voice, hashlib.sha1(f"{SPEED}|{text}".encode()).hexdigest()[:16] + ".npy")
    return np.load(p) if os.path.exists(p) else None


def level(a):
    return a / max(1e-6, np.abs(a).max()) * 0.89  # even loudness across clips


def decode(path):
    """Any audio file as mono float32 at SR."""
    raw = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"],
                         check=True, stdout=subprocess.PIPE).stdout
    return np.frombuffer(raw, dtype=np.float32)


def read_recording(path):
    a = decode(path)
    if len(a) == 0 or np.abs(a).max() < 0.01:
        sys.exit(f"{path} is silent")
    return level(trim(level(a)))  # level first, so quiet recordings aren't trimmed too hard


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", required=True)
    ap.add_argument("--only", action="append", metavar="GROUP")
    ap.add_argument("voice")
    ap.add_argument("tag")
    args = ap.parse_args()
    with open(os.path.join(ROOT, "voice", "lines.json")) as f:
        groups = json.load(f)
    if args.only:
        unknown = set(args.only) - set(groups)
        if unknown:
            sys.exit(f"unknown group: {', '.join(sorted(unknown))}")
        groups = {g: groups[g] for g in args.only}
    os.makedirs(os.path.join(CACHE, args.voice), exist_ok=True)
    spoken = 0
    k = None

    def kokoro():
        nonlocal k
        if k is None:
            from kokoro_onnx import Kokoro, EspeakConfig
            k = Kokoro(os.path.join(args.models, "kokoro.onnx"), os.path.join(args.models, "voices.bin"),
                       espeak_config=EspeakConfig(
                           lib_path="/opt/homebrew/opt/espeak-ng/lib/libespeak-ng.dylib",
                           data_path="/opt/homebrew/opt/espeak-ng/share/espeak-ng-data"))
        return k

    def clip(text):
        nonlocal spoken
        h = hashlib.sha1(f"{SPEED}|{text}".encode()).hexdigest()[:16]
        p = os.path.join(CACHE, args.voice, h + ".npy")
        if os.path.exists(p):
            return np.load(p)
        a, _ = kokoro().create(text, voice=args.voice, speed=SPEED, lang="en-us")
        a = level(trim(np.asarray(a, dtype=np.float32)))
        np.save(p, a)
        spoken += 1
        return a

    for group, lines in groups.items():
        recorded = find_recordings(args.tag, group, lines)
        chunks, index, pos = [], {}, 0.0
        for key, text in lines.items():
            a = read_recording(recorded[key]) if key in recorded else clip(text)
            index[key] = [round(pos + GAP, 3), round(len(a) / SR, 3)]
            chunks += [np.zeros(int(GAP * SR), np.float32), a]
            pos += GAP + len(a) / SR
        chunks.append(np.zeros(int(GAP * SR), np.float32))
        out = os.path.join(ROOT, "voice", f"{group}-{args.tag}")
        with tempfile.TemporaryDirectory() as td:
            wav = os.path.join(td, "voice.wav")
            sf.write(wav, np.concatenate(chunks), SR)
            subprocess.run(["lame", "--quiet", "-m", "m", "-b", "40", wav, out + ".mp3"], check=True)
        with open(out + ".json", "w") as f:
            json.dump(index, f, separators=(",", ":"))
        print(f"{args.tag} {group}: {len(lines)} clips ({len(recorded)} recorded), {pos:.0f} s", flush=True)
    print(f"{args.tag} done ({spoken} newly spoken)")


if __name__ == "__main__":
    main()
