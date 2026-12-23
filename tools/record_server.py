"""Records the voice scripts with OpenAI's speech API, from the page voice/recorded/f/scripts.html.

    python3 tools/record_server.py 8131     then open http://localhost:8131/voice/recorded/f/scripts.html

Serves the project like tools/serve.py, plus:
  GET  /api/status   {"key": bool, "uncut": [names]}: is an API key saved, and which recordings in voice/
                     were never cut into clips (they had something missing)?
  POST /api/record   {"name": "tiny-knight-1", "voice": "coral", "vibe": "...", "redo": false}
                     Speaks voice/recorded/f/<group>/batches/batch-<n>.txt, saves voice/<name>.wav and
                     cuts it into clips (tools/split_recording.py). A redo keeps the old WAV in voice/replaced/.

The key is read from the OPENAI_API_KEY environment variable or the macOS Keychain. Save it with
    python3 tools/save_openai_key.py
It is only ever sent to OpenAI: never to the page, a file or the log.

The voice skips sentences in long, repetitive scripts, so a script is recorded a few sentences at a
time. Each piece is checked, and one with something missing or doubtful is recorded again, in the end
one sentence at a time.

OpenAI shuts gpt-4o-mini-tts down on 2027-01-06; after that this needs another model.
"""
import json, os, re, subprocess, sys, tempfile, threading, time, urllib.error, urllib.request, wave
from concurrent.futures import ThreadPoolExecutor
import http.server
from serve import NoCacheHandler

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
VOICE = os.path.join(ROOT, "voice")
API = os.environ.get("RECORD_API_BASE", "https://api.openai.com/v1")  # changed only by tests
MODEL = "gpt-4o-mini-tts"
VOICES = {"alloy", "ash", "ballad", "cedar", "coral", "echo", "fable", "marin", "nova", "onyx", "sage", "shimmer", "verse"}
BREAK = "\n\n...\n\n"  # between sentences, as in the scripts
PIECE = 8  # sentences per request
TRIES = 2  # for a piece, before going sentence by sentence
AT_ONCE = 4  # requests
SR = 24000  # the API's pcm format: 24 kHz, 16-bit, mono
KOKORO = os.environ.get("KOKORO", os.path.expanduser("~/.cache/kokoro"))  # its venv has numpy for the cutting
busy = threading.Lock()


class Problem(Exception):
    pass


def file_key(text):
    """The clip's file name for a sentence: the same as file_key in make_voice.py, which needs numpy."""
    text = text.lower().replace("\u2019", "'").replace("-", " ").replace("_", " ")
    return " ".join(re.sub(r"[^a-z0-9' ]+", " ", text).split())


def api_key():
    key = os.environ.get("OPENAI_API_KEY", "").strip()
    if key:
        return key
    r = subprocess.run(["security", "find-generic-password", "-s", "move-arcade-openai", "-w"],
                       capture_output=True, text=True)
    return r.stdout.strip() if r.returncode == 0 else ""


def speak(text, voice, vibe, patience=4):
    key = api_key()
    if not key:
        raise Problem("No API key saved yet.")
    body = {"model": MODEL, "voice": voice, "input": text, "instructions": vibe, "response_format": "pcm"}
    req = urllib.request.Request(API + "/audio/speech", json.dumps(body).encode(),
                                 {"Authorization": "Bearer " + key, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=240) as r:
            pcm = r.read()
    except urllib.error.HTTPError as e:
        if e.code == 401:  # OpenAI's own message repeats part of the key
            raise Problem("OpenAI didn't accept the API key. Save it again.")
        try:
            err = json.loads(e.read())["error"]
        except Exception:
            err = {}
        if err.get("code") == "insufficient_quota":
            raise Problem("The OpenAI account has no credit. Add some under Billing on platform.openai.com.")
        if (e.code == 429 or e.code >= 500) and patience:  # too many requests at once, or a hiccup
            time.sleep(3 * (5 - patience))
            return speak(text, voice, vibe, patience - 1)
        raise Problem(f"OpenAI error {e.code}: {err.get('message') or 'no details'}")
    except OSError as e:
        raise Problem(f"Couldn't reach OpenAI: {e}")
    return pcm[: len(pcm) // 2 * 2]


def write_wav(path, pcm):
    with wave.open(path, "wb") as w:
        w.setparams((1, 2, SR, 0, "NONE", ""))
        w.writeframes(pcm)


def splitter(*args):
    return subprocess.run([os.path.join(KOKORO, "venv", "bin", "python"), os.path.join(ROOT, "tools", "split_recording.py"),
                           *map(str, args)], capture_output=True, text=True, cwd=ROOT)


def record_piece(group, n, texts, first, count, voice, vibe, folder):
    """The checked audio of texts[first:first + count], with an even pause after each sentence."""
    text = BREAK.join(texts[first:first + count])
    raw, tidy = (os.path.join(folder, f"{kind}-{first}-{count}.wav") for kind in ("raw", "tidy"))
    why = ""
    for _ in range(TRIES if count > 1 else TRIES + 2):
        write_wav(raw, speak(text, voice, vibe))
        r = splitter("piece", group, n, first, count, raw, tidy)
        if r.returncode == 0:
            with wave.open(tidy, "rb") as w:
                return w.readframes(w.getnframes())
        why = r.stderr.strip()[-300:]
        print(f"{group}-{n} sentences {first + 1}-{first + count}: again ({why})", flush=True)
    if count == 1:
        raise Problem(f"Couldn't get a good recording of: {text} ({why})")
    return b"".join(record_piece(group, n, texts, i, 1, voice, vibe, folder) for i in range(first, first + count))


def record(req):
    name, voice, vibe = req.get("name"), req.get("voice"), req.get("vibe")
    m = re.fullmatch(r"([a-z0-9-]+)-(\d+)", name if isinstance(name, str) else "")
    if not m:
        raise Problem("Unknown script.")
    group, n = m.groups()
    script = os.path.join(VOICE, "recorded", "f", group, "batches", f"batch-{n}.txt")
    if not os.path.exists(script):
        raise Problem("Unknown script.")
    if voice not in VOICES:
        raise Problem("Pick a voice first.")
    if not isinstance(vibe, str) or not vibe.strip() or len(vibe) > 2000:
        raise Problem("The Vibe text is empty or too long.")
    out = os.path.join(VOICE, name + ".wav")
    if os.path.exists(out) and not req.get("redo"):
        raise Problem("Already recorded.")
    with open(script) as f:
        texts = [t.strip() for t in f if re.search(r"[a-zA-Z]", t)]
    with tempfile.TemporaryDirectory() as folder, ThreadPoolExecutor(AT_ONCE) as pool:
        jobs = [pool.submit(record_piece, group, n, texts, i, min(PIECE, len(texts) - i), voice, vibe, folder)
                for i in range(0, len(texts), PIECE)]
        try:
            pcm = b"".join(j.result() for j in jobs)
        except Problem:
            pool.shutdown(cancel_futures=True)
            raise
    tmp = out + ".part"
    write_wav(tmp, pcm)
    if os.path.exists(out):
        os.makedirs(os.path.join(VOICE, "replaced"), exist_ok=True)
        os.rename(out, os.path.join(VOICE, "replaced", f"{name}-{time.strftime('%Y%m%d-%H%M%S')}.wav"))
    os.rename(tmp, out)
    cut = splitter("cut", group, n, out, "--force")  # every piece has passed its own check
    marked = [l.split("  ", 1)[-1].strip().split("   <--")[0] for l in cut.stdout.splitlines() if "<-- CHECK" in l]
    failed = "" if cut.returncode == 0 else cut.stderr.strip()[-300:] or "The cutting failed."
    return {"seconds": round(len(pcm) / 2 / SR, 1), "check": failed, "listen": marked}


def uncut():
    names = []
    for file in os.listdir(VOICE):
        m = re.fullmatch(r"([a-z0-9-]+)-(\d+)\.wav", file)
        script = m and os.path.join(VOICE, "recorded", "f", m[1], "batches", f"batch-{m[2]}.txt")
        if not script or not os.path.exists(script):
            continue
        with open(script) as f:
            clips = [file_key(t) + ".wav" for t in f if re.search(r"[a-zA-Z]", t)]
        if not any(os.path.exists(os.path.join(VOICE, "recorded", "f", m[1], c)) for c in clips):
            names.append(file[:-4])
    return sorted(names)


class Handler(NoCacheHandler):
    def local(self):
        """Only this computer's own page may use the API: other sites could otherwise spend the user's credit."""
        host = self.headers.get("Host", "")
        port = self.server.server_address[1]
        origin = self.headers.get("Origin")
        return host in (f"localhost:{port}", f"127.0.0.1:{port}") and origin in (None, f"http://{host}")

    def reply(self, code, data):
        body = json.dumps(data).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path != "/api/status":
            return super().do_GET()
        if not self.local():
            return self.reply(403, {"error": "Not allowed."})
        self.reply(200, {"key": bool(api_key()), "uncut": uncut()})

    def do_POST(self):
        if self.path != "/api/record":
            return self.reply(404, {"error": "Not found."})
        if not self.local() or self.headers.get("Content-Type") != "application/json":
            return self.reply(403, {"error": "Not allowed."})
        if not busy.acquire(blocking=False):
            return self.reply(409, {"error": "Still recording another script."})
        try:
            size = int(self.headers.get("Content-Length") or 0)
            if size > 20000:
                raise Problem("Request too large.")
            req = json.loads(self.rfile.read(size))
            if not isinstance(req, dict):
                raise Problem("Bad request.")
            self.reply(200, record(req))
        except Problem as e:
            self.reply(400, {"error": str(e)})
        except ValueError:
            self.reply(400, {"error": "Bad request."})
        finally:
            busy.release()


if __name__ == "__main__":
    os.chdir(ROOT)
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8131
    print(f"Open http://localhost:{port}/voice/recorded/f/scripts.html", flush=True)
    http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler).serve_forever()
