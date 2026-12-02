import {
  AspectRatioSize,
  DurationPreset,
  InputMode,
  MotionProject,
  ScenePlan,
} from '../types/motion';
import { normalizeProjectSchema } from './jsonParser';
import { getTotalDuration } from './motionRenderer';

const DB_NAME = 'banglamotion_studio_db';
const DB_VERSION = 1;
const STORE_PROJECTS = 'projects';
const STORE_AUDIO = 'audio_blobs';

const ACTIVE_PROJECT_ID_KEY = 'banglamotion_active_project_id_v1';
const ACTIVE_PROJECT_LS_KEY = 'banglamotion_active_project_ls_v1';
const HISTORY_INDEX_LS_KEY = 'banglamotion_history_index_v1';
const WIZARD_DRAFT_LS_KEY = 'banglamotion_wizard_draft_v1';

export interface SavedProjectRecord {
  id: string;
  title: string;
  size: AspectRatioSize;
  durationSec: number;
  sceneCount: number;
  updatedAt: number;
  project: MotionProject;
}

export interface ProjectHistoryMeta {
  id: string;
  title: string;
  size: AspectRatioSize;
  durationSec: number;
  sceneCount: number;
  updatedAt: number;
}

export interface SavedVoiceRecord {
  projectId: string;
  fileName: string;
  mimeType: string;
  blob: Blob;
  srtRaw?: string;
  srtFileName?: string;
  updatedAt: number;
}

export interface WizardDraftState {
  wizardStep: 1 | 2 | 3;
  inputMode: InputMode;
  inputText: string;
  durationPreset: DurationPreset;
  customMinutes: number;
  aspectSize: AspectRatioSize;
  blendMode: boolean;
  selectedLooks: string[];
  aiStage: 1 | 2;
  scenePlan: ScenePlan | null;
  stage2RawJson: string;
  chunkParts: string[];
  updatedAt: number;
}

const PREFS_LS_KEY = 'banglamotion_prefs_v1';

export function safeStorageGet(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function safeStorageSet(key: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
}

export function safeStorageRemove(key: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(key);
  } catch {
    // ignore storage errors
  }
}

export async function resetCorruptedSavedState(): Promise<void> {
  const keys = [
    WIZARD_DRAFT_LS_KEY,
    ACTIVE_PROJECT_LS_KEY,
    ACTIVE_PROJECT_ID_KEY,
    HISTORY_INDEX_LS_KEY,
    PREFS_LS_KEY,
  ];
  for (const k of keys) {
    safeStorageRemove(k);
  }
  try {
    if (typeof indexedDB !== 'undefined') {
      await new Promise<void>((resolve) => {
        try {
          const req = indexedDB.deleteDatabase(DB_NAME);
          req.onsuccess = () => resolve();
          req.onerror = () => resolve();
          req.onblocked = () => resolve();
        } catch {
          resolve();
        }
      });
    }
  } catch {
    // ignore IndexedDB delete errors
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    try {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_PROJECTS)) {
          db.createObjectStore(STORE_PROJECTS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_AUDIO)) {
          db.createObjectStore(STORE_AUDIO, { keyPath: 'projectId' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB open error'));
    } catch (err) {
      reject(err);
    }
  });
}

export function getActiveProjectId(): string {
  try {
    const existing = safeStorageGet(ACTIVE_PROJECT_ID_KEY);
    if (existing) return existing;
    const fresh = `proj_${Date.now()}`;
    safeStorageSet(ACTIVE_PROJECT_ID_KEY, fresh);
    return fresh;
  } catch {
    return 'proj_default';
  }
}

export function setActiveProjectId(id: string): void {
  safeStorageSet(ACTIVE_PROJECT_ID_KEY, id);
}

export function loadHistoryIndexSync(): ProjectHistoryMeta[] {
  try {
    const raw = safeStorageGet(HISTORY_INDEX_LS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      safeStorageRemove(HISTORY_INDEX_LS_KEY);
      return [];
    }
    return parsed.filter(
      (item): item is ProjectHistoryMeta =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.title === 'string'
    );
  } catch {
    safeStorageRemove(HISTORY_INDEX_LS_KEY);
    return [];
  }
}

function saveHistoryIndexSync(items: ProjectHistoryMeta[]): void {
  try {
    const sorted = [...items].sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 40);
    localStorage.setItem(HISTORY_INDEX_LS_KEY, JSON.stringify(sorted));
  } catch {
    // ignore quota error
  }
}

export async function saveProjectSnapshot(
  id: string,
  project: MotionProject
): Promise<{ savedAt: number; history: ProjectHistoryMeta[] }> {
  const updatedAt = Date.now();
  const durationSec = Number(getTotalDuration(project).toFixed(1));
  const record: SavedProjectRecord = {
    id,
    title: project.title || 'শিরোনামহীন প্রজেক্ট',
    size: project.size,
    durationSec,
    sceneCount: project.scenes.length,
    updatedAt,
    project,
  };

  // 1. Save lightweight metadata + fallback active JSON to localStorage
  try {
    setActiveProjectId(id);
    const serialized = JSON.stringify(record);
    if (serialized.length < 2_500_000) {
      localStorage.setItem(ACTIVE_PROJECT_LS_KEY, serialized);
    }
  } catch {
    // Quota exceeded for very long projects — IndexedDB still stores full project safely
  }

  const prevHistory = loadHistoryIndexSync();
  const meta: ProjectHistoryMeta = {
    id: record.id,
    title: record.title,
    size: record.size,
    durationSec: record.durationSec,
    sceneCount: record.sceneCount,
    updatedAt: record.updatedAt,
  };
  const nextHistory = [meta, ...prevHistory.filter((item) => item.id !== id)];
  saveHistoryIndexSync(nextHistory);

  // 2. Persist full project safely to IndexedDB
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readwrite');
      tx.objectStore(STORE_PROJECTS).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // fallback handled by localStorage
  }

  return { savedAt: updatedAt, history: nextHistory };
}

export async function loadActiveProjectFromStorage(): Promise<{
  id: string;
  project: MotionProject | null;
  recovered?: boolean;
} | null> {
  const activeId = getActiveProjectId();

  // Try IndexedDB first (supports large 3m-15m+ projects)
  try {
    const db = await openDb();
    const rec = await new Promise<SavedProjectRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).get(activeId);
      req.onsuccess = () => resolve(req.result as SavedProjectRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (rec && rec.project && Array.isArray(rec.project.scenes) && rec.project.scenes.length > 0) {
      try {
        const safeProj = normalizeProjectSchema(rec.project as unknown as Record<string, unknown>);
        return { id: rec.id, project: safeProj };
      } catch {
        // Delete corrupted active record so next refresh is clean
        void deleteProjectById(rec.id).catch(() => {});
        safeStorageRemove(ACTIVE_PROJECT_LS_KEY);
        return { id: rec.id, project: null, recovered: true };
      }
    }
  } catch {
    // fallback to localStorage
  }

  // Fallback to localStorage
  try {
    const raw = safeStorageGet(ACTIVE_PROJECT_LS_KEY);
    if (raw) {
      const rec = JSON.parse(raw) as SavedProjectRecord;
      if (rec && rec.project && Array.isArray(rec.project.scenes) && rec.project.scenes.length > 0) {
        try {
          const safeProj = normalizeProjectSchema(rec.project as unknown as Record<string, unknown>);
          return { id: rec.id || activeId, project: safeProj };
        } catch {
          safeStorageRemove(ACTIVE_PROJECT_LS_KEY);
          return { id: rec.id || activeId, project: null, recovered: true };
        }
      } else {
        safeStorageRemove(ACTIVE_PROJECT_LS_KEY);
      }
    }
  } catch {
    safeStorageRemove(ACTIVE_PROJECT_LS_KEY);
  }

  return null;
}

export async function listSavedProjects(): Promise<ProjectHistoryMeta[]> {
  try {
    const db = await openDb();
    const all = await new Promise<SavedProjectRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).getAll();
      req.onsuccess = () => resolve((req.result as SavedProjectRecord[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();

    if (all.length > 0) {
      const metas: ProjectHistoryMeta[] = all
        .map((r) => ({
          id: r.id,
          title: r.title,
          size: r.size,
          durationSec: r.durationSec,
          sceneCount: r.sceneCount,
          updatedAt: r.updatedAt,
        }))
        .sort((a, b) => b.updatedAt - a.updatedAt);
      saveHistoryIndexSync(metas);
      return metas;
    }
  } catch {
    // fallback to localStorage index
  }
  return loadHistoryIndexSync();
}

export async function loadProjectById(id: string): Promise<SavedProjectRecord | null> {
  try {
    const db = await openDb();
    const rec = await new Promise<SavedProjectRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECTS, 'readonly');
      const req = tx.objectStore(STORE_PROJECTS).get(id);
      req.onsuccess = () => resolve(req.result as SavedProjectRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (rec && rec.project) return rec;
  } catch {
    // fallback check active localStorage
  }

  try {
    const raw = localStorage.getItem(ACTIVE_PROJECT_LS_KEY);
    if (raw) {
      const rec = JSON.parse(raw) as SavedProjectRecord;
      if (rec.id === id) return rec;
    }
  } catch {
    // ignore
  }
  return null;
}

export async function deleteProjectById(id: string): Promise<ProjectHistoryMeta[]> {
  const nextIndex = loadHistoryIndexSync().filter((item) => item.id !== id);
  saveHistoryIndexSync(nextIndex);

  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction([STORE_PROJECTS, STORE_AUDIO], 'readwrite');
      tx.objectStore(STORE_PROJECTS).delete(id);
      tx.objectStore(STORE_AUDIO).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
  return nextIndex;
}

export async function saveVoiceBlobForProject(
  projectId: string,
  payload: Omit<SavedVoiceRecord, 'projectId' | 'updatedAt'>
): Promise<void> {
  try {
    const db = await openDb();
    const record: SavedVoiceRecord = {
      projectId,
      ...payload,
      updatedAt: Date.now(),
    };
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO, 'readwrite');
      tx.objectStore(STORE_AUDIO).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore IndexedDB errors cleanly
  }
}

export async function loadVoiceBlobForProject(projectId: string): Promise<SavedVoiceRecord | null> {
  try {
    const db = await openDb();
    const rec = await new Promise<SavedVoiceRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO, 'readonly');
      const req = tx.objectStore(STORE_AUDIO).get(projectId);
      req.onsuccess = () => resolve(req.result as SavedVoiceRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return rec || null;
  } catch {
    return null;
  }
}

export async function deleteVoiceBlobForProject(projectId: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_AUDIO, 'readwrite');
      tx.objectStore(STORE_AUDIO).delete(projectId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // ignore
  }
}

export function saveWizardDraft(draft: Omit<WizardDraftState, 'updatedAt'>): void {
  try {
    // Never write oversized raw JSON paste strings (> 20KB) to localStorage synchronously
    const safeRaw = draft.stage2RawJson && draft.stage2RawJson.length <= 20_000 ? draft.stage2RawJson : '';
    const chunksLen = draft.chunkParts.reduce((sum, p) => sum + p.length, 0);
    const safeChunks = chunksLen <= 20_000 ? draft.chunkParts : [];
    const payload: WizardDraftState = {
      ...draft,
      stage2RawJson: safeRaw,
      chunkParts: safeChunks,
      updatedAt: Date.now(),
    };
    localStorage.setItem(WIZARD_DRAFT_LS_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
}

const VALID_DURATION_PRESETS: DurationPreset[] = [
  'auto',
  '15s',
  '30s',
  '45s',
  '1m',
  '3m',
  '5m',
  '7m',
  '10m',
  '15m',
  'custom',
];
const VALID_ASPECTS: AspectRatioSize[] = ['9:16', '1:1', '4:5', '16:9'];
const VALID_INPUT_MODES: InputMode[] = ['topic', 'script', 'oneline'];

function sanitizeWizardDraft(raw: unknown): WizardDraftState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const wizardStep = obj.wizardStep === 1 || obj.wizardStep === 2 || obj.wizardStep === 3 ? obj.wizardStep : 1;
  const inputMode = VALID_INPUT_MODES.includes(obj.inputMode as InputMode)
    ? (obj.inputMode as InputMode)
    : 'topic';
  const inputText = typeof obj.inputText === 'string' ? obj.inputText : 'ডিম আগে নাকি মুরগি আগে?';
  const durationPreset = VALID_DURATION_PRESETS.includes(obj.durationPreset as DurationPreset)
    ? (obj.durationPreset as DurationPreset)
    : '45s';
  const customMinutes =
    typeof obj.customMinutes === 'number' && Number.isFinite(obj.customMinutes)
      ? Math.max(1, Math.min(60, obj.customMinutes))
      : 4;
  const aspectSize = VALID_ASPECTS.includes(obj.aspectSize as AspectRatioSize)
    ? (obj.aspectSize as AspectRatioSize)
    : '9:16';
  const blendMode = typeof obj.blendMode === 'boolean' ? obj.blendMode : false;
  const selectedLooksRaw = Array.isArray(obj.selectedLooks)
    ? obj.selectedLooks.filter((x): x is string => typeof x === 'string' && x.length > 0)
    : [];
  const selectedLooks = selectedLooksRaw.length > 0 ? selectedLooksRaw : ['eggshell-lab'];
  const aiStage = obj.aiStage === 1 || obj.aiStage === 2 ? obj.aiStage : 1;

  let scenePlan: ScenePlan | null = null;
  if (obj.scenePlan && typeof obj.scenePlan === 'object') {
    const sp = obj.scenePlan as Record<string, unknown>;
    if (Array.isArray(sp.scenes) && sp.scenes.length > 0) {
      scenePlan = sp as unknown as ScenePlan;
    }
  }

  const stage2RawJson = typeof obj.stage2RawJson === 'string' ? obj.stage2RawJson : '';
  const chunkParts = Array.isArray(obj.chunkParts)
    ? obj.chunkParts.filter((x): x is string => typeof x === 'string')
    : [];
  const updatedAt =
    typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now();

  return {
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
    stage2RawJson,
    chunkParts,
    updatedAt,
  };
}

export function loadWizardDraft(): WizardDraftState | null {
  try {
    const raw = localStorage.getItem(WIZARD_DRAFT_LS_KEY);
    if (!raw || raw.length > 250_000) return null;
    const parsed = JSON.parse(raw);
    const sanitized = sanitizeWizardDraft(parsed);
    if (!sanitized) {
      localStorage.removeItem(WIZARD_DRAFT_LS_KEY);
      return null;
    }
    return sanitized;
  } catch {
    try {
      localStorage.removeItem(WIZARD_DRAFT_LS_KEY);
    } catch {
      // ignore
    }
    return null;
  }
}
