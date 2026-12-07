#!/bin/sh
# Rebuild the voice sprites in voice/: collect every sentence, then speak them with both voices.
# Set KOKORO to a folder holding a venv with kokoro-onnx + soundfile (venv/) and the model files
# kokoro.onnx and voices.bin (see the repo CLAUDE.md, "Natural voices").
#   KOKORO=~/kokoro tools/make_voice.sh
set -e
cd "$(dirname "$0")/.."
: "${KOKORO:?set KOKORO to the folder with venv/, kokoro.onnx and voices.bin}"
node tools/voice-lines.mjs
"$KOKORO/venv/bin/python" tools/make_voice.py --models "$KOKORO" af_heart f &
"$KOKORO/venv/bin/python" tools/make_voice.py --models "$KOKORO" am_puck m &
wait
node tools/voice-lines.mjs --check
