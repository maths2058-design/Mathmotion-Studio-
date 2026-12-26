export interface SlideEventRecord {
  index: number;
  startSec: number;
  endSec: number;
  segmentIndex?: number;
  title?: string;
  notes?: string;
  narration?: string;
  loop?: boolean;
  autoNext?: boolean;
  playbackRate?: number;
}

export interface SlideStepMeta {
  index: number;
  slideNumber: number;
  title: string;
  startSec: number;
  endSec: number;
  durationSec: number;
  segmentIndex?: number;
  loop?: boolean;
  autoNext?: boolean;
  playbackRate?: number;
  notes?: string;
  narration?: string;
  clipFile?: string;
  clipUrl?: string;
  hasAudio?: boolean;
  thumbnailFile?: string;
  thumbnailUrl?: string;
}

export interface SlideDeckManifest {
  id: string;
  title: string;
  sceneClassName: string;
  orientation: '16:9' | '9:16';
  resolution: '360p' | '480p' | '720p' | '1080p' | '1440p' | '4k';
  fps: number;
  colorPalette?: string;
  totalDurationSec: number;
  slideCount: number;
  slides: SlideStepMeta[];
  fullVideoUrl?: string;
  pythonCode?: string;
  libraryItemId?: string;
  hasVoiceover?: boolean;
  voiceoverVoice?: string;
  voiceoverLanguage?: 'English' | 'Nepali';
  voiceoverSpeed?: number;
  voiceoverScript?: string;
  voiceEngineUsed?: string;
  silentVoiceLimit?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface DetectedSlideHint {
  index: number;
  slideNumber: number;
  title: string;
  line: number;
  loop: boolean;
  autoNext: boolean;
  notes: string;
}

export interface SlideDeckDetectionResult {
  isSlideDeck: boolean;
  hasSlidesImport: boolean;
  hasSlideClass: boolean;
  slideClassNames: string[];
  nextSlideCallCount: number;
  slideCount: number;
  slides: DetectedSlideHint[];
}

export const SLIDE_BASE_CLASSES = new Set([
  'Slide',
  'ThreeDSlide',
  'MovingCameraSlide',
  'ZoomedSlide',
  'VectorSlide',
  'LinearTransformationSlide',
  'VoiceoverSlide',
  'LessonSlide',
]);

/**
 * Rewrites `manim_slides` imports to our built-in `cdc_math_lib` compatibility shims
 * while strictly preserving 1:1 line numbers so tracebacks & AST line ranges align.
 */
export function rewriteManimSlidesImports(code: string): string {
  return (code || '')
    .replace(
      /^([ \t]*from[ \t]+)manim_slides(?:\.[A-Za-z0-9_]+)*([ \t]+import\b)/gm,
      '$1cdc_math_lib$2'
    )
    .replace(
      /^([ \t]*import[ \t]+)manim_slides(?:\.[A-Za-z0-9_]+)*([ \t]+as[ \t]+[A-Za-z_][A-Za-z0-9_]*)/gm,
      '$1cdc_math_lib$2'
    )
    .replace(
      /^([ \t]*import[ \t]+)manim_slides\b(?![ \t]+as\b)/gm,
      '$1cdc_math_lib as manim_slides'
    );
}

function unquotePythonString(raw: string): string {
  const s = raw.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s
      .slice(1, -1)
      .replace(/\\n/g, ' ')
      .replace(/\\t/g, ' ')
      .replace(/\\"/g, '"')
      .replace(/\\'/g, "'")
      .trim();
  }
  return s;
}

function extractKwargString(argText: string, names: string[]): string {
  for (const name of names) {
    const re = new RegExp(`\\b${name}\\s*=\\s*("([^"\\\\]*(?:\\\\.[^"\\\\]*)*)"|'([^'\\\\]*(?:\\\\.[^'\\\\]*)*)')`);
    const m = argText.match(re);
    if (m) {
      return unquotePythonString(m[1]).slice(0, 400);
    }
  }
  return '';
}

function extractKwargBool(argText: string, name: string): boolean {
  const re = new RegExp(`\\b${name}\\s*=\\s*(True|False)\\b`);
  const m = argText.match(re);
  return Boolean(m && m[1] === 'True');
}

function stripCommentsAndStringsForClassScan(src: string): string {
  return src
    .replace(/#[^\n]*/g, '')
    .replace(/"""[\s\S]*?"""|'''[\s\S]*?'''/g, '');
}

/**
 * Inspects Python source to detect Manim Slides decks (`Slide`, `ThreeDSlide`, `manim_slides`,
 * and `self.next_slide(...)` boundaries) so Python Code Mode & Load `.py` recognize them automatically.
 */
export function detectManimSlideDeck(code: string): SlideDeckDetectionResult {
  const src = String(code || '');
  const stripped = stripCommentsAndStringsForClassScan(src);
  const hasSlidesImport = /^\s*(?:from\s+manim_slides\b|import\s+manim_slides\b)/m.test(stripped);

  const slideClassNames: string[] = [];
  const classRe = /^\s*class\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)\s*:/gm;
  let cm: RegExpExecArray | null;
  while ((cm = classRe.exec(stripped)) !== null) {
    const clsName = cm[1];
    const bases = cm[2]
      .split(',')
      .map((b) => b.trim().split('.').pop() || '')
      .filter(Boolean);
    if (bases.some((b) => SLIDE_BASE_CLASSES.has(b) || /Slide$/.test(b))) {
      slideClassNames.push(clsName);
    }
  }

  const lines = src.split(/\r?\n/);
  const calls: Array<{ line: number; args: string }> = [];
  const nextSlideRe = /\bself\s*\.\s*next_slide\s*\(/;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*#/.test(line)) continue;
    const match = nextSlideRe.exec(line);
    if (!match) continue;
    // Collect balanced paren args across up to 6 lines
    let buf = line.slice(match.index + match[0].length);
    let depth = 1;
    let cursor = i;
    while (depth > 0 && cursor < Math.min(lines.length, i + 8)) {
      let consumed = '';
      for (let c = 0; c < buf.length; c++) {
        const ch = buf[c];
        if (ch === '(') depth++;
        else if (ch === ')') {
          depth--;
          if (depth === 0) {
            consumed = buf.slice(0, c);
            break;
          }
        }
      }
      if (depth === 0) {
        calls.push({ line: i + 1, args: consumed });
        break;
      }
      cursor++;
      if (cursor < lines.length) {
        buf += ' ' + lines[cursor];
      } else {
        calls.push({ line: i + 1, args: buf });
        break;
      }
    }
  }

  const hasSlideClass = slideClassNames.length > 0;
  const isSlideDeck = hasSlidesImport || hasSlideClass || calls.length > 0;

  if (!isSlideDeck) {
    return {
      isSlideDeck: false,
      hasSlidesImport: false,
      hasSlideClass: false,
      slideClassNames: [],
      nextSlideCallCount: 0,
      slideCount: 0,
      slides: [],
    };
  }

  const slides: DetectedSlideHint[] = [];
  if (calls.length === 0) {
    slides.push({
      index: 0,
      slideNumber: 1,
      title: 'Slide 1',
      line: 1,
      loop: false,
      autoNext: false,
      notes: '',
    });
  } else {
    calls.forEach((call, idx) => {
      const explicitTitle = extractKwargString(call.args, ['title', 'name']);
      const notes = extractKwargString(call.args, ['notes', 'note']);
      const loop = extractKwargBool(call.args, 'loop');
      const autoNext = extractKwargBool(call.args, 'auto_next');
      slides.push({
        index: idx,
        slideNumber: idx + 1,
        title: explicitTitle || `Slide ${idx + 1}`,
        line: call.line,
        loop,
        autoNext,
        notes,
      });
    });
  }

  return {
    isSlideDeck: true,
    hasSlidesImport,
    hasSlideClass,
    slideClassNames,
    nextSlideCallCount: calls.length,
    slideCount: Math.max(1, calls.length),
    slides,
  };
}

export interface SlideTimelineSegment {
  index: number;
  startSec: number;
  endSec: number;
  durationSec?: number;
}

/**
 * Remaps raw Manim slide event timestamps onto the final post-voice-mux timeline (A4 / fix S3).
 * For every event linked to a voiceover segmentIndex:
 *   finalT = postSeg.start + (rawT - rawSeg.start) * (postDur / rawDur)
 * Silent slides (without a matching segment) keep their raw duration (scale 1.0) immediately
 * following the previous remapped slide.
 */
export function remapSlideEventsToPostMuxTimeline(params: {
  slideEvents: SlideEventRecord[];
  rawTimeline?: SlideTimelineSegment[];
  postMuxTimeline?: SlideTimelineSegment[];
  totalFinalDurationSec?: number;
  narrationsBySegment?: Record<number, string>;
  onLog?: (line: string) => void;
}): SlideEventRecord[] {
  const { slideEvents, rawTimeline, postMuxTimeline, totalFinalDurationSec, narrationsBySegment, onLog } = params;
  if (!Array.isArray(slideEvents) || slideEvents.length === 0) return [];
  const rawByIdx = new Map<number, SlideTimelineSegment>();
  const postByIdx = new Map<number, SlideTimelineSegment>();
  for (const s of rawTimeline || []) {
    if (s && Number.isFinite(s.index)) rawByIdx.set(s.index, s);
  }
  for (const s of postMuxTimeline || []) {
    if (s && Number.isFinite(s.index)) postByIdx.set(s.index, s);
  }

  let cursorFinalSec = 0;
  const remapped: SlideEventRecord[] = [];
  for (let i = 0; i < slideEvents.length; i++) {
    const ev = slideEvents[i];
    const segIdx =
      typeof ev.segmentIndex === 'number' && Number.isFinite(ev.segmentIndex)
        ? ev.segmentIndex
        : undefined;
    const rawSeg = segIdx !== undefined ? rawByIdx.get(segIdx) : undefined;
    const postSeg = segIdx !== undefined ? postByIdx.get(segIdx) : undefined;

    let finalStart = cursorFinalSec;
    let finalEnd: number;

    if (postSeg && rawSeg) {
      const rawStart = Number(rawSeg.startSec ?? 0);
      const rawEnd = Number(rawSeg.endSec ?? rawStart);
      const rawDur = Math.max(0.05, Number(rawSeg.durationSec ?? rawEnd - rawStart));
      const postStart = Number(postSeg.startSec ?? cursorFinalSec);
      const postEnd = Number(postSeg.endSec ?? postStart);
      const postDur = Math.max(0.05, Number(postSeg.durationSec ?? postEnd - postStart));
      const scale = postDur / rawDur;

      // Align slide cleanly to its post-mux narration segment boundaries
      finalStart = postStart;
      finalEnd = postEnd;
      if (Math.abs(ev.endSec - rawEnd) > 0.35 && ev.endSec > rawStart) {
        const mappedStart = postStart + Math.max(0, ev.startSec - rawStart) * scale;
        const mappedEnd = postStart + Math.max(0.05, ev.endSec - rawStart) * scale;
        finalStart = Math.max(postStart, mappedStart);
        finalEnd = Math.min(postEnd, Math.max(finalStart + 0.05, mappedEnd));
      }
      // Keep strictly contiguous with previous slide when rounding differs by a frame
      if (remapped.length > 0 && finalStart < remapped[remapped.length - 1].endSec) {
        finalStart = remapped[remapped.length - 1].endSec;
      }
      finalEnd = Math.max(finalStart + 0.05, finalEnd);
    } else if (postSeg && !rawSeg) {
      finalStart = Number(postSeg.startSec ?? cursorFinalSec);
      finalEnd = Math.max(finalStart + 0.05, Number(postSeg.endSec ?? finalStart + (ev.endSec - ev.startSec)));
    } else if (segIdx !== undefined && postByIdx.size > 0 && postMuxTimeline && postMuxTimeline[i]) {
      // Positional fallback if raw segment index differed slightly
      const ps = postMuxTimeline[i];
      finalStart = Number(ps.startSec ?? cursorFinalSec);
      finalEnd = Math.max(finalStart + 0.05, Number(ps.endSec ?? finalStart + (ev.endSec - ev.startSec)));
    } else {
      // Silent slide keeps raw duration (scale 1.0)
      const rawLen = Math.max(0.05, ev.endSec - ev.startSec);
      finalStart = cursorFinalSec;
      finalEnd = finalStart + rawLen;
    }

    if (totalFinalDurationSec && totalFinalDurationSec > 0.1) {
      finalStart = Math.min(totalFinalDurationSec, finalStart);
      finalEnd = Math.min(totalFinalDurationSec, Math.max(finalStart, finalEnd));
    }
    cursorFinalSec = finalEnd;

    const narrationText =
      ev.narration || (segIdx !== undefined ? narrationsBySegment?.[segIdx] : undefined) || '';
    const notesText = (ev.notes || '').trim() || narrationText.trim();

    onLog?.(
      `[Slides] boundary ${i} raw=[${ev.startSec.toFixed(3)}..${ev.endSec.toFixed(3)}] → final=[${finalStart.toFixed(3)}..${finalEnd.toFixed(3)}]${segIdx !== undefined ? ` (seg=${segIdx})` : ' (silent)'}`
    );

    remapped.push({
      ...ev,
      index: i,
      startSec: Number(finalStart.toFixed(3)),
      endSec: Number(finalEnd.toFixed(3)),
      ...(narrationText ? { narration: narrationText } : {}),
      ...(notesText ? { notes: notesText } : {}),
    });
  }

  // Ensure the final slide spans to totalFinalDurationSec when within a small rounding gap
  if (remapped.length > 0 && totalFinalDurationSec && totalFinalDurationSec > 0.1) {
    const last = remapped[remapped.length - 1];
    if (totalFinalDurationSec - last.endSec > 0.01 && totalFinalDurationSec - last.endSec < 1.5) {
      last.endSec = Number(totalFinalDurationSec.toFixed(3));
    }
  }
  return remapped;
}

export function sanitizeDeckId(raw: string): string {
  const cleaned = String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned || cleaned.length > 80) return '';
  return cleaned;
}

export function sanitizeSlideFilename(raw: string): string {
  const base = String(raw || '').trim();
  if (!base || base.includes('/') || base.includes('\\') || base.includes('..')) return '';
  if (!/^[a-zA-Z0-9._-]+\.(mp4|jpg|jpeg|png)$/i.test(base)) return '';
  return base;
}

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeJsonForInlineScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Generates a self-contained HTML5 click-to-advance Slide Deck presenter
 * (PowerPoint-style) with keyboard shortcuts, speaker notes, loop support, and fullscreen mode.
 */
export function buildStandaloneSlideDeckHtml(
  manifest: SlideDeckManifest,
  embeddedClipDataUrls?: Map<string, string>,
  embeddedThumbDataUrls?: Map<string, string>
): string {
  const deckTitle = escapeHtml(manifest.title || manifest.sceneClassName || 'MathMotion Slide Deck');
  const safeData = {
    title: manifest.title || manifest.sceneClassName || 'MathMotion Slide Deck',
    sceneClassName: manifest.sceneClassName,
    orientation: manifest.orientation,
    resolution: manifest.resolution,
    fps: manifest.fps,
    slides: manifest.slides.map((s) => ({
      index: s.index,
      slideNumber: s.slideNumber,
      title: s.title,
      durationSec: s.durationSec,
      loop: Boolean(s.loop),
      autoNext: Boolean(s.autoNext),
      notes: s.notes || '',
      src:
        (s.clipFile && embeddedClipDataUrls?.get(s.clipFile)) ||
        s.clipUrl ||
        (s.clipFile ? `./${s.clipFile}` : ''),
      thumb:
        (s.thumbnailFile && embeddedThumbDataUrls?.get(s.thumbnailFile)) ||
        s.thumbnailUrl ||
        (s.thumbnailFile ? `./${s.thumbnailFile}` : ''),
    })),
  };

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${deckTitle} — Manim Slides</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: ui-sans-serif, system-ui, -apple-system, sans-serif; background: #0f172a; color: #f8fafc; height: 100vh; display: flex; flex-direction: column; overflow: hidden; }
  header { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 10px 18px; border-bottom: 1px solid #1e293b; background: #0b1220; flex-shrink: 0; }
  header h1 { margin: 0; font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .meta { font-size: 12px; color: #94a3b8; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .workspace { flex: 1; display: grid; grid-template-columns: 1fr 310px; min-height: 0; }
  .workspace.stage-only { grid-template-columns: 1fr; }
  .stage-wrap { position: relative; background: #020617; display: flex; align-items: center; justify-content: center; overflow: hidden; cursor: pointer; }
  video { width: 100%; height: 100%; object-fit: contain; background: #020617; }
  aside { border-left: 1px solid #1e293b; background: #0f172a; display: flex; flex-direction: column; min-height: 0; padding: 16px; gap: 14px; overflow-y: auto; }
  .workspace.stage-only aside { display: none; }
  .slide-title { font-size: 16px; font-weight: 600; margin: 0; line-height: 1.35; }
  .notes { font-size: 13px; color: #cbd5e1; line-height: 1.6; white-space: pre-wrap; margin: 0; }
  .thumbs { display: flex; flex-direction: column; gap: 8px; }
  .thumb-btn { display: flex; align-items: center; gap: 10px; width: 100%; text-align: left; background: #1e293b; border: 1px solid #334155; color: #e2e8f0; border-radius: 8px; padding: 6px; cursor: pointer; font-size: 12px; }
  .thumb-btn.active { border-color: #3b82f6; background: #172554; color: #fff; }
  .thumb-btn img { width: 58px; height: 34px; object-fit: cover; border-radius: 4px; background: #020617; flex-shrink: 0; }
  footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 18px; border-top: 1px solid #1e293b; background: #0b1220; flex-shrink: 0; }
  .controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  button.ctrl { background: #1e293b; color: #f8fafc; border: 1px solid #334155; border-radius: 8px; padding: 7px 14px; font-size: 12px; font-weight: 600; cursor: pointer; }
  button.ctrl:hover:not(:disabled) { background: #334155; }
  button.ctrl.primary { background: #2563eb; border-color: #2563eb; }
  button.ctrl.primary:hover:not(:disabled) { background: #1d4ed8; }
  button.ctrl:disabled { opacity: 0.45; cursor: not-allowed; }
  @media (max-width: 860px) { .workspace { grid-template-columns: 1fr; grid-template-rows: 1fr 220px; } aside { border-left: 0; border-top: 1px solid #1e293b; } }
</style>
</head>
<body>
<header>
  <h1>${deckTitle}</h1>
  <div class="meta" id="headerMeta">Slide 1 of ${manifest.slides.length} · ${escapeHtml(manifest.resolution.toUpperCase())} · ${manifest.fps}fps</div>
</header>
<div class="workspace" id="workspace">
  <main class="stage-wrap" id="stage" title="Click to advance to the next slide">
    <video id="player" playsinline preload="auto"></video>
  </main>
  <aside>
    <div>
      <div class="meta" id="slideCounter">Slide 1</div>
      <h2 class="slide-title" id="slideTitle"></h2>
    </div>
    <p class="notes" id="slideNotes"></p>
    <div style="border-top:1px solid #1e293b;padding-top:12px;">
      <div class="meta" style="margin-bottom:8px;">All Slides</div>
      <div class="thumbs" id="thumbs"></div>
    </div>
  </aside>
</div>
<footer>
  <div class="controls">
    <button class="ctrl" id="prevBtn" type="button">Previous</button>
    <button class="ctrl" id="replayBtn" type="button">Replay</button>
    <button class="ctrl primary" id="nextBtn" type="button">Next Slide</button>
  </div>
  <div class="controls">
    <button class="ctrl" id="loopBtn" type="button">Loop: Off</button>
    <button class="ctrl" id="notesBtn" type="button">Hide Notes</button>
    <button class="ctrl" id="fullBtn" type="button">Fullscreen</button>
  </div>
</footer>
<script>
const DECK = ${safeJsonForInlineScript(safeData)};
const player = document.getElementById('player');
const workspace = document.getElementById('workspace');
const headerMeta = document.getElementById('headerMeta');
const slideCounter = document.getElementById('slideCounter');
const slideTitle = document.getElementById('slideTitle');
const slideNotes = document.getElementById('slideNotes');
const thumbsEl = document.getElementById('thumbs');
const prevBtn = document.getElementById('prevBtn');
const nextBtn = document.getElementById('nextBtn');
const replayBtn = document.getElementById('replayBtn');
const loopBtn = document.getElementById('loopBtn');
const notesBtn = document.getElementById('notesBtn');
const fullBtn = document.getElementById('fullBtn');
let idx = 0;
let manualLoop = false;
let notesOpen = true;

function renderThumbs() {
  thumbsEl.innerHTML = '';
  DECK.slides.forEach((s, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'thumb-btn' + (i === idx ? ' active' : '');
    if (s.thumb) {
      const img = document.createElement('img');
      img.src = s.thumb;
      img.alt = s.title;
      b.appendChild(img);
    }
    const lbl = document.createElement('span');
    lbl.textContent = s.slideNumber + '. ' + s.title;
    b.appendChild(lbl);
    b.onclick = () => goTo(i);
    thumbsEl.appendChild(b);
  });
}

function goTo(nextIdx) {
  if (!DECK.slides.length) return;
  idx = Math.max(0, Math.min(DECK.slides.length - 1, nextIdx));
  const slide = DECK.slides[idx];
  player.src = slide.src;
  player.muted = false;
  player.loop = false;
  player.currentTime = 0;
  player.play().catch(() => {});
  headerMeta.textContent = 'Slide ' + slide.slideNumber + ' of ' + DECK.slides.length + ' · ' + DECK.resolution.toUpperCase() + ' · ' + DECK.fps + 'fps';
  slideCounter.textContent = 'Slide ' + slide.slideNumber + ' of ' + DECK.slides.length;
  slideTitle.textContent = slide.title;
  slideNotes.textContent = slide.notes || 'Click the stage or press Space / Right Arrow for the next step.';
  prevBtn.disabled = idx === 0;
  nextBtn.disabled = idx === DECK.slides.length - 1;
  loopBtn.textContent = 'Loop: ' + ((manualLoop || slide.loop) ? 'On (muted repeat)' : 'Off');
  renderThumbs();
}

player.addEventListener('ended', () => {
  const slide = DECK.slides[idx];
  if (slide && (manualLoop || slide.loop)) {
    // S6: Play once with audio, then loop video muted until teacher advances
    player.muted = true;
    player.currentTime = 0;
    player.play().catch(() => {});
    return;
  }
  if (slide && slide.autoNext && idx < DECK.slides.length - 1) {
    goTo(idx + 1);
  }
});

document.getElementById('stage').addEventListener('click', () => {
  if (idx < DECK.slides.length - 1) goTo(idx + 1);
});
prevBtn.onclick = () => goTo(idx - 1);
nextBtn.onclick = () => goTo(idx + 1);
replayBtn.onclick = () => { player.muted = false; player.currentTime = 0; player.play().catch(() => {}); };
loopBtn.onclick = () => { manualLoop = !manualLoop; loopBtn.textContent = 'Loop: ' + ((manualLoop || DECK.slides[idx]?.loop) ? 'On (muted repeat)' : 'Off'); };
notesBtn.onclick = () => { notesOpen = !notesOpen; workspace.classList.toggle('stage-only', !notesOpen); notesBtn.textContent = notesOpen ? 'Hide Notes' : 'Show Notes'; };
fullBtn.onclick = () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.(); else document.exitFullscreen?.(); };

document.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'Enter' || e.key === 'PageDown') { e.preventDefault(); if (idx < DECK.slides.length - 1) goTo(idx + 1); }
  else if (e.key === 'ArrowLeft' || e.key === 'Backspace' || e.key === 'PageUp') { e.preventDefault(); if (idx > 0) goTo(idx - 1); }
  else if (e.key.toLowerCase() === 'r') { player.muted = false; player.currentTime = 0; player.play().catch(() => {}); }
  else if (e.key.toLowerCase() === 'l') { loopBtn.click(); }
  else if (e.key.toLowerCase() === 'n') { notesBtn.click(); }
  else if (e.key.toLowerCase() === 'f') { fullBtn.click(); }
});

goTo(0);
</script>
</body>
</html>`;
}

export interface ManimSlideTemplate {
  id: string;
  title: string;
  level: string;
  topic: string;
  slideCount: number;
  summary: string;
  sceneClassName: string;
  code: string;
}

export const MANIM_SLIDE_TEMPLATES: ManimSlideTemplate[] = [
  {
    id: 'narrated_lesson_slides',
    title: 'Lesson slides with voice',
    level: 'Narrated (One Click = Scene + Voice)',
    topic: 'Voiceover Contract & Morphing',
    slideCount: 3,
    summary: 'Exact authoring pattern: one self.voiceover(...) block per slide, followed by self.next_slide(...) after the with-block closes.',
    sceneClassName: 'NarratedMathSlides',
    code: `from manim import *
from cdc_math_lib import LessonSlide

# Authoring rule:
#   - Exactly ONE \`with self.voiceover(text="...") as tr:\` block per slide.
#   - ALWAYS call \`self.next_slide(title="...")\` AFTER the with-block closes.
#   - If notes= is omitted, the server fills notes with that slide's narration.

class NarratedMathSlides(LessonSlide):
    def construct(self):
        self.setup_lesson()

        # Slide 1: Introduce the triangle
        with self.voiceover(text="नमस्ते! आज हामी right triangle मा Pythagorean theorem किन काम गर्छ भनेर एक click मा एक step बुझ्नेछौं।") as tr:
            title = Text("Pythagorean Theorem", font_size=44, color=BLUE)
            subtitle = Text("One click = scene + voice", font_size=24, color=GREY_B).next_to(title, DOWN, buff=0.35)
            self.play(Write(title), FadeIn(subtitle, shift=UP * 0.2), run_time=min(2.2, max(1.0, tr.duration * 0.6)))
        self.next_slide(title="Title & Goal")

        # Slide 2: Build the right triangle
        with self.voiceover(text="यहाँ a र b legs हुन् जुन ninety degrees मा भेट्छन्, र c hypotenuse हो।") as tr:
            self.play(FadeOut(subtitle), title.animate.scale(0.68).to_edge(UP, buff=0.35))
            A, B, C = np.array([-2.2, -1.2, 0]), np.array([1.2, -1.2, 0]), np.array([-2.2, 1.1, 0])
            tri = Polygon(A, B, C, color=WHITE, stroke_width=4, fill_color=BLUE_E, fill_opacity=0.25)
            ra = RightAngle(Line(A, B), Line(A, C), length=0.32, color=YELLOW)
            lbl_a = MathTex("a", color=GREEN).next_to(Line(A, C), LEFT, buff=0.22)
            lbl_b = MathTex("b", color=TEAL).next_to(Line(A, B), DOWN, buff=0.22)
            lbl_c = MathTex("c", color=YELLOW).next_to(Line(B, C), UR, buff=0.14)
            self.play(Create(tri), Create(ra), Write(lbl_a), Write(lbl_b), Write(lbl_c))
        self.next_slide(title="Right Triangle Sides")

        # Slide 3: Formula reveal (plays narration once, then loops visual muted)
        with self.voiceover(text="त्यसैले final result हुन्छ: a squared plus b squared equals c squared.") as tr:
            eq = MathTex(r"a^2 + b^2 = c^2", font_size=52, color=YELLOW).to_edge(RIGHT, buff=1.0)
            box = SurroundingRectangle(eq, color=YELLOW, buff=0.25, corner_radius=0.12)
            self.play(Write(eq), Create(box))
        self.next_slide(title="Final Theorem", loop=True)
`,
  },
  {
    id: 'pythagorean_slides',
    title: 'Pythagorean Theorem Proof',
    level: 'Basic Geometry',
    topic: 'Triangles & Area Morphing',
    slideCount: 4,
    summary: 'Click through triangle construction, squares on sides a/b/c, visual morphing, and the formula reveal.',
    sceneClassName: 'PythagoreanSlides',
    code: `from manim import *
from manim_slides import Slide

class PythagoreanSlides(Slide):
    def construct(self):
        # Slide 1: Title
        title = Text("Pythagorean Theorem", font_size=48, color=BLUE)
        subtitle = Text("Click or press Space to step through the proof", font_size=24, color=GREY_B)
        subtitle.next_to(title, DOWN, buff=0.4)
        self.play(Write(title), FadeIn(subtitle, shift=UP * 0.2))
        self.next_slide(title="Title & Hook", notes="Introduce the question: how are the three sides of a right triangle connected?")

        # Slide 2: Right Triangle
        self.play(FadeOut(subtitle), title.animate.scale(0.65).to_edge(UP, buff=0.35))
        A, B, C = np.array([-2.2, -1.2, 0]), np.array([0.8, -1.2, 0]), np.array([-2.2, 1.0, 0])
        tri = Polygon(A, B, C, color=WHITE, stroke_width=4, fill_color=BLUE_E, fill_opacity=0.25)
        right_ang = RightAngle(Line(A, B), Line(A, C), length=0.32, color=YELLOW)
        lbl_a = MathTex("a", color=GREEN).next_to(Line(A, C), LEFT, buff=0.22)
        lbl_b = MathTex("b", color=TEAL).next_to(Line(A, B), DOWN, buff=0.22)
        lbl_c = MathTex("c", color=YELLOW).next_to(Line(B, C), UR, buff=0.14)
        self.play(Create(tri), Create(right_ang))
        self.play(Write(lbl_a), Write(lbl_b), Write(lbl_c))
        self.next_slide(title="Label the Right Triangle", notes="Point out legs a and b meeting at 90 degrees, and the hypotenuse c opposite the right angle.")

        # Slide 3: Build Squares on Sides
        sq_a = Square(side_length=2.2, color=GREEN, fill_color=GREEN, fill_opacity=0.28)
        sq_a.next_to(Line(A, C), LEFT, buff=0)
        sq_b = Square(side_length=3.0, color=TEAL, fill_color=TEAL, fill_opacity=0.28)
        sq_b.next_to(Line(A, B), DOWN, buff=0)
        eq_area = MathTex(r"a^2 + b^2", font_size=40).to_edge(RIGHT, buff=1.1).shift(UP * 0.6)
        self.play(Create(sq_a), Create(sq_b), Write(eq_area))
        self.next_slide(title="Squares on Both Legs", notes="Ask students to compare the sum of the two leg squares with the square on the hypotenuse.")

        # Slide 4: Morph to Final Equation
        result = MathTex(r"a^2 + b^2 = c^2", font_size=50, color=YELLOW).move_to(eq_area)
        box = SurroundingRectangle(result, color=YELLOW, buff=0.24, corner_radius=0.12)
        self.play(ReplacementTransform(eq_area, result), Create(box))
        self.wait(0.8)
        self.next_slide(title="Final Theorem", loop=True, notes="Hold on the boxed theorem and invite students to verify with a 3-4-5 triangle.")
`,
  },
  {
    id: 'derivative_intuition_slides',
    title: 'Derivative as Slope (3B1B Style)',
    level: 'Calculus',
    topic: 'Secant to Tangent Morph',
    slideCount: 4,
    summary: 'Watch a secant line smoothly converge into a tangent line while the formula morphs into f\'(x) = 2x.',
    sceneClassName: 'DerivativeSlides',
    code: `from manim import *
from manim_slides import Slide

class DerivativeSlides(Slide):
    def construct(self):
        title = Text("What Is a Derivative?", font_size=46, color=BLUE)
        sub = MathTex(r"f(x) = x^2", font_size=40, color=TEAL).next_to(title, DOWN, buff=0.35)
        self.play(Write(title), Write(sub))
        self.next_slide(title="Opening Question", notes="Set up the idea of instantaneous rate of change on a parabola.")

        self.play(FadeOut(title), sub.animate.to_corner(UL, buff=0.5))
        axes = Axes(x_range=[-1, 4, 1], y_range=[-1, 9, 2], x_length=6.8, y_length=4.6, tips=False)
        axes.shift(DOWN * 0.35 + LEFT * 0.6)
        curve = axes.plot(lambda x: x ** 2, x_range=[-0.8, 2.9], color=BLUE, stroke_width=4)
        self.play(Create(axes), Create(curve))
        self.next_slide(title="Plot f(x) = x²", notes="Show the curve bending upward faster as x increases.")

        x0 = 1.0
        h = ValueTracker(1.6)
        dot_p = Dot(axes.c2p(x0, x0 ** 2), color=YELLOW, radius=0.09)
        dot_q = always_redraw(lambda: Dot(axes.c2p(x0 + h.get_value(), (x0 + h.get_value()) ** 2), color=RED, radius=0.08))
        secant = always_redraw(lambda: Line(
            axes.c2p(x0 - 0.6, x0 ** 2 - 0.6 * ((x0 + h.get_value()) ** 2 - x0 ** 2) / max(0.01, h.get_value())),
            axes.c2p(x0 + 1.8, x0 ** 2 + 1.8 * ((x0 + h.get_value()) ** 2 - x0 ** 2) / max(0.01, h.get_value())),
            color=YELLOW,
            stroke_width=3,
        ))
        slope_lbl = MathTex(r"m = \frac{f(x+h)-f(x)}{h}", font_size=32, color=YELLOW).to_corner(UR, buff=0.55)
        self.play(FadeIn(dot_p), FadeIn(dot_q), Create(secant), Write(slope_lbl))
        self.next_slide(title="Secant Line Slope", notes="This average slope bridges two points separated by step size h.")

        tangent_lbl = MathTex(r"f'(x) = \lim_{h \to 0} \frac{f(x+h)-f(x)}{h} = 2x", font_size=30, color=GREEN).to_corner(UR, buff=0.45)
        self.play(h.animate.set_value(0.02), run_time=2.6)
        self.play(ReplacementTransform(slope_lbl, tangent_lbl))
        self.wait(0.6)
        self.next_slide(title="Limit Becomes Tangent", notes="As h approaches zero, the secant settles into the exact tangent line with slope 2x.")
`,
  },
  {
    id: 'unit_circle_sine_slides',
    title: 'Unit Circle to Sine Wave',
    level: 'Trigonometry',
    topic: 'Periodic Motion & Projection',
    slideCount: 3,
    summary: 'Connect circular rotation with sine height projection in clean click-to-advance teaching steps.',
    sceneClassName: 'UnitCircleSlides',
    code: `from manim import *
from manim_slides import Slide

class UnitCircleSlides(Slide):
    def construct(self):
        title = Text("Unit Circle & Sine Wave", font_size=44, color=TEAL)
        self.play(Write(title))
        self.next_slide(title="Introduction", notes="Ask students what happens to the vertical height of a point going around a circle.")

        self.play(title.animate.scale(0.65).to_edge(UP, buff=0.3))
        center = LEFT * 3.0 + DOWN * 0.2
        r = 1.8
        circle = Circle(radius=r, color=BLUE, stroke_width=3.5).move_to(center)
        h_line = Line(center + LEFT * 2.2, center + RIGHT * 2.2, color=GREY_B, stroke_width=1.5)
        v_line = Line(center + DOWN * 2.2, center + UP * 2.2, color=GREY_B, stroke_width=1.5)
        theta = ValueTracker(PI / 4)
        dot = always_redraw(lambda: Dot(center + r * np.array([np.cos(theta.get_value()), np.sin(theta.get_value()), 0]), color=YELLOW, radius=0.09))
        rad_line = always_redraw(lambda: Line(center, dot.get_center(), color=YELLOW, stroke_width=3))
        sin_bar = always_redraw(lambda: Line(
            np.array([dot.get_center()[0], center[1], 0]),
            dot.get_center(),
            color=GREEN,
            stroke_width=4,
        ))
        self.play(Create(circle), Create(h_line), Create(v_line), FadeIn(dot), Create(rad_line), Create(sin_bar))
        self.next_slide(title="Vertical Height is sin(θ)", notes="The green vertical bar directly represents sin(theta) at any angle.")

        axes = Axes(x_range=[0, TAU, PI / 2], y_range=[-1.2, 1.2, 1], x_length=5.0, y_length=3.8, tips=False).move_to(RIGHT * 2.9 + DOWN * 0.2)
        wave = axes.plot(np.sin, x_range=[0, TAU], color=GREEN, stroke_width=3.5)
        eq = MathTex(r"y = \sin(\theta)", color=GREEN, font_size=36).next_to(axes, UP, buff=0.25)
        self.play(Create(axes), Create(wave), Write(eq), theta.animate.set_value(TAU + PI / 4), run_time=3.0)
        self.next_slide(title="Full Sine Wave Trace", loop=True, notes="One complete revolution around the circle traces one full period of the sine wave.")
`,
  },
];

export type SlideEndedAction =
  | { type: 'advance'; nextDelayMs: number }
  | { type: 'loop_muted' }
  | { type: 'stop' };

/**
 * Pure playback state transition on clip `ended` (A7 / fix S6).
 * - In Play All mode: advance to the next slide (or stop at the end).
 * - For `loop=True` slides: play ONCE with audio, then loop video ONLY with audio muted
 *   until the teacher clicks Next or Replay.
 * - For `autoNext=True` slides: advance hands-free.
 */
export function computeSlideEndedAction(params: {
  slideLoop: boolean;
  manualLoop: boolean;
  autoNext: boolean;
  playAllActive: boolean;
  isLastSlide: boolean;
}): SlideEndedAction {
  if (params.playAllActive) {
    return params.isLastSlide ? { type: 'stop' } : { type: 'advance', nextDelayMs: 0 };
  }
  if (params.manualLoop || params.slideLoop) {
    return { type: 'loop_muted' };
  }
  if (params.autoNext && !params.isLastSlide) {
    return { type: 'advance', nextDelayMs: 0 };
  }
  return { type: 'stop' };
}

