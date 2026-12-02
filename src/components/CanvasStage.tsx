import React, { useEffect, useRef, useState } from 'react';
import { audioEngine } from '../engine/audioEngine';
import {
  getSceneAtTime,
  getTotalDuration,
  getVirtualDimensions,
  renderProjectFrame,
  SrtCue,
} from '../engine/motionRenderer';
import { MotionProject, MusicMood, SubtitleStyle } from '../types/motion';

interface CanvasStageProps {
  project: MotionProject;
  currentTime: number;
  isPlaying: boolean;
  onTimeUpdate: (t: number) => void;
  onPlaybackEnd: () => void;
  showSafeZone?: boolean;
  subtitleEnabled?: boolean;
  subtitleStyle?: SubtitleStyle;
  srtCues?: SrtCue[];
  logoIntroEnabled?: boolean;
  brandName?: string;
  brandBadge?: string;
  musicMood?: MusicMood;
  className?: string;
  onRenderFailure?: () => void;
}

export const CanvasStage: React.FC<CanvasStageProps> = ({
  project,
  currentTime,
  isPlaying,
  onTimeUpdate,
  onPlaybackEnd,
  showSafeZone = false,
  subtitleEnabled = true,
  subtitleStyle = 'word_highlight',
  srtCues,
  logoIntroEnabled = false,
  brandName = '',
  brandBadge = '',
  musicMood = 'off',
  className = '',
  onRenderFailure,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastSceneIdxRef = useRef<number>(-1);
  const playheadRef = useRef<number>(currentTime);
  const [renderError, setRenderError] = useState<string | null>(null);

  // Store latest props & callbacks in refs so the RAF loop NEVER resets on React re-renders
  const projectRef = useRef(project);
  projectRef.current = project;

  const onTimeUpdateRef = useRef(onTimeUpdate);
  onTimeUpdateRef.current = onTimeUpdate;

  const onPlaybackEndRef = useRef(onPlaybackEnd);
  onPlaybackEndRef.current = onPlaybackEnd;

  const onRenderFailureRef = useRef(onRenderFailure);
  onRenderFailureRef.current = onRenderFailure;

  const optionsRef = useRef({
    showSafeZone,
    subtitleEnabled,
    subtitleStyle,
    srtCues,
    logoIntroEnabled,
    brandName,
    brandBadge,
    musicMood,
  });
  optionsRef.current = {
    showSafeZone,
    subtitleEnabled,
    subtitleStyle,
    srtCues,
    logoIntroEnabled,
    brandName,
    brandBadge,
    musicMood,
  };

  // Sync playheadRef when paused or explicitly scrubbed by user
  if (!isPlaying) {
    playheadRef.current = currentTime;
  }

  const safeSize =
    project && ['16:9', '9:16', '1:1', '4:5'].includes(project.size) ? project.size : '16:9';
  const { width: rawVirtualW, height: rawVirtualH } = getVirtualDimensions(safeSize);
  const virtualW = rawVirtualW > 0 ? rawVirtualW : 1920;
  const virtualH = rawVirtualH > 0 ? rawVirtualH : 1080;
  const rawDpr = typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio) ? window.devicePixelRatio : 1;
  const cappedDpr = Math.max(1, Math.min(rawDpr || 1, 1.5));
  const maxPreviewLongest = Math.round(960 * cappedDpr);
  const previewScale = Math.max(0.1, Math.min(1, maxPreviewLongest / Math.max(virtualW, virtualH)));
  const backingW = Math.max(240, Math.round(virtualW * previewScale));
  const backingH = Math.max(240, Math.round(virtualH * previewScale));

  const previewScaleRef = useRef(previewScale);
  previewScaleRef.current = previewScale;

  // Sync canvas backing store dimensions cleanly (capped DPR <= 1.5 for memory/FPS safety)
  useEffect(() => {
    try {
      const canvas = canvasRef.current;
      if (!canvas || backingW <= 0 || backingH <= 0) return;
      if (canvas.width !== backingW) canvas.width = backingW;
      if (canvas.height !== backingH) canvas.height = backingH;
    } catch {
      // ignore canvas sizing errors
    }
  }, [backingW, backingH]);

  // Deterministic single-frame render whenever paused or scrubbed
  useEffect(() => {
    if (isPlaying) return;
    if (!project || !Array.isArray(project.scenes) || project.scenes.length === 0) return;
    if (backingW <= 0 || backingH <= 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (canvas.width <= 0 || canvas.height <= 0) {
      canvas.width = backingW;
      canvas.height = backingH;
    }
    if (canvas.width <= 0 || canvas.height <= 0) return;

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;

    try {
      setRenderError(null);
      const sc = previewScaleRef.current;
      if (!Number.isFinite(sc) || sc <= 0) return;
      ctx.setTransform(sc, 0, 0, sc, 0, 0);
      renderProjectFrame(ctx, project, currentTime, {
        showSafeZone,
        subtitleEnabled,
        subtitleStyle,
        srtCues,
        logoIntroEnabled,
        brandName,
        brandBadge,
      });
    } catch {
      setRenderError('ফ্রেম রেন্ডার করতে সমস্যা হয়েছে। নিরাপদ দৃশ্যে রিকভার করা হচ্ছে...');
      onRenderFailureRef.current?.();
    }
  }, [
    isPlaying,
    project,
    currentTime,
    showSafeZone,
    subtitleEnabled,
    subtitleStyle,
    srtCues,
    logoIntroEnabled,
    brandName,
    brandBadge,
    backingW,
    backingH,
  ]);

  // True Real-Time Wall-Clock Playback Loop (1.0s per real second)
  useEffect(() => {
    if (!isPlaying) {
      audioEngine.stopVoice();
      audioEngine.stopMusic();
      lastSceneIdxRef.current = -1;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const proj = projectRef.current;
    const totalDur = getTotalDuration(proj);
    if (totalDur <= 0) {
      onPlaybackEndRef.current();
      return;
    }
    if (playheadRef.current >= totalDur - 0.05) {
      playheadRef.current = 0;
    }

    lastSceneIdxRef.current = -1;
    let lastTimestamp = performance.now();
    let lastUiSyncTs = 0;
    let cancelled = false;

    try {
      audioEngine.startVoiceAt(playheadRef.current);
      const activeMood =
        optionsRef.current.musicMood !== 'off'
          ? optionsRef.current.musicMood
          : proj.music?.mood || 'off';
      if (activeMood !== 'off') {
        audioEngine.startMusic(activeMood);
      }
    } catch {
      // Audio failure never blocks visual playback
    }

    const tick = (now: number) => {
      if (cancelled) return;

      try {
        const dt = Math.min(Math.max(0, (now - lastTimestamp) / 1000), 0.1);
        lastTimestamp = now;

        const activeProj = projectRef.current;
        const maxDur = getTotalDuration(activeProj);

        // Advance using real wall-clock delta
        let nextT = playheadRef.current + dt;

        // If voice audio is playing, follow audio clock gently without seek loops
        const voicePos = audioEngine.getVoicePlaybackTime();
        if (voicePos !== null && Math.abs(voicePos - nextT) > 0.14) {
          nextT = voicePos;
        }

        playheadRef.current = nextT;

        if (nextT >= maxDur) {
          playheadRef.current = maxDur;
          const canvas = canvasRef.current;
          const ctx = canvas?.getContext('2d');
          if (ctx) {
            const sc = previewScaleRef.current;
            ctx.setTransform(sc, 0, 0, sc, 0, 0);
            renderProjectFrame(ctx, activeProj, maxDur, optionsRef.current);
          }
          onTimeUpdateRef.current(maxDur);
          onPlaybackEndRef.current();
          return;
        }

        const { scene, index } = getSceneAtTime(activeProj, nextT);
        const sceneChanged = index !== lastSceneIdxRef.current;
        if (sceneChanged) {
          lastSceneIdxRef.current = index;
          if (scene.sfx && scene.sfx !== 'none') {
            audioEngine.playSfx(scene.sfx);
          }
        }

        const canvas = canvasRef.current;
        if (canvas && canvas.width > 0 && canvas.height > 0) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            const sc = previewScaleRef.current;
            if (Number.isFinite(sc) && sc > 0) {
              ctx.setTransform(sc, 0, 0, sc, 0, 0);
              renderProjectFrame(ctx, activeProj, nextT, optionsRef.current);
            }
          }
        }

        // Sync React timer/scrubber smoothly (~20Hz + immediate on scene change)
        if (sceneChanged || now - lastUiSyncTs >= 50) {
          lastUiSyncTs = now;
          onTimeUpdateRef.current(nextT);
        }

        try {
          rafRef.current = requestAnimationFrame(tick);
        } catch {
          setRenderError('প্লেব্যাক টাইমার চালু করা যায়নি।');
          onPlaybackEndRef.current();
        }
      } catch {
        setRenderError('প্লেব্যাক চলাকালীন ত্রুটি হয়েছে।');
        onPlaybackEndRef.current();
        onRenderFailureRef.current?.();
      }
    };

    try {
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      setRenderError('প্লেব্যাক অ্যানিমেশন শুরু করা যায়নি।');
      onPlaybackEndRef.current();
    }

    return () => {
      cancelled = true;
      if (rafRef.current !== null) {
        try {
          cancelAnimationFrame(rafRef.current);
        } catch {
          // ignore
        }
        rafRef.current = null;
      }
      try {
        audioEngine.stopVoice();
        audioEngine.stopMusic();
      } catch {
        // ignore
      }
    };
  }, [isPlaying]);

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden rounded-xl bg-[#090B10] border border-[#232836] ${className}`}
    >
      <canvas
        ref={canvasRef}
        width={backingW}
        height={backingH}
        style={{
          aspectRatio: `${virtualW} / ${virtualH}`,
          maxHeight: '100%',
          maxWidth: '100%',
        }}
        className="block w-auto h-auto max-h-full max-w-full object-contain shadow-2xl"
      />
      {renderError && (
        <div className="absolute bottom-3 left-3 right-3 rounded-lg bg-rose-950/90 border border-rose-500/40 px-3 py-2 text-xs text-rose-200 text-center">
          {renderError}
        </div>
      )}
    </div>
  );
};

export interface ExportVideoResult {
  blob: Blob;
  ext: string;
  mimeType: string;
  sizeMB: string;
  durationSec: number;
  width: number;
  height: number;
  fps: number;
}

export async function exportProjectToVideo(params: {
  project: MotionProject;
  resolution: '720p' | '1080p';
  lowRamMode?: boolean;
  fps?: 24 | 30;
  subtitleEnabled: boolean;
  subtitleStyle: SubtitleStyle;
  srtCues?: SrtCue[];
  logoIntroEnabled: boolean;
  brandName: string;
  brandBadge: string;
  musicMood: MusicMood;
  signal?: AbortSignal;
  onProgress: (pct: number) => void;
}): Promise<ExportVideoResult> {
  const { project, resolution, lowRamMode = false, onProgress, signal } = params;
  const baseDim = getVirtualDimensions(project.size);

  // Cap effective resolution & DPR <= 1.5 for rock-solid RAM stability
  const effectiveRes = lowRamMode ? '720p' : resolution;
  const targetFps = lowRamMode ? 24 : (params.fps || 30);
  const baseScale = effectiveRes === '720p' ? 0.6667 : 1;
  const dprCapScale = Math.min(baseScale, 1.5);

  const outW = Math.max(360, Math.round((baseDim.width * dprCapScale) / 2) * 2);
  const outH = Math.max(360, Math.round((baseDim.height * dprCapScale) / 2) * 2);
  const renderScaleX = outW / baseDim.width;
  const renderScaleY = outH / baseDim.height;

  // Single reusable canvas (avoids double-canvas memory copy)
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(360, outW);
  canvas.height = Math.max(360, outH);
  if (canvas.width <= 0 || canvas.height <= 0) {
    throw new Error('ক্যানভাস মাপ সঠিক নয়।');
  }
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) {
    throw new Error('ক্যানভাস কনটেক্সট তৈরি করা যায়নি।');
  }

  const videoStream = canvas.captureStream(targetFps);
  const audioStream = audioEngine.getOrCreateExportStream();
  const combinedStream = new MediaStream([
    ...videoStream.getVideoTracks(),
    ...audioStream.getAudioTracks(),
  ]);

  const mimeCandidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const selectedMime =
    typeof MediaRecorder !== 'undefined'
      ? mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || ''
      : '';
  const ext = selectedMime.includes('mp4') ? 'mp4' : 'webm';

  const bitrate = lowRamMode
    ? 2_000_000
    : effectiveRes === '1080p'
      ? 4_500_000
      : 2_800_000;

  const recorderOptions: MediaRecorderOptions = selectedMime
    ? { mimeType: selectedMime, videoBitsPerSecond: bitrate }
    : { videoBitsPerSecond: bitrate };

  const recorder = new MediaRecorder(combinedStream, recorderOptions);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) {
      chunks.push(e.data);
    }
  };

  const totalDur = getTotalDuration(project);
  const frameIntervalMs = Math.round(1000 / targetFps);

  const cleanupAll = () => {
    try {
      audioEngine.stopVoice();
      audioEngine.stopMusic();
      audioEngine.cleanupExportStream();
    } catch {
      // ignore
    }
    try {
      videoStream.getTracks().forEach((tr) => tr.stop());
      combinedStream.getTracks().forEach((tr) => tr.stop());
    } catch {
      // ignore
    }
    try {
      canvas.width = 0;
      canvas.height = 0;
    } catch {
      // ignore
    }
  };

  return new Promise<ExportVideoResult>((resolve, reject) => {
    let timerId: number | null = null;
    let rafId: number | null = null;
    let stopped = false;

    const clearTimers = () => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const handleAbort = () => {
      if (stopped) return;
      stopped = true;
      clearTimers();
      try {
        if (recorder.state !== 'inactive') recorder.stop();
      } catch {
        // ignore
      }
      chunks.length = 0;
      cleanupAll();
      reject(new Error('এক্সপোর্ট বাতিল করা হয়েছে।'));
    };

    if (signal) {
      if (signal.aborted) {
        handleAbort();
        return;
      }
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    recorder.onerror = () => {
      if (stopped) return;
      stopped = true;
      clearTimers();
      chunks.length = 0;
      cleanupAll();
      reject(new Error('ভিডিও রেকর্ডার ত্রুটি হয়েছে। Low-RAM মোড দিয়ে চেষ্টা করুন।'));
    };

    recorder.onstop = () => {
      clearTimers();
      if (signal) signal.removeEventListener('abort', handleAbort);
      if (stopped) return;
      stopped = true;

      try {
        const finalMime = selectedMime || recorder.mimeType || 'video/webm';
        const blob = new Blob(chunks, { type: finalMime });
        chunks.length = 0; // Release chunk references immediately
        const sizeMB = (blob.size / (1024 * 1024)).toFixed(2);
        cleanupAll();
        resolve({
          blob,
          ext: finalMime.includes('mp4') ? 'mp4' : ext,
          mimeType: finalMime,
          sizeMB,
          durationSec: Number(totalDur.toFixed(1)),
          width: outW,
          height: outH,
          fps: targetFps,
        });
      } catch {
        chunks.length = 0;
        cleanupAll();
        reject(new Error('ভিডিও ফাইল তৈরি করতে মেমরি সমস্যা হয়েছে।'));
      }
    };

    // Start recorder with 500ms timeslice chunks so RAM stays flat
    recorder.start(500);
    try {
      audioEngine.startVoiceAt(0);
      const activeMood =
        params.musicMood !== 'off' ? params.musicMood : project.music?.mood || 'off';
      if (activeMood !== 'off') audioEngine.startMusic(activeMood);
    } catch {
      // continue export even if audio context fails
    }

    const startTime = performance.now();
    let lastSceneIdx = -1;

    const renderTick = () => {
      if (stopped) return;

      try {
        const t = (performance.now() - startTime) / 1000;

        if (t >= totalDur) {
          // Draw final frame cleanly before stopping recorder
          ctx.setTransform(renderScaleX, 0, 0, renderScaleY, 0, 0);
          renderProjectFrame(ctx, project, totalDur, {
            showSafeZone: false,
            subtitleEnabled: params.subtitleEnabled,
            subtitleStyle: params.subtitleStyle,
            srtCues: params.srtCues,
            logoIntroEnabled: params.logoIntroEnabled,
            brandName: params.brandName,
            brandBadge: params.brandBadge,
          });
          onProgress(100);

          // Small flush pause so MediaRecorder receives the final frame before stop
          timerId = window.setTimeout(() => {
            if (recorder.state !== 'inactive') {
              recorder.stop();
            }
          }, 120);
          return;
        }

        const { scene, index } = getSceneAtTime(project, t);
        if (index !== lastSceneIdx) {
          lastSceneIdx = index;
          if (scene.sfx && scene.sfx !== 'none') audioEngine.playSfx(scene.sfx);
        }

        ctx.setTransform(renderScaleX, 0, 0, renderScaleY, 0, 0);
        renderProjectFrame(ctx, project, t, {
          showSafeZone: false,
          subtitleEnabled: params.subtitleEnabled,
          subtitleStyle: params.subtitleStyle,
          srtCues: params.srtCues,
          logoIntroEnabled: params.logoIntroEnabled,
          brandName: params.brandName,
          brandBadge: params.brandBadge,
        });

        onProgress(Math.min(99, Math.round((t / totalDur) * 100)));

        // Pace export strictly at targetFps (24fps or 30fps) so GPU/CPU never saturates
        timerId = window.setTimeout(() => {
          try {
            rafId = requestAnimationFrame(renderTick);
          } catch {
            renderTick();
          }
        }, frameIntervalMs);
      } catch {
        stopped = true;
        clearTimers();
        chunks.length = 0;
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          // ignore
        }
        cleanupAll();
        reject(new Error('এক্সপোর্ট রেন্ডারিংয়ে সমস্যা হয়েছে।'));
      }
    };

    try {
      rafId = requestAnimationFrame(renderTick);
    } catch {
      timerId = window.setTimeout(renderTick, frameIntervalMs);
    }
  });
}
