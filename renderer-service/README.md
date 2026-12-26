# MathMotion Studio — Standalone Manim Rendering Service

By default, MathMotion Studio executes Manim Community Edition locally in an isolated job directory with sanitized environment variables.

For deployments that offload rendering to a separate Docker / Cloud Run container (`MANIM_RENDERER_URL`):

## Files Included
- `Dockerfile` — Builds the unprivileged Manim CE rendering container listening on `$PORT` (default `8080`).
- `requirements.txt` — Python API dependencies (`fastapi`, `uvicorn[standard]`, `pydantic`, `numpy`).
- `.dockerignore` — Excludes caches, temporary media, and local secrets from Docker build contexts.
- `docker-compose.yml` — Local container runner (`docker compose up --build`).
- `app.py` — FastAPI `/health` and `/render` endpoints with security checks, runtime `cdc_math_lib` safety guards, and tagged `stdout`/`stderr` logs.
- `cdc_math_lib.py` — Copy of `../manim_helpers/cdc_math_lib.py` inside the Docker build context. Keep it in sync whenever `manim_helpers/cdc_math_lib.py` changes.

## Local Docker Usage
```bash
cd renderer-service
cp ../manim_helpers/cdc_math_lib.py ./cdc_math_lib.py
docker compose up --build
```
Then set `MANIM_RENDERER_URL="http://127.0.0.1:8080"` in the Node.js app environment.

## Cloud Run Deployment
1. Sync `cdc_math_lib.py` and submit the build from the `renderer-service` directory:
   ```bash
   cp manim_helpers/cdc_math_lib.py renderer-service/cdc_math_lib.py
   gcloud builds submit --tag gcr.io/YOUR_PROJECT_ID/mathmotion-renderer ./renderer-service
   ```
2. Deploy to Cloud Run (2 vCPU, 2 GiB RAM):
   ```bash
   gcloud run deploy mathmotion-renderer \
     --image gcr.io/YOUR_PROJECT_ID/mathmotion-renderer \
     --region asia-east1 \
     --cpu 2 \
     --memory 2Gi \
     --timeout 180 \
     --no-allow-unauthenticated
   ```
3. Set `MANIM_RENDERER_URL` in the Node.js application environment to the deployed Cloud Run URL.
