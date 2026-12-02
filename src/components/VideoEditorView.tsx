import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  Film,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Upload,
  Volume2,
  Wand2,
  X,
} from 'lucide-react';
import { LOOK_THEMES } from '../data/looks';
import { audioEngine, parseSrtContent, PauseSyncResult } from '../engine/audioEngine';
import { extractVoiceScript, rebuildProjectVisuals } from '../engine/jsonParser';
import {
  getSceneAtTime,
  getTotalDuration,
  reflowProjectToSize,
  SrtCue,
} from '../engine/motionRenderer';
import {
  deleteVoiceBlobForProject,
  loadVoiceBlobForProject,
  saveVoiceBlobForProject,
} from '../engine/projectStorage';
import {
  AspectRatioSize,
  CameraType,
  MotionProject,
  MotionScene,
  SfxName,
  StudioPreferences,
  SubtitleStyle,
} from '../types/motion';
import { CanvasStage, exportProjectToVideo } from './CanvasStage';

interface VideoEditorViewProps {
  projectId: string;
  project: MotionProject;
  prefs: StudioPreferences;
  onChangeProject: (next: MotionProject) => void;
  onUpdatePrefs: (next: StudioPreferences) => void;
  onSaveSnapshotNow: () => Promise<void>;
  onOpenSeo: () => void;
  onRenderFailure?: () => void;
}

interface ExportSummary {
  url: string;
  fileName: string;
  sizeMB: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
  ext: string;
}

const SFX_OPTIONS: SfxName[] = [
  'pop',
  'whoosh',
  'chime',
  'strike',
  'ding',
  'click',
  'tick',
  'sparkle',
  'thud',
  'success',
  'none',
];

const CAMERA_OPTIONS: { id: CameraType; label: string }[] = [
  { id: 'punch_zoom', label: 'Punch Zoom' },
  { id: 'zoom_in', label: 'Smooth Zoom In' },
  { id: 'pan_right', label: 'Pan Right' },
  { id: 'pan_left', label: 'Pan Left' },
  { id: 'wide', label: 'Wide Static' },
];

export const VideoEditorView: React.FC<VideoEditorViewProps> = ({
  projectId,
  project,
  prefs,
  onChangeProject,
  onUpdatePrefs,
  onSaveSnapshotNow,
  onOpenSeo,
  onRenderFailure,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [selectedSceneIdx, setSelectedSceneIdx] = useState(0);
  const [editOpen, setEditOpen] = useState(true);
  const [showSafeZone, setShowSafeZone] = useState(false);

  // Audio & Volumes
  const [voiceVol, setVoiceVol] = useState(1.0);
  const [sfxVol, setSfxVol] = useState(0.7);
  const [musicVol, setMusicVol] = useState(0.25);

  // Voiceover & Pause Sync state
  const [voiceFileName, setVoiceFileName] = useState<string | null>(null);
  const [voiceDuration, setVoiceDuration] = useState<number>(0);
  const [pauseSensitivity, setPauseSensitivity] = useState(0.028);
  const [syncResult, setSyncResult] = useState<PauseSyncResult | null>(null);
  const [srtCues, setSrtCues] = useState<SrtCue[] | undefined>(undefined);
  const [srtFileName, setSrtFileName] = useState<string | null>(null);

  // Save & Export status
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportRes, setExportRes] = useState<'720p' | '1080p'>('1080p');
  const [lowRamMode, setLowRamMode] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportSummary, setExportSummary] = useState<ExportSummary | null>(null);
  const [copiedScript, setCopiedScript] = useState(false);

  const exportAbortRef = useRef<AbortController | null>(null);
  const exportUrlRef = useRef<string | null>(null);

  const totalDur = useMemo(() => getTotalDuration(project), [project]);
  const isAtEnd = currentTime >= totalDur - 0.05 && totalDur > 0;

  // Stable callbacks so CanvasStage RAF loop never resets during playback
  const handleTimeUpdate = useCallback((t: number) => {
    setCurrentTime(t);
  }, []);

  const handlePlaybackEnd = useCallback(() => {
    setIsPlaying(false);
  }, []);

  // Restore saved voice blob & SRT from IndexedDB when switching projects or returning to tab
  useEffect(() => {
    let active = true;
    setIsPlaying(false);
    setCurrentTime(0);
    setSelectedSceneIdx(0);

    (async () => {
      try {
        const savedVoice = await loadVoiceBlobForProject(projectId);
        if (!active) return;
        if (savedVoice && savedVoice.blob) {
          const buf = await audioEngine.loadVoiceBlob(savedVoice.blob);
          if (!active) return;
          setVoiceFileName(savedVoice.fileName);
          setVoiceDuration(buf.duration);
          const counts = project.scenes.map((s) =>
            Math.max(2, s.voiceText.trim().split(/\s+/).length)
          );
          setSyncResult(audioEngine.analyzePausesAndSync(buf, counts, pauseSensitivity));
          if (savedVoice.srtRaw) {
            setSrtCues(parseSrtContent(savedVoice.srtRaw));
            setSrtFileName(savedVoice.srtFileName || 'subtitles.srt');
          } else {
            setSrtCues(undefined);
            setSrtFileName(null);
          }
        } else {
          audioEngine.clearVoice();
          setVoiceFileName(null);
          setVoiceDuration(0);
          setSyncResult(null);
          setSrtCues(undefined);
          setSrtFileName(null);
        }
      } catch {
        // Ignore audio restore failure cleanly
      }
    })();

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId]);

  // Revoke any active export ObjectURL on unmount
  useEffect(() => {
    return () => {
      if (exportAbortRef.current) {
        exportAbortRef.current.abort();
      }
      if (exportUrlRef.current) {
        URL.revokeObjectURL(exportUrlRef.current);
        exportUrlRef.current = null;
      }
    };
  }, []);

  const sceneStartTimes = useMemo(() => {
    const starts: number[] = [];
    let acc = 0;
    for (const s of project.scenes) {
      starts.push(Number(acc.toFixed(2)));
      acc += Math.max(0.5, s.dur);
    }
    return starts;
  }, [project.scenes]);

  const currentPlayingScene = useMemo(
    () => getSceneAtTime(project, currentTime),
    [project, currentTime]
  );

  const activeScene: MotionScene | undefined =
    project.scenes[selectedSceneIdx] || project.scenes[0];

  const formatMMSS = (sec: number) => {
    const s = Math.max(0, sec);
    const m = Math.floor(s / 60);
    const whole = Math.floor(s % 60);
    return `${m}:${String(whole).padStart(2, '0')}`;
  };

  const formatMMSSTenth = (sec: number) => {
    const s = Math.max(0, sec);
    const m = Math.floor(s / 60);
    const rem = (s % 60).toFixed(1).padStart(4, '0');
    return `${m}:${rem}`;
  };

  const handleSaveProject = async () => {
    try {
      await onSaveSnapshotNow();
      const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${project.title.slice(0, 28).replace(/\s+/g, '_') || 'banglamotion'}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setSaveToast('সেভ ও JSON ডাউনলোড সম্পন্ন!');
      setTimeout(() => setSaveToast(null), 2400);
    } catch {
      setSaveToast('সেভ করতে সমস্যা হয়েছে');
    }
  };

  const handleCopyVoiceScript = () => {
    try {
      const script = extractVoiceScript(project);
      if (!script) {
        setSaveToast('কপি করার মতো ভয়েস স্ক্রিপ্ট পাওয়া যায়নি');
        setTimeout(() => setSaveToast(null), 2200);
        return;
      }
      navigator.clipboard.writeText(script).catch(() => {});
      setCopiedScript(true);
      setTimeout(() => setCopiedScript(false), 2000);
    } catch {
      setSaveToast('স্ক্রিপ্ট কপি করা যায়নি');
    }
  };

  const updateSceneAt = (idx: number, patch: Partial<MotionScene>) => {
    const nextScenes = [...project.scenes];
    nextScenes[idx] = { ...nextScenes[idx], ...patch };
    onChangeProject({ ...project, scenes: nextScenes });
  };

  const updatePrimaryTextElement = (idx: number, newText: string) => {
    const sc = project.scenes[idx];
    if (!sc) return;
    let updated = false;
    const nextEls = sc.elements.map((el) => {
      if (!updated && el.type === 'text') {
        updated = true;
        return { ...el, text: newText };
      }
      return el;
    });
    updateSceneAt(idx, { elements: nextEls });
  };

  const getPrimaryTextValue = (sc: MotionScene | undefined): string => {
    if (!sc) return '';
    const txtEl = sc.elements.find((e) => e.type === 'text');
    return txtEl && txtEl.type === 'text' ? txtEl.text : '';
  };

  const handleRebuildVisuals = () => {
    const rebuilt = rebuildProjectVisuals(project, false);
    onChangeProject(rebuilt);
    setSaveToast('সব দৃশ্যের ভিজ্যুয়াল রিবিল্ড সম্পন্ন হয়েছে!');
    setTimeout(() => setSaveToast(null), 2600);
  };

  const handleVoiceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await audioEngine.loadVoiceFile(file);
      setVoiceFileName(file.name);
      setVoiceDuration(buf.duration);
      const counts = project.scenes.map((s) =>
        Math.max(2, s.voiceText.trim().split(/\s+/).length)
      );
      const res = audioEngine.analyzePausesAndSync(buf, counts, pauseSensitivity);
      setSyncResult(res);

      // Persist voice blob to IndexedDB so switching to ElevenLabs / Claude never loses it
      const existing = await loadVoiceBlobForProject(projectId);
      await saveVoiceBlobForProject(projectId, {
        fileName: file.name,
        mimeType: file.type || 'audio/mpeg',
        blob: file,
        srtRaw: existing?.srtRaw,
        srtFileName: existing?.srtFileName,
      });
      setSaveToast('ভয়েস অডিও সেভ হয়েছে (অটো-সিঙ্ক প্রস্তুত)');
      setTimeout(() => setSaveToast(null), 2400);
    } catch {
      setSaveToast('অডিও ফাইল ডিকোড করা যায়নি (MP3/WAV/M4A/OGG দিন)');
      setTimeout(() => setSaveToast(null), 2600);
    }
  };

  const handleClearVoice = async () => {
    audioEngine.clearVoice();
    setVoiceFileName(null);
    setVoiceDuration(0);
    setSyncResult(null);
    await deleteVoiceBlobForProject(projectId);
  };

  const handleApplyPauseSync = () => {
    try {
      const buf = audioEngine.getVoiceBuffer();
      if (!buf) return;
      const counts = project.scenes.map((s) =>
        Math.max(2, s.voiceText.trim().split(/\s+/).length)
      );
      const res = audioEngine.analyzePausesAndSync(buf, counts, pauseSensitivity);
      setSyncResult(res);

      const nextScenes = project.scenes.map((sc, idx) => ({
        ...sc,
        dur: res.durations[idx] ?? sc.dur,
      }));
      onChangeProject({ ...project, scenes: nextScenes });
      setSaveToast('ভয়েস পজ অনুযায়ী সব দৃশ্য অটো-সিঙ্ক হয়েছে!');
      setTimeout(() => setSaveToast(null), 2600);
    } catch {
      setSaveToast('পজ-সিঙ্ক করতে সমস্যা হয়েছে');
    }
  };

  const handleNudgeSceneDur = (idx: number, deltaSec: number) => {
    const sc = project.scenes[idx];
    if (!sc) return;
    const nextDur = Math.max(0.8, Number((sc.dur + deltaSec).toFixed(2)));
    updateSceneAt(idx, { dur: nextDur });
  };

  const handleSrtUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const raw = await file.text();
      const cues = parseSrtContent(raw);
      setSrtCues(cues);
      setSrtFileName(file.name);
      const existing = await loadVoiceBlobForProject(projectId);
      if (existing) {
        await saveVoiceBlobForProject(projectId, {
          ...existing,
          srtRaw: raw,
          srtFileName: file.name,
        });
      }
    } catch {
      setSaveToast('.SRT ফাইল পড়া যায়নি');
    }
  };

  const clearPreviousExportUrl = () => {
    if (exportUrlRef.current) {
      URL.revokeObjectURL(exportUrlRef.current);
      exportUrlRef.current = null;
    }
    setExportSummary(null);
  };

  const handleExportVideo = async () => {
    if (isExporting) return;
    setIsPlaying(false);
    setExportError(null);
    clearPreviousExportUrl();
    setIsExporting(true);
    setExportProgress(0);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const result = await exportProjectToVideo({
        project,
        resolution: exportRes,
        lowRamMode,
        fps: lowRamMode ? 24 : 30,
        subtitleEnabled: prefs.subtitleEnabled,
        subtitleStyle: prefs.subtitleStyle,
        srtCues,
        logoIntroEnabled: prefs.logoIntroEnabled,
        brandName: prefs.brandName,
        brandBadge: prefs.brandBadge,
        musicMood: prefs.musicMood,
        signal: controller.signal,
        onProgress: setExportProgress,
      });

      const url = URL.createObjectURL(result.blob);
      exportUrlRef.current = url;
      const safeTitle = project.title.slice(0, 28).replace(/\s+/g, '_') || 'banglamotion';
      const fileName = `${safeTitle}_${lowRamMode ? '720p_safe' : exportRes}.${result.ext}`;

      // Trigger immediate safe download
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);

      setExportSummary({
        url,
        fileName,
        sizeMB: result.sizeMB,
        durationSec: result.durationSec,
        width: result.width,
        height: result.height,
        fps: result.fps,
        ext: result.ext,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'ভিডিও এক্সপোর্টে সমস্যা হয়েছে';
      setExportError(msg);
    } finally {
      exportAbortRef.current = null;
      setIsExporting(false);
    }
  };

  const handleCancelExport = () => {
    if (exportAbortRef.current) {
      exportAbortRef.current.abort();
    }
  };

  const handleTogglePlay = () => {
    if (!isPlaying && isAtEnd) {
      setCurrentTime(0);
    }
    setIsPlaying((p) => !p);
  };

  return (
    <div className="mx-auto max-w-[1440px] px-5 py-6 space-y-6">
      {/* Top Editor Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#181B24] border border-[#232836] rounded-2xl px-5 py-3.5">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <input
            type="text"
            value={project.title}
            onChange={(e) => onChangeProject({ ...project, title: e.target.value })}
            aria-label="Project title"
            className="bg-transparent text-lg font-bold text-white border-b border-transparent focus:border-[#F5A623] focus:outline-none truncate max-w-md"
          />
          <div className="hidden sm:flex items-center gap-1 bg-[#0F1117] border border-[#232836] rounded-lg p-1">
            {(['16:9', '9:16', '1:1', '4:5'] as AspectRatioSize[]).map((sz) => (
              <button
                key={sz}
                onClick={() => {
                  setIsPlaying(false);
                  onChangeProject(reflowProjectToSize(project, sz));
                }}
                className={`px-2.5 py-1 rounded text-xs font-mono transition-colors ${
                  project.size === sz
                    ? 'bg-[#F5A623] text-[#0F1117] font-bold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {sz}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {saveToast && <span className="text-xs font-medium text-[#10B981]">{saveToast}</span>}

          <button
            onClick={handleCopyVoiceScript}
            title="Cartesia বা ElevenLabs-এর জন্য হেডিং ও সময় ট্যাগ ছাড়া শুধু বাংলা ভয়েস স্ক্রিপ্ট কপি করুন"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#222734] hover:bg-[#2C3344] text-xs font-semibold text-slate-200 border border-[#31384B] whitespace-nowrap shrink-0"
          >
            {copiedScript ? (
              <Check className="w-3.5 h-3.5 text-[#10B981]" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-[#F5A623]" />
            )}
            <span>{copiedScript ? 'স্ক্রিপ্ট কপি হয়েছে' : 'Voice-এর জন্য Script Copy'}</span>
          </button>

          <button
            onClick={handleSaveProject}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#222734] hover:bg-[#2C3344] text-xs font-semibold text-white border border-[#31384B] whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save</span>
          </button>

          {/* Low-RAM Safe Mode Toggle */}
          <button
            onClick={() => setLowRamMode((v) => !v)}
            title="মোবাইল বা কম RAM ডিভাইসের জন্য 720p 24fps নিরাপদ এক্সপোর্ট মোড"
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
              lowRamMode
                ? 'bg-[#10B981]/15 border-[#10B981] text-[#10B981]'
                : 'bg-[#0F1117] border-[#232836] text-slate-300 hover:border-slate-500'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{lowRamMode ? 'Low-RAM Safe ON' : 'Safe Mode'}</span>
          </button>

          {!lowRamMode && (
            <div className="flex items-center rounded-lg bg-[#0F1117] border border-[#232836] p-0.5">
              {(['720p', '1080p'] as const).map((r) => (
                <button
                  key={r}
                  onClick={() => setExportRes(r)}
                  className={`px-2 py-1 text-[11px] font-mono rounded ${
                    exportRes === r ? 'bg-[#222734] text-[#F5A623] font-bold' : 'text-slate-400'
                  }`}
                >
                  {r}
                </button>
              ))}
            </div>
          )}

          {!isExporting ? (
            <button
              onClick={handleExportVideo}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#F5A623] hover:bg-[#FBBF24] text-[#0F1117] text-xs font-bold transition-colors whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Video</span>
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <span className="px-3 py-2 rounded-lg bg-[#F5A623]/20 text-[#F5A623] text-xs font-bold font-mono tabular-nums whitespace-nowrap">
                এক্সপোর্ট {exportProgress}%
              </span>
              <button
                onClick={handleCancelExport}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-rose-950/70 hover:bg-rose-900/80 border border-rose-500/40 text-rose-200 text-xs font-semibold whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>বাতিল</span>
              </button>
            </div>
          )}

          <button
            onClick={onOpenSeo}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#10B981] hover:bg-[#34D399] text-[#0F1117] text-xs font-bold whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>ভাইরাল SEO</span>
          </button>
        </div>
      </div>

      {/* Export Completed Summary Card OR Export Error Banner */}
      {exportSummary && (
        <div className="bg-[#181B24] border border-[#10B981]/50 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-6 h-6 text-[#10B981] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="text-base font-bold text-white">Export সম্পন্ন হয়েছে</h3>
              <p className="text-xs text-slate-300 tabular-nums">
                ফাইল: <span className="font-mono text-[#F5A623]">{exportSummary.fileName}</span>
                <span className="mx-2">·</span>
                সাইজ: {exportSummary.sizeMB} MB
                <span className="mx-2">·</span>
                রেজোলিউশন: {exportSummary.width}×{exportSummary.height} ({exportSummary.fps}fps)
                <span className="mx-2">·</span>
                সময়: {exportSummary.durationSec}s
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <a
              href={exportSummary.url}
              download={exportSummary.fileName}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#10B981] hover:bg-[#34D399] text-[#0F1117] text-xs font-bold whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>পুনরায় ডাউনলোড</span>
            </a>
            <button
              onClick={clearPreviousExportUrl}
              className="px-4 py-2 rounded-lg bg-[#222734] hover:bg-[#2C3344] text-xs font-semibold text-white border border-[#31384B] whitespace-nowrap"
            >
              নতুন Export
            </button>
          </div>
        </div>
      )}

      {exportError && (
        <div className="bg-rose-950/60 border border-rose-500/40 rounded-xl px-4 py-3 flex items-center justify-between gap-4 text-xs text-rose-200">
          <span>{exportError}</span>
          <button
            onClick={() => setExportError(null)}
            className="text-rose-300 hover:text-white underline shrink-0"
          >
            বন্ধ করুন
          </button>
        </div>
      )}

      {/* Main Stage + Inspector Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Canvas Stage + Transport + Scene Strip */}
        <div className="lg:col-span-8 space-y-4">
          <div className="bg-[#181B24] border border-[#232836] rounded-2xl p-4 space-y-4">
            {/* Canvas Viewport */}
            <CanvasStage
              project={project}
              currentTime={currentTime}
              isPlaying={isPlaying}
              onTimeUpdate={handleTimeUpdate}
              onPlaybackEnd={handlePlaybackEnd}
              showSafeZone={showSafeZone}
              subtitleEnabled={prefs.subtitleEnabled}
              subtitleStyle={prefs.subtitleStyle}
              srtCues={srtCues}
              logoIntroEnabled={prefs.logoIntroEnabled}
              brandName={prefs.brandName}
              brandBadge={prefs.brandBadge}
              musicMood={prefs.musicMood}
              className="w-full h-[380px] sm:h-[460px]"
              onRenderFailure={onRenderFailure}
            />

            {/* Transport & Stage Controls */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                onClick={handleTogglePlay}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F5A623] text-[#0F1117] text-xs font-bold hover:bg-[#FBBF24] transition-colors whitespace-nowrap shrink-0"
              >
                {isPlaying ? (
                  <Pause className="w-4 h-4" />
                ) : isAtEnd ? (
                  <RotateCcw className="w-4 h-4" />
                ) : (
                  <Play className="w-4 h-4" />
                )}
                <span>{isPlaying ? 'Pause' : isAtEnd ? 'Replay' : 'Play'}</span>
              </button>

              <button
                onClick={() => {
                  setIsPlaying(false);
                  setCurrentTime(0);
                }}
                className="p-2 rounded-lg bg-[#222734] text-slate-300 hover:text-white"
                title="শুরুতে ফিরে যান"
              >
                <RotateCcw className="w-4 h-4" />
              </button>

              <input
                type="range"
                min={0}
                max={totalDur}
                step={0.02}
                value={currentTime}
                onChange={(e) => {
                  setIsPlaying(false);
                  setCurrentTime(Number(e.target.value));
                }}
                aria-label="Video timeline scrubber"
                className="flex-1 min-w-[140px] accent-[#F5A623] cursor-pointer"
              />

              <span className="text-xs font-mono tabular-nums text-slate-200 shrink-0">
                {formatMMSS(currentTime)} / {formatMMSS(totalDur)}
              </span>

              <button
                onClick={() => setShowSafeZone((s) => !s)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                  showSafeZone
                    ? 'bg-[#F5A623]/15 border-[#F5A623] text-[#F5A623]'
                    : 'bg-[#0F1117] border-[#232836] text-slate-300'
                }`}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Safe Zone</span>
              </button>

              <button
                onClick={() => onUpdatePrefs({ ...prefs, subtitleEnabled: !prefs.subtitleEnabled })}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
                  prefs.subtitleEnabled
                    ? 'bg-[#10B981]/15 border-[#10B981] text-[#10B981]'
                    : 'bg-[#0F1117] border-[#232836] text-slate-300'
                }`}
              >
                Subtitle: {prefs.subtitleEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            {/* Volume Mixers */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#232836]">
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <Volume2 className="w-3.5 h-3.5 text-[#F5A623] shrink-0" />
                <span className="w-12 shrink-0">Voice</span>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={voiceVol}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setVoiceVol(v);
                    audioEngine.setVolumes(sfxVol, musicVol, v);
                  }}
                  className="flex-1 accent-[#F5A623]"
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <Volume2 className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                <span className="w-12 shrink-0">SFX</span>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={sfxVol}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setSfxVol(v);
                    audioEngine.setVolumes(v, musicVol, voiceVol);
                  }}
                  className="flex-1 accent-[#10B981]"
                />
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <Volume2 className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="w-12 shrink-0">Music</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={musicVol}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    setMusicVol(v);
                    audioEngine.setVolumes(sfxVol, v, voiceVol);
                  }}
                  className="flex-1 accent-sky-400"
                />
              </label>
            </div>
          </div>

          {/* Clickable Scene Strip */}
          <div className="bg-[#181B24] border border-[#232836] rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Film className="w-4 h-4 text-[#F5A623]" />
                <span>দৃশ্য স্ট্রিপ ({project.scenes.length}টি দৃশ্য)</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handleRebuildVisuals}
                  title="সব দৃশ্যের জন্য অটো 2.5D ভেক্টর ভিজ্যুয়াল তৈরি বা রিবিল্ড করুন"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/50 text-[#10B981] text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>ভিজ্যুয়াল রিবিল্ড (Auto-Visuals)</span>
                </button>
                <button
                  onClick={() => setEditOpen((v) => !v)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    editOpen
                      ? 'bg-[#F5A623]/20 text-[#F5A623]'
                      : 'bg-[#222734] text-slate-300'
                  }`}
                >
                  {editOpen ? 'Edit চালু ✓' : 'Edit খুলুন'}
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {project.scenes.map((sc, idx) => {
                const isActive =
                  idx === selectedSceneIdx || (isPlaying && currentPlayingScene.index === idx);
                return (
                  <button
                    key={sc.id}
                    onClick={() => {
                      setIsPlaying(false);
                      setSelectedSceneIdx(idx);
                      setCurrentTime(sceneStartTimes[idx] + 0.35);
                    }}
                    className={`px-3.5 py-2.5 rounded-xl border text-left transition-colors shrink-0 ${
                      isActive
                        ? 'bg-[#F5A623] text-[#0F1117] border-[#F5A623] font-bold'
                        : 'bg-[#0F1117] text-slate-200 border-[#232836] hover:border-slate-500'
                    }`}
                  >
                    <div className="text-xs whitespace-nowrap">
                      {idx + 1}. {sc.name}
                    </div>
                    <div
                      className={`text-[11px] font-mono tabular-nums mt-0.5 ${
                        isActive ? 'text-[#0F1117]/80' : 'text-slate-400'
                      }`}
                    >
                      {formatMMSSTenth(sceneStartTimes[idx])} · {sc.dur.toFixed(1)}s
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Inline Scene Inspector + Voiceover & Pause-Detection Sync */}
        <div className="lg:col-span-4 space-y-6">
          {editOpen && activeScene && (
            <div className="bg-[#181B24] border border-[#232836] rounded-2xl p-5 space-y-4">
              <div className="flex items-center justify-between border-b border-[#232836] pb-3">
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Sliders className="w-4 h-4 text-[#F5A623]" />
                  <span>দৃশ্য {selectedSceneIdx + 1} ইনস্পেক্টর</span>
                </h3>
                <span className="text-xs font-mono tabular-nums text-[#10B981]">
                  Start: {formatMMSSTenth(sceneStartTimes[selectedSceneIdx] || 0)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-slate-400">দৃশ্যের নাম</label>
                  <input
                    type="text"
                    value={activeScene.name}
                    onChange={(e) => updateSceneAt(selectedSceneIdx, { name: e.target.value })}
                    className="w-full rounded-lg bg-[#0F1117] border border-[#232836] px-3 py-1.5 text-xs text-white"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-slate-400">সময় (সেকেন্ড)</label>
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() => handleNudgeSceneDur(selectedSceneIdx, -0.2)}
                      className="px-2 py-1.5 rounded bg-[#0F1117] border border-[#232836] text-xs text-slate-300 hover:text-white"
                    >
                      -0.2
                    </button>
                    <input
                      type="number"
                      step={0.1}
                      min={0.8}
                      value={activeScene.dur}
                      onChange={(e) =>
                        updateSceneAt(selectedSceneIdx, {
                          dur: Math.max(0.8, Number(e.target.value) || 2),
                        })
                      }
                      className="w-full rounded-lg bg-[#0F1117] border border-[#232836] px-2 py-1.5 text-xs font-mono text-white text-center tabular-nums"
                    />
                    <button
                      onClick={() => handleNudgeSceneDur(selectedSceneIdx, 0.2)}
                      className="px-2 py-1.5 rounded bg-[#0F1117] border border-[#232836] text-xs text-slate-300 hover:text-white"
                    >
                      +0.2
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs text-slate-400">অন-স্ক্রিন হেডলাইন ([highlight])</label>
                <input
                  type="text"
                  value={getPrimaryTextValue(activeScene)}
                  onChange={(e) => updatePrimaryTextElement(selectedSceneIdx, e.target.value)}
                  className="w-full rounded-lg bg-[#0F1117] border border-[#232836] px-3 py-2 text-xs text-white"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs text-slate-400">ভয়েসওভার ও সাবটাইটেল টেক্সট (voiceText)</label>
                <textarea
                  rows={3}
                  value={activeScene.voiceText}
                  onChange={(e) => updateSceneAt(selectedSceneIdx, { voiceText: e.target.value })}
                  className="w-full rounded-lg bg-[#0F1117] border border-[#232836] px-3 py-2 text-xs text-slate-200 leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-slate-400">ক্যামেরা মোশন</label>
                  <select
                    value={activeScene.camera.type}
                    onChange={(e) =>
                      updateSceneAt(selectedSceneIdx, {
                        camera: { ...activeScene.camera, type: e.target.value as CameraType },
                      })
                    }
                    className="w-full rounded-lg bg-[#0F1117] border border-[#232836] px-2.5 py-1.5 text-xs text-white"
                  >
                    {CAMERA_OPTIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-slate-400">Look Override</label>
                  <select
                    value={activeScene.lookOverride || ''}
                    onChange={(e) =>
                      updateSceneAt(selectedSceneIdx, {
                        lookOverride: e.target.value || undefined,
                      })
                    }
                    className="w-full rounded-lg bg-[#0F1117] border border-[#232836] px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="">প্রজেক্ট থিম ({project.look})</option>
                    {LOOK_THEMES.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-end gap-2">
                <div className="flex-1 space-y-1">
                  <label className="text-xs text-slate-400">দৃশ্যের SFX</label>
                  <select
                    value={activeScene.sfx}
                    onChange={(e) =>
                      updateSceneAt(selectedSceneIdx, { sfx: e.target.value as SfxName })
                    }
                    className="w-full rounded-lg bg-[#0F1117] border border-[#232836] px-2.5 py-1.5 text-xs text-white"
                  >
                    {SFX_OPTIONS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  onClick={() => audioEngine.playSfx(activeScene.sfx)}
                  className="px-3.5 py-1.5 rounded-lg bg-[#222734] hover:bg-[#2C3344] border border-[#31384B] text-xs font-semibold text-[#F5A623] whitespace-nowrap"
                >
                  SFX টেস্ট
                </button>
              </div>

              {prefs.subtitleEnabled && (
                <div className="pt-2 border-t border-[#232836] space-y-1.5">
                  <label className="text-xs text-slate-400 block">সাবটাইটেল স্টাইল</label>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'word_highlight', label: 'Highlight' },
                        { id: 'typewriter', label: 'Typewriter' },
                        { id: 'clean_bar', label: 'Clean' },
                      ] as { id: SubtitleStyle; label: string }[]
                    ).map((st) => (
                      <button
                        key={st.id}
                        onClick={() => onUpdatePrefs({ ...prefs, subtitleStyle: st.id })}
                        className={`py-1 rounded text-[11px] font-medium ${
                          prefs.subtitleStyle === st.id
                            ? 'bg-[#F5A623] text-[#0F1117] font-bold'
                            : 'bg-[#0F1117] text-slate-400'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Voiceover & Smart Pause-Detection Sync ("মিলিয়ে দিন") */}
          <div className="bg-[#181B24] border border-[#232836] rounded-2xl p-5 space-y-4">
            <div className="flex items-start justify-between gap-2 border-b border-[#232836] pb-3">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Mic className="w-4 h-4 text-[#10B981]" />
                  <span>ভয়েসওভার ও পজ-ডিটেকশন সিঙ্ক</span>
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  অডিও IndexedDB-তে সেভ থাকে, ট্যাব বদলালেও হারাবে না
                </p>
              </div>
              {voiceFileName && (
                <button
                  onClick={handleClearVoice}
                  title="ভয়েস অডিও সরান"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-[#0F1117]"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#0F1117] border border-dashed border-[#31384B] hover:border-[#F5A623] cursor-pointer text-xs font-medium text-slate-200 transition-colors">
                <Upload className="w-3.5 h-3.5 text-[#F5A623]" />
                <span className="truncate">{voiceFileName || 'ভয়েস আপলোড (MP3/WAV)'}</span>
                <input
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg"
                  onChange={handleVoiceUpload}
                  className="hidden"
                />
              </label>

              <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#0F1117] border border-dashed border-[#31384B] hover:border-[#10B981] cursor-pointer text-xs font-medium text-slate-200 transition-colors">
                <Upload className="w-3.5 h-3.5 text-[#10B981]" />
                <span className="truncate">{srtFileName || 'ঐচ্ছিক .SRT সাবটাইটেল'}</span>
                <input type="file" accept=".srt" onChange={handleSrtUpload} className="hidden" />
              </label>
            </div>

            {voiceFileName && (
              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between text-xs text-slate-300 tabular-nums">
                  <span>অডিও দৈর্ঘ্য: {voiceDuration.toFixed(1)}s</span>
                  <span>শনাক্তকৃত বিরতি: {syncResult?.pausesSec.length || 0}টি</span>
                </div>

                {syncResult && (
                  <div className="h-14 rounded-lg bg-[#0F1117] border border-[#232836] px-2 flex items-center gap-[1px] overflow-hidden">
                    {syncResult.waveformPeaks.map((pk, i) => (
                      <div
                        key={i}
                        className="flex-1 rounded-full bg-[#F5A623]/75"
                        style={{ height: `${Math.max(10, Math.round(pk * 100))}%` }}
                      />
                    ))}
                  </div>
                )}

                <label className="flex items-center justify-between gap-3 text-xs text-slate-400">
                  <span>নীরবতা সংবেদনশীলতা</span>
                  <input
                    type="range"
                    min={0.01}
                    max={0.08}
                    step={0.005}
                    value={pauseSensitivity}
                    onChange={(e) => setPauseSensitivity(Number(e.target.value))}
                    className="w-32 accent-[#10B981]"
                  />
                </label>

                <button
                  onClick={handleApplyPauseSync}
                  className="w-full py-2.5 rounded-xl bg-[#10B981] hover:bg-[#34D399] text-[#0F1117] text-xs font-bold flex items-center justify-center gap-2 transition-colors"
                >
                  <Wand2 className="w-4 h-4" />
                  <span>থামা দেখে অটো-সিঙ্ক (Apply Timestamps)</span>
                </button>
              </div>
            )}

            {/* Synced Timestamp Table */}
            <div className="space-y-1.5 pt-2 border-t border-[#232836]">
              <div className="text-xs font-semibold text-slate-300">দৃশ্য টাইমস্ট্যাম্প (মিলিয়ে দিন)</div>
              <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
                {project.scenes.map((sc, idx) => (
                  <div
                    key={sc.id}
                    className="flex items-center justify-between text-xs py-1.5 px-2.5 rounded-lg bg-[#0F1117] border border-[#232836]"
                  >
                    <button
                      onClick={() => {
                        setIsPlaying(false);
                        setSelectedSceneIdx(idx);
                        setCurrentTime(sceneStartTimes[idx] + 0.2);
                      }}
                      className="text-slate-200 hover:text-[#F5A623] truncate text-left mr-2"
                    >
                      {idx + 1}. {sc.name}
                    </button>
                    <div className="flex items-center gap-2 font-mono tabular-nums shrink-0">
                      <span className="text-[#10B981]">{formatMMSSTenth(sceneStartTimes[idx])}</span>
                      <span className="text-slate-500">({sc.dur.toFixed(1)}s)</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
