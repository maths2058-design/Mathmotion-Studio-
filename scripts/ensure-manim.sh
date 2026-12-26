#!/usr/bin/env bash
set -euo pipefail

# Determine writable staging root (root uses /opt if writable, non-root Cloud Run uses /tmp/mathmotion-opt)
if [ -w "/opt" ]; then
  WRITABLE_BASE="/opt"
else
  WRITABLE_BASE="/tmp/mathmotion-opt"
  mkdir -p "$WRITABLE_BASE"
fi

# Resolve Manim and TTS env locations independently so read-only /opt/manim-env still works for non-root users
if [ -x "/opt/manim-env/bin/manim" ]; then
  MANIM_ENV="/opt/manim-env"
elif [ -x "/tmp/mathmotion-opt/manim-env/bin/manim" ]; then
  MANIM_ENV="/tmp/mathmotion-opt/manim-env"
else
  MANIM_ENV="$WRITABLE_BASE/manim-env"
fi

if [ -x "/opt/tts-env/bin/python" ]; then
  TTS_ENV="/opt/tts-env"
elif [ -x "/tmp/mathmotion-opt/tts-env/bin/python" ]; then
  TTS_ENV="/tmp/mathmotion-opt/tts-env"
else
  TTS_ENV="$WRITABLE_BASE/tts-env"
fi

# Ensure HOME points to a writable folder even in minimal non-root containers
if [ -z "${HOME:-}" ] || [ ! -w "${HOME:-/nonexistent}" ]; then
  export HOME="$WRITABLE_BASE/.home"
  mkdir -p "$HOME"
fi

ensure_tts_env() {
  if [ -x "$MANIM_ENV/bin/python" ]; then
    echo "[STAGE] Installing AI voiceover packages (3/3)..."
    if [ ! -x "$TTS_ENV/bin/python" ]; then
      "$MANIM_ENV/bin/python" -m venv "$TTS_ENV"
    fi
    if ! "$TTS_ENV/bin/python" -c "import edge_tts, gtts" >/dev/null 2>&1; then
      "$TTS_ENV/bin/pip" install --no-cache-dir --quiet edge-tts gTTS || true
    fi
  fi
}

if [ -x "$MANIM_ENV/bin/manim" ]; then
  echo "Manim Community Edition is already installed at $MANIM_ENV/bin/manim"
  "$MANIM_ENV/bin/manim" --version
  ensure_tts_env
  exit 0
fi

# Step 1: Locate or download standalone micromamba ELF binary via Node.js (zero python3/curl/bzip2/tar dependency)
MAMBA_BIN="$(command -v micromamba || true)"
if [ -z "$MAMBA_BIN" ]; then
  if [ -x "$WRITABLE_BASE/bin/micromamba" ]; then
    MAMBA_BIN="$WRITABLE_BASE/bin/micromamba"
  else
    echo "[STAGE] Downloading Manim package manager (1/3)..."
    mkdir -p "$WRITABLE_BASE/bin"
    ARCH="$(uname -m 2>/dev/null || echo x86_64)"
    case "$ARCH" in
      aarch64|arm64)
        MAMBA_ASSET="micromamba-linux-aarch64"
        ;;
      *)
        MAMBA_ASSET="micromamba-linux-64"
        ;;
    esac
    NODE_CMD="${NODE_BIN:-$(command -v node || true)}"
    if [ -z "$NODE_CMD" ] || [ ! -x "$NODE_CMD" ]; then
      echo "Node.js binary not found to bootstrap micromamba" >&2
      exit 1
    fi
    "$NODE_CMD" - "$WRITABLE_BASE/bin/micromamba" "https://github.com/mamba-org/micromamba-releases/releases/latest/download/$MAMBA_ASSET" <<'JSEOF'
const fs = require('node:fs');

async function main() {
  const outPath = process.argv[2];
  const url = process.argv[3];
  const resp = await fetch(url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'MathMotion-Studio/1.0' },
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} downloading micromamba from ${url}`);
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  if (
    buf.length < 1000000 ||
    buf[0] !== 0x7f ||
    buf[1] !== 0x45 ||
    buf[2] !== 0x4c ||
    buf[3] !== 0x46
  ) {
    throw new Error('Downloaded micromamba payload is not a valid Linux ELF binary');
  }
  fs.writeFileSync(outPath, buf, { mode: 0o755 });
  fs.chmodSync(outPath, 0o755);
}

main().catch((err) => {
  console.error(err && err.message ? err.message : String(err));
  process.exit(1);
});
JSEOF
    MAMBA_BIN="$WRITABLE_BASE/bin/micromamba"
  fi
fi

# Step 2: Install Python 3.11 + Manim + FFmpeg directly (do NOT block startup with apt-get texlive)
echo "[STAGE] Installing Manim & FFmpeg engine (2/3)..."
MAMBA_ROOT="$WRITABLE_BASE/.mamba-root"
mkdir -p "$MAMBA_ROOT"
"$MAMBA_BIN" create -y -q -r "$MAMBA_ROOT" -p "$MANIM_ENV" -c conda-forge python=3.11 manim
rm -rf "$MAMBA_ROOT/pkgs" "$HOME/.cache" || true

# Step 3: Set up TTS voiceover env
ensure_tts_env
"$MANIM_ENV/bin/manim" --version
