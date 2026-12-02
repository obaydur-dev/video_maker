import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ClipboardPaste,
  Copy,
  FileCode2,
  History,
  Layers,
  Maximize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { LOOK_THEMES } from '../data/looks';
import {
  compileScenePlanToProject,
  generateBuiltInScenePlan,
  generateStage1Prompt,
  generateStage2Prompt,
  getBudgetInfo,
  getTargetDurationSeconds,
  mergeMotionJsonParts,
  repairAndParseJson,
  repairAndParseScenePlan,
} from '../engine/jsonParser';
import { getTotalDuration } from '../engine/motionRenderer';
import { loadWizardDraft, saveWizardDraft } from '../engine/projectStorage';
import {
  AspectRatioSize,
  DurationPreset,
  InputMode,
  MotionProject,
  MusicMood,
  ScenePlan,
  StudioPreferences,
  SubtitleStyle,
} from '../types/motion';
import { CanvasStage } from './CanvasStage';

interface StudioWizardViewProps {
  activeProject: MotionProject;
  prefs: StudioPreferences;
  onUpdatePrefs: (next: StudioPreferences) => void;
  onLoadProject: (project: MotionProject, openEditor?: boolean) => void;
  onOpenEditor: () => void;
  onOpenHistory: () => void;
}

const DURATION_OPTIONS: { id: DurationPreset; label: string }[] = [
  { id: 'auto', label: 'Auto' },
  { id: '15s', label: '15s' },
  { id: '30s', label: '30s' },
  { id: '45s', label: '45s' },
  { id: '1m', label: '1m' },
  { id: '3m', label: '3m' },
  { id: '5m', label: '5m' },
  { id: '7m', label: '7m' },
  { id: '10m', label: '10m' },
  { id: '15m', label: '15m' },
  { id: 'custom', label: 'Custom' },
];

const ASPECT_OPTIONS: { id: AspectRatioSize; label: string; dim: string }[] = [
  { id: '9:16', label: '9:16 Reels/Shorts/TikTok', dim: '1080×1920' },
  { id: '1:1', label: '1:1 Square', dim: '1080×1080' },
  { id: '4:5', label: '4:5 Portrait', dim: '1080×1350' },
  { id: '16:9', label: '16:9 YouTube/Facebook', dim: '1920×1080' },
];

export const StudioWizardView: React.FC<StudioWizardViewProps> = ({
  activeProject,
  prefs,
  onUpdatePrefs,
  onLoadProject,
  onOpenEditor,
  onOpenHistory,
}) => {
  const wizardRef = useRef<HTMLDivElement | null>(null);
  const pasteSectionRef = useRef<HTMLDivElement | null>(null);

  const initialDraft = useMemo(() => {
    try {
      return loadWizardDraft();
    } catch {
      return null;
    }
  }, []);

  // Embedded Demo Preview playback state on Home screen
  const [previewPlaying, setPreviewPlaying] = useState(false);
  const [previewTime, setPreviewTime] = useState(0);
  const demoDuration = useMemo(() => getTotalDuration(activeProject), [activeProject]);

  const handleDemoTimeUpdate = useCallback((t: number) => setPreviewTime(t), []);
  const handleDemoPlaybackEnd = useCallback(() => setPreviewPlaying(false), []);

  // Quick Paste mode state
  const [showQuickPaste, setShowQuickPaste] = useState(false);
  const [quickJsonText, setQuickJsonText] = useState('');
  const [quickJsonFeedback, setQuickJsonFeedback] = useState<{
    ok: boolean;
    msg: string;
    notes: string[];
  } | null>(null);

  // Guided Wizard state (1 লেখা -> 2 Look -> 3 AI Prompt/JSON -> 4 ভিডিও) — restored from localStorage
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3>(initialDraft?.wizardStep ?? 1);
  const [inputMode, setInputMode] = useState<InputMode>(initialDraft?.inputMode ?? 'topic');
  const [inputText, setInputText] = useState(
    initialDraft?.inputText ?? 'ডিম আগে নাকি মুরগি আগে?'
  );
  const [durationPreset, setDurationPreset] = useState<DurationPreset>(
    initialDraft?.durationPreset ?? '45s'
  );
  const [customMinutes, setCustomMinutes] = useState<number>(initialDraft?.customMinutes ?? 4);
  const [aspectSize, setAspectSize] = useState<AspectRatioSize>(
    initialDraft?.aspectSize ?? '9:16'
  );

  // Step 2: Looks
  const [blendMode, setBlendMode] = useState(initialDraft?.blendMode ?? false);
  const [selectedLooks, setSelectedLooks] = useState<string[]>(
    Array.isArray(initialDraft?.selectedLooks) && initialDraft.selectedLooks.length > 0
      ? initialDraft.selectedLooks
      : ['eggshell-lab']
  );

  // Step 3: Stage 1 Scene Plan & Stage 2 JSON Merger
  const [aiStage, setAiStage] = useState<1 | 2>(initialDraft?.aiStage ?? 1);
  const [scenePlan, setScenePlan] = useState<ScenePlan | null>(
    initialDraft?.scenePlan &&
      Array.isArray(initialDraft.scenePlan.scenes) &&
      initialDraft.scenePlan.scenes.length > 0
      ? initialDraft.scenePlan
      : null
  );
  const [stage1RawJson, setStage1RawJson] = useState('');
  const [stage1Error, setStage1Error] = useState<string | null>(null);
  const [stage1Notes, setStage1Notes] = useState<string[]>([]);
  const [stage1AppliedMsg, setStage1AppliedMsg] = useState<string | null>(null);
  const [stage2RawJson, setStage2RawJson] = useState(initialDraft?.stage2RawJson ?? '');
  const [stage2Error, setStage2Error] = useState<string | null>(null);
  const [stage2Notes, setStage2Notes] = useState<string[]>([]);
  const [stage2StatusMsg, setStage2StatusMsg] = useState<string | null>(null);
  const [isProcessingStage2, setIsProcessingStage2] = useState(false);
  const [chunkParts, setChunkParts] = useState<string[]>(
    Array.isArray(initialDraft?.chunkParts) ? initialDraft.chunkParts : []
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const stage2TouchedRef = useRef(false);

  // Instant debounced auto-save for wizard draft (~300ms) without re-serializing huge pasted JSON strings
  const safeStage2ForDraft = stage2RawJson.length <= 20_000 ? stage2RawJson : '';
  useEffect(() => {
    const payload = {
      wizardStep,
      inputMode,
      inputText,
      durationPreset,
      customMinutes,
      aspectSize,
      blendMode,
      selectedLooks,
      aiStage,
      scenePlan,
      stage2RawJson: safeStage2ForDraft,
      chunkParts,
    };
    const timer = window.setTimeout(() => {
      saveWizardDraft(payload);
    }, 300);

    const flush = () => saveWizardDraft(payload);
    window.addEventListener('visibilitychange', flush);
    window.addEventListener('pagehide', flush);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('visibilitychange', flush);
      window.removeEventListener('pagehide', flush);
    };
  }, [
    wizardStep,
    inputMode,
    inputText,
    durationPreset,
    customMinutes,
    aspectSize,
    blendMode,
    selectedLooks,
    aiStage,
    scenePlan,
    safeStage2ForDraft,
    chunkParts,
  ]);

  const targetSec = useMemo(
    () => getTargetDurationSeconds(durationPreset, customMinutes, inputText),
    [durationPreset, customMinutes, inputText]
  );
  const budget = useMemo(() => getBudgetInfo(targetSec), [targetSec]);

  const stage1Prompt = useMemo(
    () =>
      generateStage1Prompt({
        inputMode,
        inputText,
        size: aspectSize,
        targetSec,
        selectedLooks,
      }),
    [inputMode, inputText, aspectSize, targetSec, selectedLooks]
  );

  const activePlan = useMemo(
    () =>
      scenePlan && Array.isArray(scenePlan.scenes) && scenePlan.scenes.length > 0
        ? scenePlan
        : generateBuiltInScenePlan({
            inputMode,
            inputText,
            size: aspectSize,
            targetSec,
            look: selectedLooks[0] || 'eggshell-lab',
          }),
    [scenePlan, inputMode, inputText, aspectSize, targetSec, selectedLooks]
  );

  const activePlanTotalSec = useMemo(
    () =>
      Number(
        (Array.isArray(activePlan?.scenes) ? activePlan.scenes : [])
          .reduce(
            (acc, s) =>
              acc + Math.max(0.5, typeof s?.dur === 'number' && Number.isFinite(s.dur) ? s.dur : 3),
            0
          )
          .toFixed(1)
      ),
    [activePlan]
  );

  const stage2Prompt = useMemo(
    () => generateStage2Prompt(activePlan, selectedLooks, prefs.musicMood),
    [activePlan, selectedLooks, prefs.musicMood]
  );

  const copyText = (id: string, text: string) => {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handleToggleLook = (lookId: string) => {
    if (!blendMode) {
      setSelectedLooks([lookId]);
      return;
    }
    setSelectedLooks((prev) => {
      if (prev.includes(lookId)) {
        return prev.length > 1 ? prev.filter((id) => id !== lookId) : prev;
      }
      return [...prev, lookId];
    });
  };

  // Non-blocking debounced validation for Quick Paste ("শুধু Paste")
  const handleQuickJsonChange = (val: string) => {
    setQuickJsonText(val);
    if (!val.trim()) {
      setQuickJsonFeedback(null);
      return;
    }
    if (val.length > 25_000) {
      setQuickJsonFeedback({ ok: false, msg: 'JSON যাচাই করা হচ্ছে...', notes: [] });
    }
  };

  useEffect(() => {
    if (!quickJsonText.trim()) return;
    const timer = window.setTimeout(() => {
      const runParse = () => {
        const res = repairAndParseJson(quickJsonText);
        if (res.ok && res.data) {
          setQuickJsonFeedback({
            ok: true,
            msg: `সফল! "${res.data.title}" (${res.data.scenes.length} দৃশ্য) পাওয়া গেছে।`,
            notes: res.repairedNotes,
          });
        } else {
          setQuickJsonFeedback({
            ok: false,
            msg: res.error || 'অবৈধ JSON',
            notes: res.repairedNotes,
          });
        }
      };
      if (quickJsonText.length > 25_000) {
        window.setTimeout(runParse, 0);
      } else {
        runParse();
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [quickJsonText]);

  const handleQuickPasteOpen = () => {
    setQuickJsonFeedback({ ok: true, msg: 'JSON লোড হচ্ছে...', notes: [] });
    window.setTimeout(() => {
      const res = repairAndParseJson(quickJsonText);
      if (res.ok && res.data) {
        onLoadProject(res.data, true);
      } else {
        setQuickJsonFeedback({
          ok: false,
          msg: res.error || 'অবৈধ JSON',
          notes: res.repairedNotes,
        });
      }
    }, 0);
  };

  // Non-blocking Stage 2 input handler: stores text immediately with ZERO synchronous parsing
  const handleStage2PasteChange = (val: string) => {
    stage2TouchedRef.current = true;
    setStage2RawJson(val);
    setStage2Error(null);
    setStage2Notes([]);
    if (!val.trim()) {
      setStage2StatusMsg(null);
      setIsProcessingStage2(false);
      return;
    }
    if (val.length > 25_000) {
      setStage2StatusMsg('JSON যাচাই ও লোড হচ্ছে...');
    } else {
      setStage2StatusMsg('JSON যাচাই করা হচ্ছে...');
    }
  };

  // Debounced (~300ms) async Stage 2 parse + safe auto-apply only when valid
  useEffect(() => {
    if (!stage2TouchedRef.current) return;
    const raw = stage2RawJson;
    if (!raw.trim()) return;

    let cancelled = false;
    const debounceId = window.setTimeout(() => {
      const executeParse = () => {
        if (cancelled) return;
        const res = repairAndParseJson(raw);
        if (cancelled) return;

        if (res.ok && res.data) {
          setStage2Notes(res.repairedNotes);
          setStage2Error(null);
          if (chunkParts.length === 0) {
            setStage2StatusMsg(
              `বৈধ JSON (${res.data.scenes.length}টি দৃশ্য) প্রস্তুত — ভিডিও লোড হচ্ছে...`
            );
            setIsProcessingStage2(true);
            // Yield a frame so browser repaints status cleanly without ever freezing
            window.setTimeout(() => {
              if (!cancelled) {
                setIsProcessingStage2(false);
                onLoadProject(res.data!, true);
              }
            }, 30);
          } else {
            setStage2StatusMsg(
              `Part যাচাই সম্পন্ন (${res.data.scenes.length}টি দৃশ্য)। "+ Part যোগ করুন" বা "Merge" ক্লিক করুন।`
            );
          }
        } else {
          setStage2StatusMsg(null);
          setStage2Error(res.error || 'JSON ফরম্যাট সঠিক নয়');
        }
      };

      if (raw.length > 25_000) {
        setIsProcessingStage2(true);
        try {
          requestAnimationFrame(() => {
            window.setTimeout(executeParse, 0);
          });
        } catch {
          window.setTimeout(executeParse, 0);
        }
      } else {
        executeParse();
      }
    }, 320);

    return () => {
      cancelled = true;
      clearTimeout(debounceId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage2RawJson, chunkParts.length]);

  const handleApplyStage2Json = () => {
    if (!stage2RawJson.trim() || isProcessingStage2) return;
    setStage2Error(null);
    setStage2StatusMsg('JSON যাচাই ও লোড হচ্ছে...');
    setIsProcessingStage2(true);

    const run = () => {
      window.setTimeout(() => {
        const res = repairAndParseJson(stage2RawJson);
        setIsProcessingStage2(false);
        if (res.ok && res.data) {
          setStage2Notes(res.repairedNotes);
          setStage2StatusMsg(`সফল! ${res.data.scenes.length}টি দৃশ্য লোড হয়েছে।`);
          onLoadProject(res.data, true);
        } else {
          setStage2StatusMsg(null);
          setStage2Error(res.error || 'JSON ফরম্যাট সঠিক নয়');
        }
      }, 0);
    };

    try {
      requestAnimationFrame(run);
    } catch {
      run();
    }
  };

  const handleAddChunkPart = () => {
    if (!stage2RawJson.trim()) return;
    setIsProcessingStage2(true);
    setStage2StatusMsg('Part যাচাই হচ্ছে...');
    window.setTimeout(() => {
      const res = repairAndParseJson(stage2RawJson);
      setIsProcessingStage2(false);
      setStage2StatusMsg(null);
      if (!res.ok) {
        setStage2Error(res.error || 'এই Part-এ JSON ত্রুটি আছে');
        return;
      }
      stage2TouchedRef.current = false;
      setChunkParts((prev) => [...prev, stage2RawJson]);
      setStage2RawJson('');
      setStage2Error(null);
    }, 0);
  };

  const handleMergeAndLaunch = () => {
    const allParts = stage2RawJson.trim() ? [...chunkParts, stage2RawJson] : chunkParts;
    if (allParts.length === 0) return;
    setIsProcessingStage2(true);
    setStage2StatusMsg('সব Part মার্জ ও লোড হচ্ছে...');
    const run = () => {
      window.setTimeout(() => {
        const merged = mergeMotionJsonParts(allParts);
        setIsProcessingStage2(false);
        if (!merged.ok || !merged.project) {
          setStage2StatusMsg(null);
          setStage2Error(merged.error || 'Part মার্জ করা যায়নি');
          return;
        }
        onLoadProject(merged.project, true);
      }, 0);
    };

    try {
      requestAnimationFrame(run);
    } catch {
      run();
    }
  };

  const handleBuildBuiltInPlan = () => {
    const generated = generateBuiltInScenePlan({
      inputMode,
      inputText,
      size: aspectSize,
      targetSec,
      look: selectedLooks[0] || 'eggshell-lab',
    });
    setScenePlan(generated);
    setStage1AppliedMsg(null);
    setStage1Error(null);
  };

  const applyParsedStage1Plan = (raw: string) => {
    const res = repairAndParseScenePlan(raw, {
      title: inputText.trim().slice(0, 48) || 'নতুন Scene Plan',
      size: aspectSize,
      look: selectedLooks[0] || 'eggshell-lab',
    });
    if (res.ok && res.data) {
      setScenePlan(res.data);
      setStage1Notes(res.repairedNotes);
      setStage1Error(null);
      setStage1AppliedMsg(
        `সফল! ${res.data.scenes.length}টি দৃশ্য লোড হয়েছে (মোট ${res.totalDurationSec ?? 0} সে.) — Stage 2 Prompt আপডেট হয়েছে।`
      );
      if (res.data.size && res.data.size !== aspectSize) {
        setAspectSize(res.data.size);
      }
      if (res.data.look && !selectedLooks.includes(res.data.look)) {
        setSelectedLooks([res.data.look]);
      }
      return true;
    }
    setStage1Notes(res.repairedNotes);
    setStage1AppliedMsg(null);
    setStage1Error(res.error || 'Scene Plan JSON সঠিক নয়');
    return false;
  };

  const handleStage1PasteChange = (val: string) => {
    setStage1RawJson(val);
    setStage1Error(null);
    setStage1Notes([]);
    setStage1AppliedMsg(null);
  };

  // Debounced Stage 1 auto-detect so large Scene Plan pastes never block typing
  useEffect(() => {
    const trimmed = stage1RawJson.trim();
    if (!trimmed || (!trimmed.includes('{') && !trimmed.includes('['))) return;
    const timer = window.setTimeout(() => {
      applyParsedStage1Plan(stage1RawJson);
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage1RawJson]);

  const handleApplyStage1Json = () => {
    applyParsedStage1Plan(stage1RawJson);
  };

  const handleInstantCompileProject = () => {
    const compiled = compileScenePlanToProject(
      activePlan,
      selectedLooks,
      prefs.musicMood,
      {
        enabled: prefs.logoIntroEnabled,
        brandName: prefs.brandName,
        brandBadge: prefs.brandBadge,
      }
    );
    onLoadProject(compiled, true);
  };

  return (
    <div className="mx-auto max-w-[1360px] px-6 py-8 space-y-10">
      {/* Hero Split: Quick Modes + Live Playable Sample Stage */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-between bg-[#181B24] border border-[#232836] rounded-2xl p-7 space-y-6">
          <div className="space-y-4">
            <div className="flex items-center gap-2.5 text-xs font-medium text-[#F5A623]">
              <span>2D/2.5D ভেক্টর মোশন ও এক্সপ্লেইনার স্টুডিও</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#10B981]">৬০fps ক্যানভাস ইঞ্জিন</span>
            </div>

            <h1 className="text-3xl md:text-4xl font-extrabold text-white leading-tight text-balance">
              বাংলা স্ক্রিপ্ট থেকে <span className="text-[#F5A623]">ক্লে-ভেক্টর</span> মোশন ভিডিও বানান মিনিটেই
            </h1>

            <p className="text-sm md:text-base text-slate-300 leading-relaxed max-w-xl">
              যেকোনো বিষয়, নিজের লেখা বা এক লাইনের আইডিয়া দিয়ে ৩৭ সেকেন্ড থেকে ১৫+ মিনিটের এক্সপ্লেইনার তৈরি করুন। সাথে থাকছে অটো ভয়েস পজ-সিঙ্ক, Web Audio SFX এবং ৫-প্ল্যাটফর্ম ভাইরাল SEO প্যাক।
            </p>
          </div>

          {/* Quick Mode Action Buttons */}
          <div className="space-y-4 pt-2">
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={() => {
                  setWizardStep(1);
                  wizardRef.current?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#F5A623] text-[#0F1117] font-bold text-sm hover:bg-[#FBBF24] transition-colors whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>নতুন ভিডিও বানান (+)</span>
              </button>

              <button
                onClick={() => {
                  setShowQuickPaste((v) => !v);
                  setTimeout(() => pasteSectionRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
                }}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-[#222734] text-slate-100 border border-[#31384B] font-semibold text-sm hover:bg-[#2A3142] transition-colors whitespace-nowrap shrink-0"
              >
                <ClipboardPaste className="w-4 h-4 text-[#F5A623]" />
                <span>শুধু Paste (সরাসরি JSON)</span>
              </button>

              <button
                onClick={onOpenHistory}
                className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-[#0F1117] text-slate-200 border border-[#232836] font-medium text-sm hover:border-[#F5A623]/60 transition-colors whitespace-nowrap shrink-0"
              >
                <History className="w-4 h-4 text-[#10B981]" />
                <span>প্রজেক্ট হিস্ট্রি</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400 pt-2 border-t border-[#232836]">
              <span>১. লেখা ও সময়</span>
              <span aria-hidden="true">→</span>
              <span>২. Look থিম</span>
              <span aria-hidden="true">→</span>
              <span>৩. AI Prompt / JSON</span>
              <span aria-hidden="true">→</span>
              <span>৪. ভিডিও এডিট ও এক্সপোর্ট</span>
            </div>
          </div>
        </div>

        {/* Right: Immediate Playable Pre-loaded Demo Stage */}
        <div className="lg:col-span-6 flex flex-col justify-between bg-[#181B24] border border-[#232836] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-[#10B981] font-medium">প্রি-লোডেড ডেমো প্রজেক্ট · প্লে করে দেখুন</p>
              <h2 className="text-lg font-bold text-white truncate">{activeProject.title}</h2>
            </div>
            <button
              onClick={onOpenEditor}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#222734] hover:bg-[#2C3344] text-xs font-semibold text-[#F5A623] border border-[#31384B] transition-colors whitespace-nowrap shrink-0"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>পূর্ণ এডিটরে খুলুন</span>
            </button>
          </div>

          <CanvasStage
            project={activeProject}
            currentTime={previewTime}
            isPlaying={previewPlaying}
            onTimeUpdate={handleDemoTimeUpdate}
            onPlaybackEnd={handleDemoPlaybackEnd}
            subtitleEnabled={prefs.subtitleEnabled}
            subtitleStyle={prefs.subtitleStyle}
            logoIntroEnabled={prefs.logoIntroEnabled}
            brandName={prefs.brandName}
            brandBadge={prefs.brandBadge}
            musicMood={prefs.musicMood}
            className="w-full h-[300px] sm:h-[330px]"
          />

          <div className="flex items-center gap-4">
            <button
              onClick={() => {
                if (!previewPlaying && previewTime >= demoDuration - 0.05) {
                  setPreviewTime(0);
                }
                setPreviewPlaying((p) => !p);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#F5A623] text-[#0F1117] text-xs font-bold hover:bg-[#FBBF24] transition-colors whitespace-nowrap shrink-0"
            >
              {previewPlaying ? (
                <Pause className="w-4 h-4" />
              ) : previewTime >= demoDuration - 0.05 ? (
                <RotateCcw className="w-4 h-4" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              <span>
                {previewPlaying
                  ? 'থামান'
                  : previewTime >= demoDuration - 0.05
                    ? 'Replay'
                    : 'ডেমো চালান'}
              </span>
            </button>

            <input
              type="range"
              min={0}
              max={demoDuration}
              step={0.05}
              value={previewTime}
              onChange={(e) => {
                setPreviewPlaying(false);
                setPreviewTime(Number(e.target.value));
              }}
              aria-label="Demo timeline scrubber"
              className="flex-1 accent-[#F5A623] cursor-pointer"
            />

            <span className="text-xs font-mono tabular-nums text-slate-300 shrink-0">
              {previewTime.toFixed(1)}s / {demoDuration.toFixed(1)}s
            </span>
          </div>
        </div>
      </section>

      {/* Quick Paste Panel ("শুধু Paste") */}
      {showQuickPaste && (
        <section
          ref={pasteSectionRef}
          className="bg-[#181B24] border border-[#F5A623]/40 rounded-2xl p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-white">শুধু Paste — সরাসরি LLM JSON দিয়ে ভিডিও খুলুন</h2>
              <p className="text-xs text-slate-400">
                Claude বা Gemini থেকে পাওয়া `bm: "free", spec: 4` JSON এখানে পেস্ট করলে অটো-রিপেয়ার হয়ে ভিডিও স্টেজে চালু হবে।
              </p>
            </div>
            <button
              onClick={() => setShowQuickPaste(false)}
              className="text-xs text-slate-400 hover:text-white px-3 py-1.5 rounded-lg bg-[#222734]"
            >
              বন্ধ করুন
            </button>
          </div>

          <textarea
            value={quickJsonText}
            onChange={(e) => handleQuickJsonChange(e.target.value)}
            rows={7}
            placeholder='{"bm": "free", "spec": 4, "title": "...", "scenes": [...]}'
            className="w-full rounded-xl bg-[#0F1117] border border-[#232836] focus:border-[#F5A623] focus:outline-none p-4 text-xs font-mono text-slate-200"
          />

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="text-xs">
              {quickJsonFeedback && (
                <span className={quickJsonFeedback.ok ? 'text-[#10B981]' : 'text-rose-400'}>
                  {quickJsonFeedback.msg}
                  {quickJsonFeedback.notes.length > 0 && ` (${quickJsonFeedback.notes.join(', ')})`}
                </span>
              )}
            </div>
            <button
              disabled={!quickJsonFeedback?.ok}
              onClick={handleQuickPasteOpen}
              className="px-5 py-2.5 rounded-xl bg-[#10B981] disabled:bg-[#232836] disabled:text-slate-500 text-[#0F1117] font-bold text-sm transition-colors whitespace-nowrap shrink-0"
            >
              ভিডিও স্টেজে খুলুন →
            </button>
          </div>
        </section>
      )}

      {/* Guided 4-Step Wizard */}
      <section ref={wizardRef} className="bg-[#181B24] border border-[#232836] rounded-2xl p-6 md:p-8 space-y-8">
        {/* Step Navigation Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-[#232836] pb-6">
          <div>
            <h2 className="text-xl font-bold text-white">গাইডেড ভিডিও উইজার্ড</h2>
            <p className="text-xs text-slate-400 mt-1">
              ধাপ অনুসরণ করে স্ক্রিপ্ট, Look থিম এবং অ্যানিমেশন JSON প্রস্তুত করুন
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#0F1117] border border-[#232836] rounded-xl">
            {[
              { step: 1 as const, label: '১. লেখা ও সেটিংস' },
              { step: 2 as const, label: '২. Look থিম' },
              { step: 3 as const, label: '৩. AI Prompt / JSON' },
            ].map((item) => (
              <button
                key={item.step}
                onClick={() => setWizardStep(item.step)}
                className={`px-4 py-2 rounded-lg text-xs md:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  wizardStep === item.step
                    ? 'bg-[#F5A623] text-[#0F1117]'
                    : 'text-slate-300 hover:text-white hover:bg-[#1E222D]'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              onClick={onOpenEditor}
              className="px-4 py-2 rounded-lg text-xs md:text-sm font-semibold text-[#10B981] hover:bg-[#1E222D] transition-colors whitespace-nowrap shrink-0"
            >
              ৪. ভিডিও স্টেজ →
            </button>
          </div>
        </div>

        {/* STEP 1: লেখা, সময়, মাপ ও অপশন */}
        {wizardStep === 1 && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-7 space-y-6">
              {/* Input Mode */}
              <div className="space-y-2.5">
                <label className="text-sm font-semibold text-slate-200 block">
                  কী দিয়ে ভিডিও বানাবেন?
                </label>
                <div className="grid grid-cols-3 gap-2 p-1 bg-[#0F1117] border border-[#232836] rounded-xl">
                  {[
                    { id: 'topic' as const, label: 'বিষয় (Topic)' },
                    { id: 'script' as const, label: 'নিজের লেখা (Verbatim)' },
                    { id: 'oneline' as const, label: 'এক লাইন (Hook)' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      onClick={() => setInputMode(m.id)}
                      className={`py-2.5 px-3 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap ${
                        inputMode === m.id
                          ? 'bg-[#F5A623] text-[#0F1117] font-bold'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                <textarea
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  rows={inputMode === 'script' ? 6 : 3}
                  placeholder={
                    inputMode === 'topic'
                      ? 'যেমন: ব্ল্যাক হোল কীভাবে কাজ করে? বা টাকা কেন নিজের জন্য খাটাতে হয়?'
                      : inputMode === 'script'
                        ? 'আপনার সম্পূর্ণ বাংলা স্ক্রিপ্ট এখানে পেস্ট করুন — ভয়েসওভার লাইন হুবহু রাখা হবে...'
                        : 'যেমন: ডিম আগে নাকি মুরগি আগে?'
                  }
                  className="w-full rounded-xl bg-[#0F1117] border border-[#232836] focus:border-[#F5A623] focus:outline-none p-4 text-sm text-slate-100 leading-relaxed"
                />
              </div>

              {/* Duration Presets */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-sm font-semibold text-slate-200">কত লম্বা?</label>
                  <div className="text-xs text-slate-400 tabular-nums">
                    টার্গেট দৃশ্য: <span className="text-[#F5A623] font-semibold">{budget.sceneCount}টি</span>
                    <span className="mx-2">·</span>
                    শব্দ বাজেট: <span className="text-[#10B981] font-semibold">~{budget.wordBudget} বাংলা শব্দ</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {DURATION_OPTIONS.map((d) => (
                    <button
                      key={d.id}
                      onClick={() => setDurationPreset(d.id)}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                        durationPreset === d.id
                          ? 'bg-[#F5A623] text-[#0F1117] border-[#F5A623]'
                          : 'bg-[#0F1117] text-slate-300 border-[#232836] hover:border-slate-500'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
                {durationPreset === 'custom' && (
                  <div className="flex items-center gap-3 pt-1">
                    <label className="text-xs text-slate-300">কাস্টম মিনিট:</label>
                    <input
                      type="number"
                      min={0.5}
                      max={60}
                      step={0.5}
                      value={customMinutes}
                      onChange={(e) => setCustomMinutes(Number(e.target.value))}
                      className="w-28 rounded-lg bg-[#0F1117] border border-[#232836] px-3 py-1.5 text-sm text-white tabular-nums"
                    />
                    <span className="text-xs text-slate-400 tabular-nums">({targetSec} সেকেন্ড)</span>
                  </div>
                )}
              </div>

              {/* Aspect Ratio */}
              <div className="space-y-2.5">
                <label className="text-sm font-semibold text-slate-200 block">মাপ (Aspect Ratio)</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {ASPECT_OPTIONS.map((ar) => (
                    <button
                      key={ar.id}
                      onClick={() => setAspectSize(ar.id)}
                      className={`flex items-center justify-between px-4 py-3 rounded-xl border text-left transition-colors ${
                        aspectSize === ar.id
                          ? 'bg-[#F5A623]/12 border-[#F5A623] text-white'
                          : 'bg-[#0F1117] border-[#232836] text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span className="text-sm font-semibold">{ar.label}</span>
                      <span className="text-xs font-mono tabular-nums text-slate-400">{ar.dim}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Optional Panel Toggles (remembered in localStorage) */}
            <div className="lg:col-span-5 bg-[#0F1117] border border-[#232836] rounded-xl p-5 space-y-5 h-fit">
              <div className="border-b border-[#232836] pb-3">
                <h3 className="text-base font-bold text-white">অতিরিক্ত স্টুডিও সেটিংস</h3>
                <p className="text-xs text-slate-400">আপনার পছন্দ স্বয়ংক্রিয়ভাবে ব্রাউজারে সেভ থাকে</p>
              </div>

              <div className="space-y-4">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-sm font-medium text-slate-200">আগে scene plan</p>
                    <p className="text-xs text-slate-400">আগে ভিজ্যুয়াল বিট প্ল্যান দেখে তারপর Full JSON</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={prefs.planFirst}
                    onChange={(e) => onUpdatePrefs({ ...prefs, planFirst: e.target.checked })}
                    className="w-5 h-5 accent-[#F5A623] rounded"
                  />
                </label>

                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <div>
                    <p className="text-sm font-medium text-slate-200">পরে নিজের voice দেব</p>
                    <p className="text-xs text-slate-400">প্রতিটি দৃশ্যে নিখুঁত voiceText ও Copy বাটন</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={prefs.ownVoiceLater}
                    onChange={(e) => onUpdatePrefs({ ...prefs, ownVoiceLater: e.target.checked })}
                    className="w-5 h-5 accent-[#F5A623] rounded"
                  />
                </label>

                <div className="space-y-2 pt-2 border-t border-[#232836]">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <p className="text-sm font-medium text-slate-200">Subtitle</p>
                      <p className="text-xs text-slate-400">ভিডিওর নিচে বাংলা সাবটাইটেল দেখান</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={prefs.subtitleEnabled}
                      onChange={(e) => onUpdatePrefs({ ...prefs, subtitleEnabled: e.target.checked })}
                      className="w-5 h-5 accent-[#F5A623] rounded"
                    />
                  </label>
                  {prefs.subtitleEnabled && (
                    <div className="grid grid-cols-3 gap-1.5 pt-1">
                      {[
                        { id: 'word_highlight' as SubtitleStyle, label: 'Word Highlight' },
                        { id: 'typewriter' as SubtitleStyle, label: 'Typewriter' },
                        { id: 'clean_bar' as SubtitleStyle, label: 'Clean Bar' },
                      ].map((st) => (
                        <button
                          key={st.id}
                          onClick={() => onUpdatePrefs({ ...prefs, subtitleStyle: st.id })}
                          className={`py-1.5 px-2 rounded-lg text-xs font-medium transition-colors ${
                            prefs.subtitleStyle === st.id
                              ? 'bg-[#F5A623] text-[#0F1117] font-semibold'
                              : 'bg-[#181B24] text-slate-300 border border-[#232836]'
                          }`}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-[#232836]">
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <div>
                      <p className="text-sm font-medium text-slate-200">Logo Intro / Outro</p>
                      <p className="text-xs text-slate-400">কর্নারে চ্যানেলের নাম ও ব্যাজ</p>
                    </div>
                    <input
                      type="checkbox"
                      checked={prefs.logoIntroEnabled}
                      onChange={(e) => onUpdatePrefs({ ...prefs, logoIntroEnabled: e.target.checked })}
                      className="w-5 h-5 accent-[#F5A623] rounded"
                    />
                  </label>
                  {prefs.logoIntroEnabled && (
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={prefs.brandName}
                        onChange={(e) => onUpdatePrefs({ ...prefs, brandName: e.target.value })}
                        placeholder="চ্যানেলের নাম"
                        className="rounded-lg bg-[#181B24] border border-[#232836] px-3 py-1.5 text-xs text-white"
                      />
                      <input
                        type="text"
                        value={prefs.brandBadge}
                        onChange={(e) => onUpdatePrefs({ ...prefs, brandBadge: e.target.value })}
                        placeholder="ব্যাজ (যেমন: বিজ্ঞান)"
                        className="rounded-lg bg-[#181B24] border border-[#232836] px-3 py-1.5 text-xs text-white"
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-2 pt-2 border-t border-[#232836]">
                  <label className="text-sm font-medium text-slate-200 block">
                    Background Music Mood
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'happy', label: 'Happy' },
                        { id: 'curious', label: 'Curious' },
                        { id: 'dramatic', label: 'Dramatic' },
                        { id: 'tech', label: 'Tech' },
                        { id: 'off', label: 'Off' },
                      ] as { id: MusicMood; label: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        onClick={() => onUpdatePrefs({ ...prefs, musicMood: m.id })}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                          prefs.musicMood === m.id
                            ? 'bg-[#10B981] text-[#0F1117] font-bold'
                            : 'bg-[#181B24] text-slate-300 border border-[#232836]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <button
                onClick={() => setWizardStep(2)}
                className="w-full py-3 rounded-xl bg-[#F5A623] text-[#0F1117] font-bold text-sm hover:bg-[#FBBF24] transition-colors"
              >
                পরবর্তী ধাপ: Look থিম বাছাই করুন →
              </button>
            </div>
          </div>
        )}

        {/* STEP 2: 20+ CURATED VISUAL THEMES */}
        {wizardStep === 2 && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-white">ভিজ্যুয়াল থিম (Look Engine — ২১টি কিউরেটেড লুক)</h3>
                <p className="text-xs text-slate-400">
                  একটি লুক লক করুন অথবা Blend মোড চালু করে একাধিক লুক দৃশ্য অনুযায়ী মিক্স করুন
                </p>
              </div>

              <div className="flex items-center gap-3">
                <button
                  onClick={() => {
                    const next = !blendMode;
                    setBlendMode(next);
                    if (!next && selectedLooks.length > 1) setSelectedLooks([selectedLooks[0]]);
                  }}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                    blendMode
                      ? 'bg-[#10B981]/15 border-[#10B981] text-[#10B981]'
                      : 'bg-[#0F1117] border-[#232836] text-slate-300'
                  }`}
                >
                  <Layers className="w-4 h-4" />
                  <span>{blendMode ? 'Multi-Look Blend চালু' : 'Single Look লক'}</span>
                </button>
                <button
                  onClick={() => {
                    if (prefs.planFirst) {
                      handleBuildBuiltInPlan();
                      setAiStage(1);
                    } else {
                      setAiStage(2);
                    }
                    setWizardStep(3);
                  }}
                  className="px-5 py-2 rounded-lg bg-[#F5A623] text-[#0F1117] text-xs font-bold hover:bg-[#FBBF24] transition-colors"
                >
                  পরবর্তী ধাপ: AI Prompt / JSON →
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
              {LOOK_THEMES.map((look) => {
                const isSelected = selectedLooks.includes(look.id);
                return (
                  <button
                    key={look.id}
                    onClick={() => handleToggleLook(look.id)}
                    className={`group rounded-xl p-3.5 text-left border transition-all ${
                      isSelected
                        ? 'border-[#F5A623] bg-[#F5A623]/10 ring-1 ring-[#F5A623]'
                        : 'border-[#232836] bg-[#0F1117] hover:border-slate-500'
                    }`}
                  >
                    {/* Theme Canvas Swatch Preview */}
                    <div
                      className="h-16 rounded-lg mb-3 p-2.5 flex flex-col justify-between border border-black/10"
                      style={{ background: `linear-gradient(135deg, ${look.bg}, ${look.bg2})` }}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className="text-[11px] font-bold truncate"
                          style={{ color: look.textPrimary }}
                        >
                          অ আ ক
                        </span>
                        <div className="flex items-center gap-1">
                          <span className="w-2.5 h-2.5 rounded-full" style={{ background: look.accent }} />
                          <span className="w-2.5 h-2.5 rounded-full" style={{ background: look.accent2 }} />
                        </div>
                      </div>
                      <div
                        className="h-2 w-12 rounded-full"
                        style={{ background: look.accent }}
                      />
                    </div>

                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-white truncate">{look.name}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 text-[#F5A623] shrink-0" />}
                    </div>
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">{look.bnLabel}</p>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* STEP 3: TWO-STAGE AI PROMPT GENERATOR & SMART PARSER / MERGER */}
        {wizardStep === 3 && (
          <div className="space-y-6">
            {/* Stage Switcher */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#232836] pb-4">
              <div className="flex items-center gap-2 p-1 bg-[#0F1117] border border-[#232836] rounded-xl">
                <button
                  onClick={() => setAiStage(1)}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    aiStage === 1
                      ? 'bg-[#F5A623] text-[#0F1117]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Stage 1: Scene Plan (দৃশ্য পরিকল্পনা)
                </button>
                <button
                  onClick={() => setAiStage(2)}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
                    aiStage === 2
                      ? 'bg-[#F5A623] text-[#0F1117]'
                      : 'text-slate-300 hover:text-white'
                  }`}
                >
                  Stage 2: Full Animation JSON ও Merger
                </button>
              </div>

              <button
                onClick={handleInstantCompileProject}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#10B981] text-[#0F1117] text-xs sm:text-sm font-bold hover:bg-[#34D399] transition-colors whitespace-nowrap shrink-0"
              >
                <Wand2 className="w-4 h-4" />
                <span>অটো Full Animation তৈরি করে ভিডিও দেখুন →</span>
              </button>
            </div>

            {aiStage === 1 && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left: Stage 1 Prompt Copy + Paste Claude Scene Plan JSON */}
                <div className="lg:col-span-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white">Stage 1 AI Prompt (Claude / Gemini)</h3>
                    <button
                      onClick={() => copyText('s1_prompt', stage1Prompt)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#222734] hover:bg-[#2C3344] text-xs font-semibold text-[#F5A623]"
                    >
                      {copiedId === 's1_prompt' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === 's1_prompt' ? 'Copied' : 'Prompt Copy'}</span>
                    </button>
                  </div>
                  <pre className="p-4 rounded-xl bg-[#0F1117] border border-[#232836] text-xs font-mono text-slate-300 whitespace-pre-wrap max-h-[260px] overflow-y-auto leading-relaxed">
                    {stage1Prompt}
                  </pre>

                  {/* Dedicated Stage 1 Scene Plan JSON Paste Box */}
                  <div className="p-4 rounded-xl bg-[#0F1117] border border-[#232836] space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="stage1-plan-paste"
                        className="text-xs font-bold text-[#F5A623] flex items-center gap-1.5"
                      >
                        <ClipboardPaste className="w-3.5 h-3.5" />
                        <span>Stage 1 Scene Plan JSON পেস্ট করুন</span>
                      </label>
                      {stage1RawJson.trim() && (
                        <button
                          onClick={() => {
                            setStage1RawJson('');
                            setStage1Error(null);
                            setStage1Notes([]);
                            setStage1AppliedMsg(null);
                          }}
                          className="text-[11px] text-slate-400 hover:text-white"
                        >
                          ক্লিয়ার
                        </button>
                      )}
                    </div>

                    <textarea
                      id="stage1-plan-paste"
                      rows={5}
                      value={stage1RawJson}
                      onChange={(e) => handleStage1PasteChange(e.target.value)}
                      placeholder='Claude থেকে পাওয়া Stage 1 Scene Plan JSON এখানে পেস্ট করুন (পেস্ট করলেই অটো-ডিটেক্ট হবে)...'
                      className="w-full rounded-lg bg-[#181B24] border border-[#2A3142] focus:border-[#F5A623] focus:outline-none p-3 text-xs font-mono text-slate-200"
                    />

                    {stage1Notes.length > 0 && (
                      <p className="text-[11px] text-[#10B981]">অটো-রিপেয়ার: {stage1Notes.join(' · ')}</p>
                    )}
                    {stage1AppliedMsg && (
                      <p className="text-xs font-medium text-[#10B981] tabular-nums">{stage1AppliedMsg}</p>
                    )}
                    {stage1Error && <p className="text-xs text-rose-400">{stage1Error}</p>}

                    <button
                      onClick={handleApplyStage1Json}
                      disabled={!stage1RawJson.trim()}
                      className="w-full py-2 rounded-lg bg-[#F5A623] disabled:bg-[#232836] disabled:text-slate-500 text-[#0F1117] text-xs font-bold hover:bg-[#FBBF24] transition-colors"
                    >
                      Scene Plan লোড করুন (Apply)
                    </button>
                  </div>

                  <button
                    onClick={handleBuildBuiltInPlan}
                    className="w-full py-2.5 rounded-xl bg-[#222734] hover:bg-[#2C3344] border border-[#31384B] text-xs font-bold text-white flex items-center justify-center gap-2"
                  >
                    <Sparkles className="w-4 h-4 text-[#F5A623]" />
                    <span>Built-in টেমপ্লেট দিয়ে Scene Plan জেনারেট করুন</span>
                  </button>
                </div>

                {/* Right: Editable Scene Plan Beat Cards */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-white tabular-nums">
                        ভিজ্যুয়াল বিট কার্ড ({activePlan.scenes.length}টি দৃশ্য · মোট {activePlanTotalSec} সে.)
                      </h3>
                      <p className="text-xs text-slate-400">প্রয়োজনে টেক্সট বা সময় এডিট করুন</p>
                    </div>
                    <button
                      onClick={() => {
                        setScenePlan(activePlan);
                        setAiStage(2);
                      }}
                      className="px-4 py-2 rounded-lg bg-[#F5A623] text-[#0F1117] text-xs font-bold hover:bg-[#FBBF24] transition-colors whitespace-nowrap shrink-0"
                    >
                      ✓ ঠিক আছে — Full JSON Prompt নিন
                    </button>
                  </div>

                  <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
                    {activePlan.scenes.map((beat, idx) => (
                      <div
                        key={beat.id}
                        className="p-4 rounded-xl bg-[#0F1117] border border-[#232836] space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-[#F5A623] tabular-nums">
                            {idx + 1}. {beat.name}
                          </span>
                          <div className="flex items-center gap-2">
                            <input
                              type="number"
                              step={0.1}
                              min={1}
                              max={30}
                              value={beat.dur}
                              onChange={(e) => {
                                const next = [...activePlan.scenes];
                                next[idx] = { ...beat, dur: Number(e.target.value) || 3 };
                                setScenePlan({ ...activePlan, scenes: next });
                              }}
                              className="w-16 rounded bg-[#181B24] border border-[#232836] px-2 py-1 text-xs font-mono text-white tabular-nums"
                            />
                            <span className="text-xs text-slate-400">সে.</span>
                            {activePlan.scenes.length > 2 && (
                              <button
                                onClick={() => {
                                  const next = activePlan.scenes.filter((_, i) => i !== idx);
                                  setScenePlan({ ...activePlan, scenes: next });
                                }}
                                className="p-1 text-slate-500 hover:text-rose-400"
                                title="দৃশ্য মুছুন"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <input
                            type="text"
                            value={beat.text}
                            onChange={(e) => {
                              const next = [...activePlan.scenes];
                              next[idx] = { ...beat, text: e.target.value };
                              setScenePlan({ ...activePlan, scenes: next });
                            }}
                            placeholder="অন-স্ক্রিন হেডলাইন"
                            className="rounded-lg bg-[#181B24] border border-[#232836] px-3 py-1.5 text-xs text-white"
                          />
                          <input
                            type="text"
                            value={beat.show}
                            onChange={(e) => {
                              const next = [...activePlan.scenes];
                              next[idx] = { ...beat, show: e.target.value };
                              setScenePlan({ ...activePlan, scenes: next });
                            }}
                            placeholder="ভিজ্যুয়াল বর্ণনা"
                            className="rounded-lg bg-[#181B24] border border-[#232836] px-3 py-1.5 text-xs text-slate-300"
                          />
                        </div>

                        <textarea
                          rows={2}
                          value={beat.voiceText}
                          onChange={(e) => {
                            const next = [...activePlan.scenes];
                            next[idx] = { ...beat, voiceText: e.target.value };
                            setScenePlan({ ...activePlan, scenes: next });
                          }}
                          className="w-full rounded-lg bg-[#181B24] border border-[#232836] px-3 py-1.5 text-xs text-slate-300"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {aiStage === 2 && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left: Stage 2 System Prompt */}
                <div className="lg:col-span-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-white flex items-center gap-2">
                      <FileCode2 className="w-4 h-4 text-[#F5A623]" />
                      <span>Stage 2 Strict JSON Prompt</span>
                    </h3>
                    <button
                      onClick={() => copyText('s2_prompt', stage2Prompt)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#222734] hover:bg-[#2C3344] text-xs font-semibold text-[#F5A623]"
                    >
                      {copiedId === 's2_prompt' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === 's2_prompt' ? 'Copied' : 'Stage 2 Prompt Copy'}</span>
                    </button>
                  </div>
                  <pre className="p-4 rounded-xl bg-[#0F1117] border border-[#232836] text-xs font-mono text-slate-300 whitespace-pre-wrap max-h-[380px] overflow-y-auto leading-relaxed">
                    {stage2Prompt}
                  </pre>
                </div>

                {/* Right: Smart Paste, Auto-Repair & Multi-Part Chunk Merger */}
                <div className="lg:col-span-7 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-bold text-white">Smart Paste, Auto-Repair ও Chunk Merger</h3>
                      <p className="text-xs text-slate-400">
                        বড় ভিডিওর (3m–15m+) জন্য একাধিক Part যোগ করে একত্রে মার্জ করতে পারেন
                      </p>
                    </div>
                    {chunkParts.length > 0 && (
                      <span className="text-xs font-mono text-[#10B981] tabular-nums">
                        {chunkParts.length} টি Part যুক্ত আছে
                      </span>
                    )}
                  </div>

                  <textarea
                    value={stage2RawJson}
                    onChange={(e) => handleStage2PasteChange(e.target.value)}
                    rows={10}
                    placeholder='এখানে LLM থেকে পাওয়া JSON পেস্ট করুন (বড় JSON-ও কোনো ল্যাগ ছাড়াই লোড হবে; Markdown ```json বা trailing comma থাকলে অটো-ঠিক হবে)...'
                    className="w-full rounded-xl bg-[#0F1117] border border-[#232836] focus:border-[#F5A623] focus:outline-none p-4 text-xs font-mono text-slate-200"
                  />

                  {stage2StatusMsg && (
                    <p className="text-xs font-medium text-[#F5A623]">{stage2StatusMsg}</p>
                  )}
                  {stage2Notes.length > 0 && (
                    <p className="text-xs text-[#10B981]">অটো-রিপেয়ার: {stage2Notes.join(' · ')}</p>
                  )}
                  {stage2Error && <p className="text-xs text-rose-400">{stage2Error}</p>}

                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={handleAddChunkPart}
                        disabled={!stage2RawJson.trim() || isProcessingStage2}
                        className="px-4 py-2 rounded-lg bg-[#222734] hover:bg-[#2C3344] disabled:opacity-40 text-xs font-semibold text-white border border-[#31384B]"
                      >
                        + Part যোগ করুন (Long Video)
                      </button>
                      {chunkParts.length > 0 && (
                        <button
                          onClick={() => setChunkParts([])}
                          className="px-3 py-2 rounded-lg text-xs text-rose-400 hover:bg-[#222734]"
                        >
                          Parts ক্লিয়ার
                        </button>
                      )}
                    </div>

                    {chunkParts.length > 0 ? (
                      <button
                        onClick={handleMergeAndLaunch}
                        disabled={isProcessingStage2}
                        className="px-5 py-2.5 rounded-xl bg-[#F5A623] hover:bg-[#FBBF24] disabled:bg-[#232836] disabled:text-slate-500 text-[#0F1117] font-bold text-xs sm:text-sm transition-colors"
                      >
                        {isProcessingStage2
                          ? 'মার্জ ও লোড হচ্ছে...'
                          : `Merge ${chunkParts.length + (stage2RawJson.trim() ? 1 : 0)} Parts & ভিডিও খুলুন →`}
                      </button>
                    ) : (
                      <button
                        onClick={handleApplyStage2Json}
                        disabled={!stage2RawJson.trim() || isProcessingStage2}
                        className="px-5 py-2.5 rounded-xl bg-[#F5A623] hover:bg-[#FBBF24] disabled:bg-[#232836] disabled:text-slate-500 text-[#0F1117] font-bold text-xs sm:text-sm transition-colors"
                      >
                        {isProcessingStage2
                          ? 'JSON যাচাই ও লোড হচ্ছে...'
                          : 'JSON লোড ও ভিডিও তৈরি করুন (Apply JSON) →'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
