"""Speak every sentence in voice/lines.json with Kokoro and pack one MP3 sprite per group.

For each group (common, and one per game) writes voice/<group>-<tag>.mp3 (clips back to back,
0.35 s of silence between) and voice/<group>-<tag>.json ({clipKey: [start_s, dur_s]}).
Clips are cached in tools/.voice-cache/, so re-running after adding lines only speaks the new ones.

Needs kokoro-onnx, soundfile, numpy, Homebrew espeak-ng and lame, plus the Kokoro model files
(kokoro-v1.0.int8.onnx saved as kokoro.onnx, voices-v1.0.bin saved as voices.bin) in --models.
Usage: python make_voice.py --models <dir> <kokoro_voice> <tag>
  e.g. make_voice.py --models ~/kokoro af_heart f   and   make_voice.py --models ~/kokoro am_puck m
Normally run through tools/make_voice.sh, which does both voices.
"""
import argparse, hashlib, json, os, subprocess, tempfile
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro, EspeakConfig

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", required=True)
    ap.add_argument("voice")
    ap.add_argument("tag")
    args = ap.parse_args()
    k = Kokoro(os.path.join(args.models, "kokoro.onnx"), os.path.join(args.models, "voices.bin"),
               espeak_config=EspeakConfig(
                   lib_path="/opt/homebrew/opt/espeak-ng/lib/libespeak-ng.dylib",
                   data_path="/opt/homebrew/opt/espeak-ng/share/espeak-ng-data"))
    with open(os.path.join(ROOT, "voice", "lines.json")) as f:
        groups = json.load(f)
    os.makedirs(os.path.join(CACHE, args.voice), exist_ok=True)
    spoken = 0

    def clip(text):
        nonlocal spoken
        h = hashlib.sha1(f"{SPEED}|{text}".encode()).hexdigest()[:16]
        p = os.path.join(CACHE, args.voice, h + ".npy")
        if os.path.exists(p):
            return np.load(p)
        a, _ = k.create(text, voice=args.voice, speed=SPEED, lang="en-us")
        a = trim(np.asarray(a, dtype=np.float32))
        a = a / max(1e-6, np.abs(a).max()) * 0.89  # even loudness across clips
        np.save(p, a)
        spoken += 1
        return a

    for group, lines in groups.items():
        chunks, index, pos = [], {}, 0.0
        for key, text in lines.items():
            a = clip(text)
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
        print(f"{args.tag} {group}: {len(lines)} clips, {pos:.0f} s", flush=True)
    print(f"{args.tag} done ({spoken} newly spoken)")


if __name__ == "__main__":
    main()
