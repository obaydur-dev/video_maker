import { useCallback, useEffect, useRef, useState } from 'react';
import { History } from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MetadataView } from './components/MetadataView';
import { ProjectHistoryDrawer } from './components/ProjectHistoryDrawer';
import { StudioWizardView } from './components/StudioWizardView';
import { VideoEditorView } from './components/VideoEditorView';
import { DEMO_PROJECT } from './data/demoProject';
import {
  deleteProjectById,
  getActiveProjectId,
  listSavedProjects,
  loadActiveProjectFromStorage,
  loadHistoryIndexSync,
  loadProjectById,
  ProjectHistoryMeta,
  resetCorruptedSavedState,
  safeStorageGet,
  safeStorageRemove,
  safeStorageSet,
  saveProjectSnapshot,
  setActiveProjectId,
} from './engine/projectStorage';
import { MotionProject, StudioPreferences } from './types/motion';

type ActiveTab = 'studio' | 'editor' | 'seo';

const PREFS_STORAGE_KEY = 'banglamotion_prefs_v1';

const DEFAULT_PREFS: StudioPreferences = {
  planFirst: true,
  ownVoiceLater: true,
  subtitleEnabled: true,
  subtitleStyle: 'word_highlight',
  logoIntroEnabled: false,
  brandName: 'BanglaMotion Lab',
  brandBadge: 'বিজ্ঞান',
  musicMood: 'happy',
};

function loadSavedPrefs(): StudioPreferences {
  try {
    const raw = safeStorageGet(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      safeStorageRemove(PREFS_STORAGE_KEY);
      return DEFAULT_PREFS;
    }
    return {
      planFirst: typeof parsed.planFirst === 'boolean' ? parsed.planFirst : DEFAULT_PREFS.planFirst,
      ownVoiceLater:
        typeof parsed.ownVoiceLater === 'boolean' ? parsed.ownVoiceLater : DEFAULT_PREFS.ownVoiceLater,
      subtitleEnabled:
        typeof parsed.subtitleEnabled === 'boolean'
          ? parsed.subtitleEnabled
          : DEFAULT_PREFS.subtitleEnabled,
      subtitleStyle:
        parsed.subtitleStyle === 'word_highlight' ||
        parsed.subtitleStyle === 'typewriter' ||
        parsed.subtitleStyle === 'clean_bar'
          ? parsed.subtitleStyle
          : DEFAULT_PREFS.subtitleStyle,
      logoIntroEnabled:
        typeof parsed.logoIntroEnabled === 'boolean'
          ? parsed.logoIntroEnabled
          : DEFAULT_PREFS.logoIntroEnabled,
      brandName: typeof parsed.brandName === 'string' ? parsed.brandName : DEFAULT_PREFS.brandName,
      brandBadge:
        typeof parsed.brandBadge === 'string' ? parsed.brandBadge : DEFAULT_PREFS.brandBadge,
      musicMood:
        parsed.musicMood === 'happy' ||
        parsed.musicMood === 'curious' ||
        parsed.musicMood === 'dramatic' ||
        parsed.musicMood === 'tech' ||
        parsed.musicMood === 'off'
          ? parsed.musicMood
          : DEFAULT_PREFS.musicMood,
    };
  } catch {
    safeStorageRemove(PREFS_STORAGE_KEY);
    return DEFAULT_PREFS;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('studio');
  const [projectId, setProjectId] = useState<string>(() => getActiveProjectId());
  const [project, setProject] = useState<MotionProject>(DEMO_PROJECT);
  const [prefs, setPrefs] = useState<StudioPreferences>(loadSavedPrefs);
  const [history, setHistory] = useState<ProjectHistoryMeta[]>(() => loadHistoryIndexSync());
  const [historyOpen, setHistoryOpen] = useState(false);
  const [autoSaveText, setAutoSaveText] = useState<string>('অটো-সেভ চালু আছে');
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const [isHydrated, setIsHydrated] = useState(false);

  const latestRef = useRef({ projectId, project });
  latestRef.current = { projectId, project };

  const recoverToSafeDefault = useCallback((reasonMsg: string) => {
    try {
      const safeId = `proj_${Date.now()}`;
      setActiveProjectId(safeId);
      setProjectId(safeId);
      setProject(DEMO_PROJECT);
      setRecoveryNotice(reasonMsg);
    } catch {
      setProject(DEMO_PROJECT);
      setRecoveryNotice(reasonMsg);
    }
  }, []);

  const handleResetSavedState = useCallback(() => {
    void resetCorruptedSavedState()
      .catch(() => {})
      .finally(() => {
        const freshId = `proj_${Date.now()}`;
        setActiveProjectId(freshId);
        setProjectId(freshId);
        setProject(DEMO_PROJECT);
        setPrefs(DEFAULT_PREFS);
        setHistory([]);
        setActiveTab('studio');
        setRecoveryNotice('সেভ করা ডেটা পরিষ্কার করে নিরাপদ ডিফল্ট প্রজেক্ট লোড করা হয়েছে।');
      });
  }, []);

  // Safe initial hydration from IndexedDB + localStorage
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const restored = await loadActiveProjectFromStorage();
        if (mounted && restored) {
          const validScenes =
            restored.project !== null &&
            Array.isArray(restored.project.scenes) &&
            restored.project.scenes.length > 0;
          if (!validScenes || !restored.project) {
            recoverToSafeDefault(
              'আগের সেভ করা প্রজেক্টে ত্রুটি থাকায় নিরাপদ ডিফল্ট দৃশ্যে রিকভার করা হয়েছে।'
            );
          } else {
            setProjectId(restored.id);
            setProject(restored.project);
            if (restored.recovered) {
              setRecoveryNotice('আগের প্রজেক্টের ফরম্যাট নিরাপদভাবে ঠিক করে লোড করা হয়েছে।');
            }
          }
        }
        const items = await listSavedProjects();
        if (mounted) {
          setHistory(items);
        }
      } catch {
        if (mounted) {
          recoverToSafeDefault(
            'আগের সেভ করা প্রজেক্ট লোড করতে সমস্যা হওয়ায় নিরাপদ ডিফল্ট দৃশ্যে রিকভার করা হয়েছে।'
          );
        }
      } finally {
        if (mounted) setIsHydrated(true);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [recoverToSafeDefault]);

  // Persist Studio Preferences
  useEffect(() => {
    try {
      safeStorageSet(PREFS_STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage quota errors
    }
  }, [prefs]);

  const flushSave = useCallback(async () => {
    const { projectId: id, project: proj } = latestRef.current;
    try {
      const { savedAt, history: nextHist } = await saveProjectSnapshot(id, proj);
      setHistory(nextHist);
      const hhmm = new Date(savedAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      setAutoSaveText(`অটো-সেভ চালু আছে · ${hhmm}`);
    } catch {
      setAutoSaveText('অটো-সেভ চালু আছে');
    }
  }, []);

  // Debounced auto-save (~250ms) + immediate flush when switching apps/tabs (Claude, ElevenLabs, etc.)
  useEffect(() => {
    if (!isHydrated) return;
    const timer = window.setTimeout(() => {
      void flushSave();
    }, 250);

    const handleVisibilityOrHide = () => {
      void flushSave();
    };
    window.addEventListener('visibilitychange', handleVisibilityOrHide);
    window.addEventListener('pagehide', handleVisibilityOrHide);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('visibilitychange', handleVisibilityOrHide);
      window.removeEventListener('pagehide', handleVisibilityOrHide);
    };
  }, [project, projectId, isHydrated, flushSave]);

  const handleLoadNewProject = (next: MotionProject, openEditor = true) => {
    const newId = `proj_${Date.now()}`;
    setActiveProjectId(newId);
    setProjectId(newId);
    setProject(next);
    void saveProjectSnapshot(newId, next).then(({ history: nextHist }) => setHistory(nextHist));
    if (openEditor) {
      setActiveTab('editor');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleHistoryLoad = async (id: string) => {
    try {
      const rec = await loadProjectById(id);
      if (!rec) return;
      setActiveProjectId(rec.id);
      setProjectId(rec.id);
      setProject(rec.project);
      setActiveTab('editor');
    } catch {
      // ignore load failure
    }
  };

  const handleHistoryDuplicate = async (id: string) => {
    try {
      const rec = await loadProjectById(id);
      if (!rec) return;
      const dupId = `proj_${Date.now()}`;
      const dupProj: MotionProject = {
        ...rec.project,
        title: `${rec.project.title} (কপি)`,
      };
      const { history: nextHist } = await saveProjectSnapshot(dupId, dupProj);
      setHistory(nextHist);
    } catch {
      // ignore
    }
  };

  const handleHistoryCopyJson = async (id: string) => {
    try {
      const rec = await loadProjectById(id);
      if (!rec) return;
      await navigator.clipboard.writeText(JSON.stringify(rec.project, null, 2));
    } catch {
      // ignore
    }
  };

  const handleHistoryDelete = async (id: string) => {
    try {
      const nextHist = await deleteProjectById(id);
      setHistory(nextHist);
      if (id === projectId) {
        const fallbackId = `proj_${Date.now()}`;
        setActiveProjectId(fallbackId);
        setProjectId(fallbackId);
        setProject(DEMO_PROJECT);
      }
    } catch {
      // ignore
    }
  };

  const tabLabel =
    activeTab === 'studio' ? 'স্টুডিও হোম' : activeTab === 'editor' ? 'ভিডিও এডিটর' : 'ভাইরাল SEO';
  const sceneCount = Array.isArray(project?.scenes) ? project.scenes.length : 0;

  return (
    <div className="min-h-screen bg-[#0F1117] text-slate-100 flex flex-col">
      {/* Visible Bangla Root Status / Debug Bar — guarantees top of preview root is never blank */}
      <div className="bg-[#141821] border-b border-[#232836] px-4 sm:px-6 py-1.5 text-[11px] text-slate-300">
        <div className="mx-auto max-w-[1440px] flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-block w-2 h-2 rounded-full bg-[#10B981]" />
            <span className="font-semibold text-white">BanglaMotion স্ট্যাটাস: সক্রিয়</span>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span>ভিউ: <span className="text-[#F5A623] font-medium">{tabLabel}</span></span>
            <span className="text-slate-500" aria-hidden="true">·</span>
            <span className="tabular-nums">দৃশ্য: {sceneCount}টি ({project?.size || '16:9'})</span>
            <span className="text-slate-500 hidden sm:inline" aria-hidden="true">·</span>
            <span className="text-[#10B981] hidden sm:inline">{isHydrated ? autoSaveText : 'ডেটা লোড হচ্ছে...'}</span>
          </div>
          <button
            onClick={handleResetSavedState}
            className="text-[11px] px-2.5 py-0.5 rounded bg-[#222734] hover:bg-[#2C3344] text-amber-300 border border-[#31384B] transition-colors whitespace-nowrap shrink-0"
          >
            সেভ রিসেট করুন
          </button>
        </div>
      </div>

      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-[#0F1117]/95 backdrop-blur border-b border-[#232836]">
        <div className="mx-auto max-w-[1440px] px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Wordmark */}
          <button
            onClick={() => setActiveTab('studio')}
            className="text-xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 hover:text-[#F5A623] transition-colors"
          >
            Bangla<span className="text-[#F5A623]">Motion</span>
          </button>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav className="flex items-center gap-6 overflow-x-auto">
            <button
              onClick={() => setActiveTab('studio')}
              className={`text-sm font-medium pb-0.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'studio'
                  ? 'text-[#F5A623] border-[#F5A623]'
                  : 'text-slate-300 border-transparent hover:text-white'
              }`}
            >
              স্টুডিও হোম
            </button>

            <button
              onClick={() => setActiveTab('editor')}
              className={`text-sm font-medium pb-0.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'editor'
                  ? 'text-[#F5A623] border-[#F5A623]'
                  : 'text-slate-300 border-transparent hover:text-white'
              }`}
            >
              ভিডিও এডিটর
            </button>

            <button
              onClick={() => setActiveTab('seo')}
              className={`text-sm font-medium pb-0.5 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'seo'
                  ? 'text-[#F5A623] border-[#F5A623]'
                  : 'text-slate-300 border-transparent hover:text-white'
              }`}
            >
              ভাইরাল SEO
            </button>

            <button
              onClick={() => setHistoryOpen(true)}
              className="inline-flex items-center gap-1.5 text-sm font-medium pb-0.5 border-b-2 border-transparent text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <History className="w-3.5 h-3.5 text-[#10B981]" />
              <span>হিস্ট্রি ({history.length})</span>
            </button>

            <button
              onClick={() => handleLoadNewProject(DEMO_PROJECT, true)}
              className="text-sm font-medium pb-0.5 border-b-2 border-transparent text-slate-400 hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              ডিম-মুরগি ডেমো
            </button>
          </nav>

          {/* Zone 3: Primary Action */}
          <div className="flex items-center gap-4 shrink-0">
            <span className="hidden xl:inline text-xs text-[#10B981] whitespace-nowrap">
              {autoSaveText}
            </span>
            <button
              onClick={() => setActiveTab(activeTab === 'editor' ? 'seo' : 'editor')}
              className="px-4 py-2 rounded-lg bg-[#F5A623] hover:bg-[#FBBF24] text-[#0F1117] text-xs font-bold transition-colors whitespace-nowrap shrink-0"
            >
              {activeTab === 'editor' ? 'ভাইরাল SEO নিন' : 'ভিডিও স্টেজ খুলুন'}
            </button>
          </div>
        </div>
      </header>

      {/* Recovery Banner if corrupt draft or slow/broken JSON triggered safe recovery */}
      {recoveryNotice && (
        <div className="bg-amber-950/60 border-b border-amber-500/40 px-6 py-2.5">
          <div className="mx-auto max-w-[1440px] flex items-center justify-between gap-4 text-xs text-amber-200">
            <span>{recoveryNotice}</span>
            <button
              onClick={() => setRecoveryNotice(null)}
              className="text-amber-300 hover:text-white underline shrink-0"
            >
              বন্ধ করুন
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        <ErrorBoundary
          compact
          onResetApp={() => {
            recoverToSafeDefault('ত্রুটি শনাক্ত হওয়ায় নিরাপদ ডিফল্ট দৃশ্যে রিকভার করা হয়েছে।');
            setActiveTab('studio');
          }}
        >
          {activeTab === 'studio' && (
            <StudioWizardView
              activeProject={project}
              prefs={prefs}
              onUpdatePrefs={setPrefs}
              onLoadProject={handleLoadNewProject}
              onOpenEditor={() => setActiveTab('editor')}
              onOpenHistory={() => setHistoryOpen(true)}
            />
          )}

          {activeTab === 'editor' && (
            <VideoEditorView
              projectId={projectId}
              project={project}
              prefs={prefs}
              onChangeProject={setProject}
              onUpdatePrefs={setPrefs}
              onSaveSnapshotNow={flushSave}
              onOpenSeo={() => setActiveTab('seo')}
              onRenderFailure={() => {
                if (project !== DEMO_PROJECT) {
                  recoverToSafeDefault(
                    'প্রজেক্ট রেন্ডার করতে সমস্যা হওয়ায় নিরাপদ ডিফল্ট দৃশ্যে রিকভার করা হয়েছে।'
                  );
                }
              }}
            />
          )}

          {activeTab === 'seo' && <MetadataView project={project} />}
        </ErrorBoundary>
      </main>

      <ProjectHistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        activeProjectId={projectId}
        history={history}
        onLoad={handleHistoryLoad}
        onDuplicate={handleHistoryDuplicate}
        onCopyJson={handleHistoryCopyJson}
        onDelete={handleHistoryDelete}
      />
    </div>
  );
}
