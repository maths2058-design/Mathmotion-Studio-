import React, { useRef, useState } from 'react';
import {
  ArrowRight,
  Film,
  Highlighter,
  Loader2,
  Mic,
  Music,
  Plus,
  Square,
  Type,
  Upload,
} from 'lucide-react';
import {
  VOICE_ENGINE_OPTIONS,
  type VoiceEngineId,
} from '../../../shared/studioOptions';
import type {
  EditorAnnotationData,
  EditorClip,
  EditorState,
  TimelineTimingJson,
} from '../../../shared/editorTypes';
import { formatShortSec } from './editorHistory';

type MediaBinTab = 'scenes' | 'voice' | 'music' | 'text';

const VOICE_PERSONA_OPTIONS: Array<{ id: string; label: string }> = [
  { id: 'rohan_male', label: 'Rohan (Male · Teacher)' },
  { id: 'ananya_female', label: 'Ananya (Female · Clear)' },
  { id: 'arav_boy', label: 'Arav (Young Male)' },
  { id: 'diya_girl', label: 'Diya (Young Female)' },
  { id: 'hari_elder_male', label: 'Hari (Senior Male)' },
  { id: 'shanti_elder_female', label: 'Shanti (Senior Female)' },
];

interface UploadedMusicItem {
  id: string;
  label: string;
  src: string;
  durationSec: number;
  waveformPeaks: number[];
}

export interface UploadedVideoClipAsset {
  id: string;
  label: string;
  src: string;
  durationSec: number;
  thumbnailUrls: string[];
  hasAudio: boolean;
}

interface EditorMediaBinProps {
  projectId: string;
  editor: EditorState;
  timing: TimelineTimingJson | null;
  clips: EditorClip[];
  playheadSec: number;
  onJumpTo: (sec: number, selectClipId?: string) => void;
  onInsertVideoClip: (
    asset: UploadedVideoClipAsset,
    atSec: number,
    audioAsset?: UploadedMusicItem
  ) => void;
  onInsertVoiceAudioClip: (
    asset: UploadedMusicItem,
    atSec: number,
    track: 'T3' | 'T3_B'
  ) => void;
  onVoiceTtsAdded: (nextEditor: EditorState, createdClip: EditorClip) => void;
  onInsertMusicClip: (asset: UploadedMusicItem, atSec: number) => void;
  onInsertAnnotationClip: (ann: EditorAnnotationData, label: string, atSec: number) => void;
}

const ANNOTATION_TEMPLATES: Array<{ label: string; kind: EditorAnnotationData['kind']; data: EditorAnnotationData }> = [
  {
    label: 'Formula Callout',
    kind: 'text',
    data: {
      kind: 'text',
      text: 'Key Formula: a² − b² = (a + b)(a − b)',
      xPct: 10,
      yPct: 14,
      wPct: 80,
      hPct: 13,
      fontSize: 28,
      color: '#0F172A',
      fillColor: '#FEF3C7',
      fillOpacity: 0.9,
      fontFamily: 'serif',
      rotationDeg: 0,
    },
  },
  {
    label: 'Exam Note Box',
    kind: 'text',
    data: {
      kind: 'text',
      text: 'SEE Exam Tip: Always state the unit!',
      xPct: 12,
      yPct: 72,
      wPct: 76,
      hPct: 12,
      fontSize: 26,
      color: '#1E3A8A',
      fillColor: '#DBEAFE',
      fillOpacity: 0.92,
      fontFamily: 'serif',
      rotationDeg: 0,
    },
  },
  {
    label: 'Highlight Box',
    kind: 'highlight',
    data: {
      kind: 'highlight',
      xPct: 18,
      yPct: 40,
      wPct: 64,
      hPct: 14,
      color: '#D97706',
      fillColor: '#FDE047',
      fillOpacity: 0.35,
      strokeWidth: 3,
      rotationDeg: 0,
    },
  },
  {
    label: 'Outline Rectangle',
    kind: 'rect',
    data: {
      kind: 'rect',
      xPct: 20,
      yPct: 35,
      wPct: 60,
      hPct: 18,
      color: '#DC2626',
      fillColor: '#FEE2E2',
      fillOpacity: 0.12,
      strokeWidth: 4,
      rotationDeg: 0,
    },
  },
  {
    label: 'Pointer Arrow',
    kind: 'arrow',
    data: {
      kind: 'arrow',
      xPct: 28,
      yPct: 45,
      wPct: 32,
      hPct: 10,
      color: '#DC2626',
      strokeWidth: 5,
      rotationDeg: 0,
    },
  },
];

export const EditorMediaBin: React.FC<EditorMediaBinProps> = ({
  projectId,
  editor,
  timing,
  clips,
  playheadSec,
  onJumpTo,
  onInsertVideoClip,
  onInsertVoiceAudioClip,
  onVoiceTtsAdded,
  onInsertMusicClip,
  onInsertAnnotationClip,
}) => {
  const [tab, setTab] = useState<MediaBinTab>('scenes');
  const [musicLibrary, setMusicLibrary] = useState<UploadedMusicItem[]>([]);
  const [uploadingMusic, setUploadingMusic] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [uploadingVideoClip, setUploadingVideoClip] = useState(false);
  const [videoClipError, setVideoClipError] = useState<string | null>(null);
  const [includeVideoAudio, setIncludeVideoAudio] = useState(true);
  const videoFileRef = useRef<HTMLInputElement>(null);

  const [uploadingVoice, setUploadingVoice] = useState(false);
  const [voiceUploadError, setVoiceUploadError] = useState<string | null>(null);
  const [voiceTargetTrack, setVoiceTargetTrack] = useState<'T3' | 'T3_B'>('T3');
  const voiceFileRef = useRef<HTMLInputElement>(null);

  const [showTtsComposer, setShowTtsComposer] = useState(false);
  const [ttsText, setTtsText] = useState('');
  const [ttsPersona, setTtsPersona] = useState('rohan_male');
  const [ttsLang, setTtsLang] = useState<'Nepali' | 'English'>('Nepali');
  const [ttsEngine, setTtsEngine] = useState<VoiceEngineId>('auto');
  const [ttsSpeed, setTtsSpeed] = useState(1.0);
  const [generatingTts, setGeneratingTts] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);

  const sceneClips = clips
    .filter((c) => c.kind === 'scene')
    .sort((a, b) => a.startSec - b.startSec);
  const voiceClips = clips
    .filter((c) => c.kind === 'voice')
    .sort((a, b) => a.startSec - b.startSec);

  const handleUploadVideoClipFile = async (file: File) => {
    setVideoClipError(null);
    setUploadingVideoClip(true);
    try {
      const qs = new URLSearchParams({
        projectId,
        filename: file.name || 'video_clip.mp4',
      });
      const resp = await fetch(`/api/editor/upload-video-clip?${qs.toString()}`, {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.asset) {
        throw new Error(data?.error || 'Could not import video clip.');
      }
      onInsertVideoClip(
        data.asset as UploadedVideoClipAsset,
        playheadSec,
        includeVideoAudio ? (data.audioAsset as UploadedMusicItem | undefined) : undefined
      );
    } catch (err: unknown) {
      setVideoClipError(err instanceof Error ? err.message : 'Failed to upload video clip.');
    } finally {
      setUploadingVideoClip(false);
    }
  };

  const handleUploadVoiceFile = async (file: File) => {
    setVoiceUploadError(null);
    setUploadingVoice(true);
    try {
      const qs = new URLSearchParams({
        projectId,
        filename: file.name || 'voice.wav',
      });
      const resp = await fetch(`/api/editor/upload-voice?${qs.toString()}`, {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'application/octet-stream' },
        body: file,
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.asset) {
        throw new Error(data?.error || 'Could not import voice audio.');
      }
      onInsertVoiceAudioClip(data.asset as UploadedMusicItem, playheadSec, voiceTargetTrack);
    } catch (err: unknown) {
      setVoiceUploadError(err instanceof Error ? err.message : 'Failed to import voice audio.');
    } finally {
      setUploadingVoice(false);
    }
  };

  const handleGenerateNewTtsClip = async () => {
    const clean = ttsText.trim();
    if (!clean) return;
    setTtsError(null);
    setGeneratingTts(true);
    try {
      const resp = await fetch('/api/editor/add-voice-clip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          text: clean,
          startSec: Number(Math.max(0, playheadSec).toFixed(2)),
          track: voiceTargetTrack,
          voiceName: ttsPersona,
          voiceLanguage: ttsLang,
          voiceSpeed: ttsSpeed,
          voiceEngine: ttsEngine,
          editor,
        }),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.editor || !data?.clip) {
        throw new Error(data?.error || 'Failed to generate TTS voice clip.');
      }
      setTtsText('');
      onVoiceTtsAdded(data.editor as EditorState, data.clip as EditorClip);
    } catch (err: unknown) {
      setTtsError(err instanceof Error ? err.message : 'Could not generate narration.');
    } finally {
      setGeneratingTts(false);
    }
  };

  const handleUploadMusicFile = async (file: File) => {
    setUploadError(null);
    setUploadingMusic(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read audio file.'));
        reader.readAsDataURL(file);
      });
      const resp = await fetch('/api/editor/upload-music', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filename: file.name, dataBase64: dataUrl }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.asset) {
        throw new Error(data?.error || 'Upload failed.');
      }
      setMusicLibrary((prev) => [data.asset, ...prev]);
      onInsertMusicClip(data.asset, playheadSec);
    } catch (err: unknown) {
      setUploadError(err instanceof Error ? err.message : 'Could not upload audio file.');
    } finally {
      setUploadingMusic(false);
    }
  };

  return (
    <aside className="flex h-full flex-col border-r border-slate-200 bg-white">
      <div className="grid grid-cols-4 border-b border-slate-200 bg-slate-50/70 p-1 gap-1">
        {(
          [
            { id: 'scenes', label: 'Scenes', icon: Film },
            { id: 'voice', label: 'Voice', icon: Mic },
            { id: 'music', label: 'Music', icon: Music },
            { id: 'text', label: 'Text', icon: Type },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-md py-1.5 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-white text-slate-900 shadow-xs ring-1 ring-slate-200'
                  : 'text-slate-600 hover:bg-white/70 hover:text-slate-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {tab === 'scenes' && (
          <>
            <input
              ref={videoFileRef}
              type="file"
              accept=".mp4,.mov,.webm,.mkv,.avi,video/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadVideoClipFile(file);
                e.target.value = '';
              }}
            />
            <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/70 p-2">
              <button
                type="button"
                disabled={uploadingVideoClip}
                onClick={() => videoFileRef.current?.click()}
                className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-slate-800 hover:border-blue-400 hover:bg-blue-50/40 disabled:opacity-50 cursor-pointer"
              >
                {uploadingVideoClip ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5 text-blue-700" />}
                <span>{uploadingVideoClip ? 'Importing video…' : 'Import Video Clip (MP4)'}</span>
              </button>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeVideoAudio}
                  onChange={(e) => setIncludeVideoAudio(e.target.checked)}
                />
                <span>Keep clip audio on T3 (if any)</span>
              </label>
              {videoClipError && <p className="text-[11px] text-red-600">{videoClipError}</p>}
            </div>

            <p className="text-[11px] text-slate-500">
              Click a stage clip to jump & select on timeline T1.
            </p>
            {sceneClips.length === 0 && (
              <p className="text-xs text-slate-400 py-4 text-center">No scene clips on T1 yet. Import an MP4 above.</p>
            )}
            {sceneClips.map((sc, idx) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => onJumpTo(sc.startSec, sc.id)}
                className="w-full rounded-lg border border-slate-200 bg-slate-50/50 p-2 text-left hover:border-blue-300 hover:bg-blue-50/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  {sc.thumbnailUrls?.[0] ? (
                    <img
                      src={sc.thumbnailUrls[0]}
                      alt={sc.label}
                      className="h-10 w-10 shrink-0 rounded border border-slate-200 object-cover bg-slate-900"
                    />
                  ) : (
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-slate-200 bg-slate-100 text-xs font-mono text-slate-500">
                      {idx + 1}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-semibold text-slate-900">{sc.label}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-mono text-slate-500 tabular-nums">
                      <span>{formatShortSec(sc.startSec)}</span>
                      <span>·</span>
                      <span>{(sc.outSec - sc.inSec + (sc.holdSec || 0)).toFixed(1)}s</span>
                      {sc.methodName && (
                        <>
                          <span>·</span>
                          <span className="truncate">{sc.methodName}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </>
        )}

        {tab === 'voice' && (
          <div className="space-y-2.5">
            <input
              ref={voiceFileRef}
              type="file"
              accept=".mp3,.wav,.m4a,.aac,.ogg,.webm,audio/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadVoiceFile(file);
                e.target.value = '';
              }}
            />

            <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2">
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                <span className="font-medium text-slate-700">Insert at {formatShortSec(playheadSec)}</span>
                <select
                  aria-label="Target voice track"
                  value={voiceTargetTrack}
                  onChange={(e) => setVoiceTargetTrack(e.target.value === 'T3_B' ? 'T3_B' : 'T3')}
                  className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px]"
                >
                  <option value="T3">Track T3</option>
                  <option value="T3_B">Track T3b</option>
                </select>
              </div>

              <button
                type="button"
                disabled={uploadingVoice}
                onClick={() => voiceFileRef.current?.click()}
                className="flex w-full items-center justify-center gap-1.5 rounded-md border border-dashed border-sky-300 bg-white px-2.5 py-2 text-xs font-medium text-sky-900 hover:border-sky-400 hover:bg-sky-50/50 disabled:opacity-50 cursor-pointer"
              >
                {uploadingVoice ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5 text-sky-700" />}
                <span>{uploadingVoice ? 'Importing voice…' : 'Import Voice Audio (MP3/WAV)'}</span>
              </button>
              {voiceUploadError && <p className="text-[11px] text-red-600">{voiceUploadError}</p>}

              <button
                type="button"
                onClick={() => setShowTtsComposer((s) => !s)}
                className="flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
              >
                <Mic className="h-3.5 w-3.5 text-blue-700" />
                <span>{showTtsComposer ? 'Hide TTS Narration Builder' : '+ Generate TTS Narration'}</span>
              </button>

              {showTtsComposer && (
                <div className="space-y-2 border-t border-slate-200 pt-2">
                  <textarea
                    rows={3}
                    placeholder="Type Nepali/English narration for this part…"
                    value={ttsText}
                    onChange={(e) => setTtsText(e.target.value)}
                    className="w-full rounded border border-slate-300 bg-white p-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      aria-label="TTS voice"
                      value={ttsPersona}
                      onChange={(e) => setTtsPersona(e.target.value)}
                      className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                    >
                      {VOICE_PERSONA_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>{v.label}</option>
                      ))}
                    </select>
                    <select
                      aria-label="TTS language"
                      value={ttsLang}
                      onChange={(e) => setTtsLang(e.target.value === 'English' ? 'English' : 'Nepali')}
                      className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                    >
                      <option value="Nepali">Nepali</option>
                      <option value="English">English</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 items-center">
                    <select
                      aria-label="TTS engine"
                      value={ttsEngine}
                      onChange={(e) => setTtsEngine(e.target.value as VoiceEngineId)}
                      className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px]"
                    >
                      {VOICE_ENGINE_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>{opt.shortLabel}</option>
                      ))}
                    </select>
                    <label className="flex items-center justify-between gap-1 text-[11px] text-slate-600">
                      <span>{ttsSpeed.toFixed(2)}x</span>
                      <input
                        type="range"
                        min={0.5}
                        max={2.0}
                        step={0.05}
                        value={ttsSpeed}
                        onChange={(e) => setTtsSpeed(Number(e.target.value))}
                        className="w-20"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={generatingTts || !ttsText.trim()}
                    onClick={() => void handleGenerateNewTtsClip()}
                    className="flex w-full items-center justify-center gap-1.5 rounded bg-blue-700 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
                  >
                    {generatingTts ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                    <span>{generatingTts ? 'Generating…' : 'Generate & Insert'}</span>
                  </button>
                  {ttsError && <p className="text-[11px] text-red-600">{ttsError}</p>}
                </div>
              )}
            </div>

            <p className="text-[11px] text-slate-500">
              Voice clips ({voiceClips.length}). Click to jump or edit on the right.
            </p>
            {voiceClips.length === 0 && (
              <p className="text-xs text-slate-400 py-3 text-center">No voice clips in timeline yet.</p>
            )}
            {voiceClips.map((vc) => (
              <button
                key={vc.id}
                type="button"
                onClick={() => onJumpTo(vc.startSec, vc.id)}
                className="w-full rounded-lg border border-slate-200 bg-white p-2 text-left hover:border-blue-300 hover:bg-blue-50/30 transition-colors cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-semibold text-slate-800 truncate">{vc.label}</span>
                  <span className="font-mono text-slate-500 tabular-nums shrink-0">
                    {formatShortSec(vc.startSec)}
                  </span>
                </div>
                {vc.text && (
                  <p className="mt-1 line-clamp-2 text-[11px] text-slate-600 leading-snug">{vc.text}</p>
                )}
              </button>
            ))}
          </div>
        )}

        {tab === 'music' && (
          <div className="space-y-3">
            <input
              ref={fileRef}
              type="file"
              accept=".mp3,.wav,.m4a,.aac,.ogg,audio/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadMusicFile(file);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={uploadingMusic}
              onClick={() => fileRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-50 px-3 py-3 text-xs font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50/40 disabled:opacity-50 cursor-pointer"
            >
              {uploadingMusic ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              <span>{uploadingMusic ? 'Uploading & probing…' : 'Upload MP3 / WAV Music'}</span>
            </button>
            {uploadError && <p className="text-xs text-red-600">{uploadError}</p>}

            {[...musicLibrary, ...(timing?.musicAssets || [])].length === 0 ? (
              <p className="text-[11px] text-slate-500 leading-relaxed">
                Uploaded background music is placed on track T4 with automatic voice ducking when narration plays.
              </p>
            ) : (
              <div className="space-y-2">
                {[...musicLibrary, ...(timing?.musicAssets || [])].map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white p-2"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-slate-800">{m.label}</div>
                      <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {m.durationSec.toFixed(1)}s
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onInsertMusicClip(m, playheadSec)}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="h-3 w-3" />
                      <span>Add T4</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'text' && (
          <div className="space-y-2">
            <p className="text-[11px] text-slate-500">
              Insert overlays onto Track T2 at the playhead ({formatShortSec(playheadSec)}).
            </p>
            {ANNOTATION_TEMPLATES.map((tpl) => {
              const Icon =
                tpl.kind === 'arrow' ? ArrowRight : tpl.kind === 'rect' ? Square : tpl.kind === 'highlight' ? Highlighter : Type;
              return (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() => onInsertAnnotationClip({ ...tpl.data }, tpl.label, playheadSec)}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-left text-xs font-medium text-slate-800 hover:border-blue-300 hover:bg-blue-50/40 cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-3.5 w-3.5 text-blue-700" />
                    <span>{tpl.label}</span>
                  </span>
                  <Plus className="h-3.5 w-3.5 text-slate-400" />
                </button>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
};
