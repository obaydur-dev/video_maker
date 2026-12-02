import { MusicMood, SfxName } from '../types/motion';
import { SrtCue } from './motionRenderer';

export interface PauseSyncResult {
  durations: number[];
  starts: number[];
  totalDuration: number;
  pausesSec: number[];
  waveformPeaks: number[];
}

class StudioAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private exportDest: MediaStreamAudioDestinationNode | null = null;

  private musicTimer: number | null = null;
  private currentMood: MusicMood = 'off';
  private musicStep = 0;

  private voiceBuffer: AudioBuffer | null = null;
  private voiceSource: AudioBufferSourceNode | null = null;
  private voiceStartCtxTime: number | null = null;
  private voiceStartOffset = 0;

  public sfxVolume = 0.7;
  public musicVolume = 0.25;
  public voiceVolume = 1.0;

  private ensureContext(): AudioContext | null {
    try {
      if (typeof window === 'undefined') return null;
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 1;
        this.masterGain.connect(this.ctx.destination);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.sfxVolume;
        this.sfxGain.connect(this.masterGain);

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = this.musicVolume;
        this.musicGain.connect(this.masterGain);

        this.voiceGain = this.ctx.createGain();
        this.voiceGain.gain.value = this.voiceVolume;
        this.voiceGain.connect(this.masterGain);
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    } catch {
      this.ctx = null;
      return null;
    }
  }

  public setVolumes(sfx: number, music: number, voice: number) {
    this.sfxVolume = sfx;
    this.musicVolume = music;
    this.voiceVolume = voice;
    try {
      if (this.sfxGain) this.sfxGain.gain.value = sfx;
      if (this.musicGain) this.musicGain.gain.value = music;
      if (this.voiceGain) this.voiceGain.gain.value = voice;
    } catch {
      // ignore blocked audio param changes
    }
  }

  public getOrCreateExportStream(): MediaStream {
    try {
      const ctx = this.ensureContext();
      if (!ctx) {
        return typeof MediaStream !== 'undefined' ? new MediaStream() : ({} as MediaStream);
      }
      if (!this.exportDest) {
        this.exportDest = ctx.createMediaStreamDestination();
        this.masterGain?.connect(this.exportDest);
      }
      return this.exportDest.stream;
    } catch {
      return typeof MediaStream !== 'undefined' ? new MediaStream() : ({} as MediaStream);
    }
  }

  public cleanupExportStream() {
    try {
      if (this.exportDest && this.masterGain) {
        try {
          this.masterGain.disconnect(this.exportDest);
        } catch {
          // already disconnected
        }
        try {
          this.exportDest.stream.getTracks().forEach((t) => {
            try {
              t.stop();
            } catch {
              // ignore
            }
          });
        } catch {
          // ignore
        }
        this.exportDest = null;
      }
    } catch {
      // ignore cleanup error
    }
  }

  public playSfx(name: SfxName) {
    if (!name || name === 'none') return;
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.sfxGain) return;
      const out = this.sfxGain;
      const now = ctx.currentTime;

    switch (name) {
      case 'pop': {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(320, now);
        osc.frequency.exponentialRampToValueAtTime(760, now + 0.08);
        g.gain.setValueAtTime(0.35, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.connect(g).connect(out);
        osc.start(now);
        osc.stop(now + 0.13);
        break;
      }

      case 'whoosh': {
        const bufferSize = ctx.sampleRate * 0.28;
        const buf = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(300, now);
        filter.frequency.exponentialRampToValueAtTime(1800, now + 0.16);
        filter.frequency.exponentialRampToValueAtTime(400, now + 0.27);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.01, now);
        g.gain.linearRampToValueAtTime(0.35, now + 0.12);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        src.connect(filter).connect(g).connect(out);
        src.start(now);
        break;
      }

      case 'chime': {
        [523.25, 659.25, 783.99].forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now + i * 0.06);
          g.gain.setValueAtTime(0.22, now + i * 0.06);
          g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.45);
          osc.connect(g).connect(out);
          osc.start(now + i * 0.06);
          osc.stop(now + i * 0.06 + 0.46);
        });
        break;
      }

      case 'strike': {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(75, now + 0.18);
        g.gain.setValueAtTime(0.32, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.connect(g).connect(out);
        osc.start(now);
        osc.stop(now + 0.23);
        break;
      }

      case 'ding': {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(987.77, now);
        g.gain.setValueAtTime(0.3, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
        osc.connect(g).connect(out);
        osc.start(now);
        osc.stop(now + 0.52);
        break;
      }

      case 'click': {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(1100, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.035);
        g.gain.setValueAtTime(0.22, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        osc.connect(g).connect(out);
        osc.start(now);
        osc.stop(now + 0.05);
        break;
      }

      case 'tick': {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(1500, now);
        g.gain.setValueAtTime(0.16, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
        osc.connect(g).connect(out);
        osc.start(now);
        osc.stop(now + 0.035);
        break;
      }

      case 'sparkle': {
        [880, 1174.66, 1396.91, 1760].forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, now + i * 0.045);
          g.gain.setValueAtTime(0.15, now + i * 0.045);
          g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.045 + 0.25);
          osc.connect(g).connect(out);
          osc.start(now + i * 0.045);
          osc.stop(now + i * 0.045 + 0.26);
        });
        break;
      }

      case 'thud': {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(135, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.16);
        g.gain.setValueAtTime(0.45, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
        osc.connect(g).connect(out);
        osc.start(now);
        osc.stop(now + 0.21);
        break;
      }

      case 'success': {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now + i * 0.075);
          g.gain.setValueAtTime(0.24, now + i * 0.075);
          g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.075 + 0.5);
          osc.connect(g).connect(out);
          osc.start(now + i * 0.075);
          osc.stop(now + i * 0.075 + 0.52);
        });
        break;
      }
    }
    } catch {
      // fail silently on blocked audio context
    }
  }

  public startMusic(mood: MusicMood) {
    try {
      this.stopMusic();
      this.currentMood = mood;
      if (mood === 'off') return;
      const ctx = this.ensureContext();
      if (!ctx || !this.musicGain) return;
      this.musicStep = 0;

      const scaleMap: Record<Exclude<MusicMood, 'off'>, number[]> = {
        happy: [261.63, 329.63, 392.0, 523.25, 392.0, 329.63],
        curious: [293.66, 349.23, 440.0, 523.25, 440.0, 349.23],
        dramatic: [220.0, 261.63, 329.63, 311.13, 261.63, 220.0],
        tech: [246.94, 369.99, 440.0, 493.88, 369.99, 293.66],
      };

      const intervalMs = mood === 'tech' ? 380 : mood === 'dramatic' ? 620 : 480;

      const tick = () => {
        try {
          if (!this.ctx || !this.musicGain || this.currentMood === 'off') return;
          const notes = scaleMap[this.currentMood];
          const freq = notes[this.musicStep % notes.length];
          this.musicStep++;
          const now = this.ctx.currentTime;

          const osc = this.ctx.createOscillator();
          const filter = this.ctx.createBiquadFilter();
          const g = this.ctx.createGain();
          osc.type = this.currentMood === 'tech' ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, now);
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(950, now);

          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.12, now + 0.08);
          g.gain.exponentialRampToValueAtTime(0.001, now + (intervalMs / 1000) * 1.4);

          osc.connect(filter).connect(g).connect(this.musicGain);
          osc.start(now);
          osc.stop(now + (intervalMs / 1000) * 1.5);
        } catch {
          // fail silently if audio tick fails
        }
      };

      tick();
      this.musicTimer = window.setInterval(tick, intervalMs);
    } catch {
      this.stopMusic();
    }
  }

  public stopMusic() {
    try {
      if (this.musicTimer !== null) {
        clearInterval(this.musicTimer);
        this.musicTimer = null;
      }
    } catch {
      this.musicTimer = null;
    }
    this.currentMood = 'off';
  }

  public async loadVoiceFile(file: File): Promise<AudioBuffer> {
    const ctx = this.ensureContext();
    if (!ctx) {
      throw new Error('অডিও কনটেক্সট চালু করা যায়নি।');
    }
    const arrayBuffer = await file.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    this.voiceBuffer = decoded;
    return decoded;
  }

  public async loadVoiceBlob(blob: Blob): Promise<AudioBuffer> {
    const ctx = this.ensureContext();
    if (!ctx) {
      throw new Error('অডিও কনটেক্সট চালু করা যায়নি।');
    }
    const arrayBuffer = await blob.arrayBuffer();
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    this.voiceBuffer = decoded;
    return decoded;
  }

  public getVoiceBuffer(): AudioBuffer | null {
    return this.voiceBuffer;
  }

  public clearVoice() {
    this.stopVoice();
    this.voiceBuffer = null;
  }

  public startVoiceAt(offsetSec: number) {
    this.stopVoice();
    if (!this.voiceBuffer) return;
    if (offsetSec >= this.voiceBuffer.duration) return;
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.voiceGain) return;
      const src = ctx.createBufferSource();
      src.buffer = this.voiceBuffer;
      src.connect(this.voiceGain);
      const safeOffset = Math.max(0, offsetSec);
      src.start(0, safeOffset);
      this.voiceSource = src;
      this.voiceStartCtxTime = ctx.currentTime;
      this.voiceStartOffset = safeOffset;
    } catch {
      this.voiceStartCtxTime = null;
    }
  }

  public getVoicePlaybackTime(): number | null {
    if (!this.voiceSource || this.voiceStartCtxTime === null || !this.ctx || !this.voiceBuffer) {
      return null;
    }
    const pos = this.voiceStartOffset + (this.ctx.currentTime - this.voiceStartCtxTime);
    if (pos < 0 || pos > this.voiceBuffer.duration) return null;
    return pos;
  }

  public stopVoice() {
    this.voiceStartCtxTime = null;
    if (this.voiceSource) {
      try {
        this.voiceSource.stop();
      } catch {
        // ignore if already stopped
      }
      try {
        this.voiceSource.disconnect();
      } catch {
        // ignore
      }
      this.voiceSource = null;
    }
  }

  public analyzePausesAndSync(
    buffer: AudioBuffer,
    sceneWordCounts: number[],
    sensitivityThreshold = 0.028
  ): PauseSyncResult {
    const channel = buffer.getChannelData(0);
    const sr = buffer.sampleRate;
    const windowSize = Math.floor(sr * 0.025); // 25ms frames
    const numFrames = Math.floor(channel.length / windowSize);

    const rms: number[] = [];
    let maxRms = 0.0001;
    for (let i = 0; i < numFrames; i++) {
      let sum = 0;
      const start = i * windowSize;
      for (let j = 0; j < windowSize; j++) {
        const s = channel[start + j];
        sum += s * s;
      }
      const val = Math.sqrt(sum / windowSize);
      rms.push(val);
      if (val > maxRms) maxRms = val;
    }

    // Downsample waveform for UI (160 bars)
    const bars = 160;
    const waveformPeaks: number[] = [];
    const stride = Math.max(1, Math.floor(rms.length / bars));
    for (let b = 0; b < bars; b++) {
      let peak = 0;
      for (let k = 0; k < stride; k++) {
        const idx = b * stride + k;
        if (idx < rms.length && rms[idx] > peak) peak = rms[idx];
      }
      waveformPeaks.push(Math.min(1, peak / maxRms));
    }

    // Detect pauses (> 220ms below threshold relative to maxRms)
    const absThresh = maxRms * sensitivityThreshold * 2.2;
    const minPauseFrames = 9; // ~225ms
    const pausesSec: number[] = [];
    let silentRun = 0;
    let silentStart = 0;

    for (let i = 0; i < rms.length; i++) {
      if (rms[i] < absThresh) {
        if (silentRun === 0) silentStart = i;
        silentRun++;
      } else {
        if (silentRun >= minPauseFrames) {
          const midFrame = silentStart + Math.floor(silentRun / 2);
          const sec = midFrame * 0.025;
          if (sec > 0.6 && sec < buffer.duration - 0.5) {
            pausesSec.push(Number(sec.toFixed(2)));
          }
        }
        silentRun = 0;
      }
    }

    // Map scene boundaries onto detected pauses using cumulative word weights
    const count = Math.max(1, sceneWordCounts.length);
    const totalWords = sceneWordCounts.reduce((a, b) => a + Math.max(2, b), 0);
    const starts: number[] = [0];
    const usedPauses = new Set<number>();

    let cumWords = 0;
    for (let i = 0; i < count - 1; i++) {
      cumWords += Math.max(2, sceneWordCounts[i]);
      const expectedTime = (cumWords / totalWords) * buffer.duration;
      const prevStart = starts[starts.length - 1];

      // Find nearest unused pause within +/- 35% window
      let bestPause = -1;
      let bestDist = Infinity;
      for (let p = 0; p < pausesSec.length; p++) {
        if (usedPauses.has(p)) continue;
        const cand = pausesSec[p];
        if (cand <= prevStart + 0.9) continue;
        if (cand >= buffer.duration - 0.8) continue;
        const dist = Math.abs(cand - expectedTime);
        if (dist < bestDist && dist < Math.max(2.2, buffer.duration / count)) {
          bestDist = dist;
          bestPause = p;
        }
      }

      if (bestPause !== -1) {
        usedPauses.add(bestPause);
        starts.push(pausesSec[bestPause]);
      } else {
        starts.push(Number(Math.max(prevStart + 1.0, expectedTime).toFixed(2)));
      }
    }

    const durations: number[] = [];
    for (let i = 0; i < count; i++) {
      const end = i < count - 1 ? starts[i + 1] : Number(buffer.duration.toFixed(2));
      durations.push(Number(Math.max(0.8, end - starts[i]).toFixed(2)));
    }

    return {
      durations,
      starts,
      totalDuration: Number(buffer.duration.toFixed(2)),
      pausesSec,
      waveformPeaks,
    };
  }
}

export const audioEngine = new StudioAudioEngine();

export function parseSrtContent(srtRaw: string): SrtCue[] {
  const blocks = srtRaw.trim().replace(/\r\n/g, '\n').split(/\n\n+/);
  const cues: SrtCue[] = [];

  const toSeconds = (ts: string) => {
    const m = ts.trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
    if (!m) return 0;
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
  };

  for (const blk of blocks) {
    const lines = blk.split('\n');
    const timeLineIdx = lines.findIndex((l) => l.includes('-->'));
    if (timeLineIdx === -1) continue;
    const [sStr, eStr] = lines[timeLineIdx].split('-->');
    const text = lines.slice(timeLineIdx + 1).join(' ').replace(/<[^>]+>/g, '').trim();
    if (text) {
      cues.push({
        start: toSeconds(sStr),
        end: toSeconds(eStr),
        text,
      });
    }
  }
  return cues;
}
