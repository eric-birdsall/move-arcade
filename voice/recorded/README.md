# Recorded voice clips

Audio files here replace the Kokoro clip for the same sentence. Everything without a recording keeps its Kokoro clip.

Path: `voice/recorded/<tag>/<group>/<sentence>.wav`

- `<tag>`: `f` or `m`, the Voice setting the clip belongs to.
- `<group>` and `<sentence>`: a game (or `common`) and one of its sentences in `voice/lines.json`.
- Leave the end punctuation off the file name. Capitals don't matter. WAV, MP3, M4A and others work.
- One sentence per file. Silence at the ends is trimmed and loudness is evened out when packing.

Then rebuild that group's sprite:

    ~/.cache/kokoro/venv/bin/python tools/make_voice.py --models ~/.cache/kokoro --only scratch-magic af_heart f

`tools/make_voice.sh` also picks the recordings up.

## Many sentences from one openai.fm download

1. Write the text to paste (21 sentences for Scratch Magic; long games get several batches):

       ~/.cache/kokoro/venv/bin/python tools/split_recording.py sheet scratch-magic

   Leave out the game to write every script, plus `f/scripts.html`, a page with Copy buttons and ticks.

2. Paste `<tag>/<group>/batches/batch-1.txt` into Script, generate, listen, download.
3. Cut it into one file per sentence, then rebuild the sprite as above:

       ~/.cache/kokoro/venv/bin/python tools/split_recording.py cut scratch-magic 1 ~/Downloads/the-file.wav

If a sentence seems missing, repeated or run together, it saves nothing and says where. It judges by
pauses and lengths, not words, so still listen for changed words.

## openai.fm settings

Use the same voice and Vibe text for every clip, or they will sound like different people.
Listen to each clip against its sentence before using it.
