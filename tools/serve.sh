#!/bin/sh
# Serve Move Arcade locally. Camera access needs http://localhost (not file://).
exec python3 "$(dirname "$0")/serve.py" "${PORT:-8123}"
