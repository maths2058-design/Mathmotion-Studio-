#!/usr/bin/env bash
# MathMotion Studio smoke test: renders a tiny scene at 360p and checks that an MP4 is produced.
# Run it after every change:   npm run smoke
set -euo pipefail
cd "$(dirname "$0")/.."

MANIM_BIN="${MANIM_BIN:-}"
if [ -z "$MANIM_BIN" ]; then
  for candidate in /opt/manim-env/bin/manim /tmp/mathmotion-opt/manim-env/bin/manim "$(command -v manim || true)"; do
    if [ -n "$candidate" ] && [ -x "$candidate" ]; then MANIM_BIN="$candidate"; break; fi
  done
fi
if [ -z "$MANIM_BIN" ]; then
  echo "SMOKE TEST SKIPPED: Manim not found (set MANIM_BIN=/path/to/manim)"; exit 1
fi

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
cp manim_helpers/cdc_math_lib.py "$WORK/"
[ -d manim_helpers/tex ] && cp -r manim_helpers/tex "$WORK/tex"
cp tests/smoke_scene.py "$WORK/scene.py"
cd "$WORK"

START=$(date +%s)
"$MANIM_BIN" render --progress_bar none -v WARNING --format=mp4 --fps 15 -r 640,360 \
  --media_dir "$WORK/media" scene.py SmokeScene
END=$(date +%s)

MP4="$(find "$WORK/media" -name '*.mp4' -not -path '*partial_movie_files*' | head -1)"
if [ -n "$MP4" ] && [ "$(stat -c%s "$MP4")" -gt 1024 ]; then
  echo "SMOKE TEST PASSED in $((END-START))s"
else
  echo "SMOKE TEST FAILED: no valid MP4 produced"; exit 1
fi
