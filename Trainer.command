#!/bin/zsh
# Double-click to start the chess trainer with live Stockfish. Close this window to stop it.
cd "$(dirname "$0")" && exec ~/stockfish/venv/bin/python trainer.py
