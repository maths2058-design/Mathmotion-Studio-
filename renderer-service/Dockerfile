# MathMotion Studio standalone Manim renderer.
# Build context is the PROJECT ROOT (see docker-compose.yml: context: ..), so the shared
# manim_helpers/cdc_math_lib.py is the single source of truth (no duplicate copy to keep in sync).
# NOTE: written without being able to run a Docker build - test with `docker compose up --build`.
FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PORT=8080

RUN apt-get update && apt-get install -y --no-install-recommends \
      ffmpeg build-essential pkg-config libcairo2-dev libpango1.0-dev \
      texlive-latex-base texlive-latex-recommended texlive-fonts-recommended \
      preview-latex-style dvisvgm fonts-dejavu-core fonts-noto-core \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY renderer-service/requirements.txt /app/requirements.txt
RUN pip install -r /app/requirements.txt && pip install manim

COPY manim_helpers/cdc_math_lib.py /app/cdc_math_lib.py
COPY manim_helpers/tex /app/tex
COPY renderer-service/app.py /app/app.py

RUN useradd --create-home --uid 10001 renderer
USER renderer

EXPOSE 8080
CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT:-8080}"]
