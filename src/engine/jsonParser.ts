import { getLookById, LOOK_THEMES } from '../data/looks';
import { BUILTIN_ICON_NAMES, resolveClayIconName } from './clayIcons';
import {
  buildFallbackElementsForScene,
  ensureBracketHighlight,
  ensureContrastTextColor,
  extractHeadlineFromSceneMeta,
  getVirtualDimensions,
  hasPrimaryVisualElements,
  pickIconsForText,
} from './sceneFallback';
import {
  AspectRatioSize,
  CameraType,
  DurationPreset,
  InputMode,
  LookTheme,
  MotionColors,
  MotionElement,
  MotionProject,
  MotionScene,
  MusicMood,
  ScenePlan,
  ScenePlanBeat,
  SfxName,
} from '../types/motion';

export function getTargetDurationSeconds(preset: DurationPreset, customMinutes: number, inputText: string): number {
  switch (preset) {
    case '15s': return 15;
    case '30s': return 30;
    case '45s': return 45;
    case '1m': return 60;
    case '3m': return 180;
    case '5m': return 300;
    case '7m': return 420;
    case '10m': return 600;
    case '15m': return 900;
    case 'custom': return Math.max(15, Math.round((customMinutes || 2) * 60));
    case 'auto':
    default: {
      const words = inputText.trim().split(/\s+/).filter(Boolean).length;
      if (words > 25) return Math.max(20, Math.round(words / 2.3 + 4));
      return 45;
    }
  }
}

export function getBudgetInfo(targetSec: number): { sceneCount: number; wordBudget: number } {
  const avgBeatSec = targetSec >= 180 ? 5.0 : 4.2;
  const sceneCount = Math.max(3, Math.round(targetSec / avgBeatSec));
  const wordBudget = Math.round(targetSec * 2.3);
  return { sceneCount, wordBudget };
}

function repairRawJsonText(raw: string): {
  text: string;
  repairedNotes: string[];
  error?: string;
} {
  const repairedNotes: string[] = [];
  let text = raw.trim();

  if (!text) {
    return { text: '', repairedNotes, error: 'খালি ইনপুট। অনুগ্রহ করে JSON পেস্ট করুন।' };
  }

  // 1. Strip markdown fences
  if (text.includes('```')) {
    text = text.replace(/```(?:json|javascript|js)?\s*/gi, '').replace(/```/g, '').trim();
    repairedNotes.push('Markdown code fence সরানো হয়েছে');
  }

  // 2. Extract outermost JSON object or array if wrapped in commentary
  const firstBrace = text.indexOf('{');
  const firstBracket = text.indexOf('[');
  let startIdx = -1;
  let endIdx = -1;

  if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
    startIdx = firstBrace;
    endIdx = text.lastIndexOf('}');
  } else if (firstBracket !== -1) {
    startIdx = firstBracket;
    endIdx = text.lastIndexOf(']');
  }

  if (startIdx !== -1 && endIdx > startIdx) {
    if (startIdx > 0 || endIdx < text.length - 1) {
      text = text.slice(startIdx, endIdx + 1);
      repairedNotes.push('JSON-এর বাইরের বাড়তি লেখা বাদ দেওয়া হয়েছে');
    }
  }

  // 3. Replace smart quotes
  if (/[“”‘’]/.test(text)) {
    text = text.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
    repairedNotes.push('Smart quotes ঠিক করা হয়েছে');
  }

  // 4. Remove full-line // comments linearly without slow regex backtracking
  if (text.includes('//')) {
    const beforeComments = text;
    text = text.replace(/^\s*\/\/.*$/gm, '');
    if (text !== beforeComments) {
      repairedNotes.push('JS কমেন্ট সরানো হয়েছে');
    }
  }

  // 5. Remove trailing commas before } or ]
  const beforeCommas = text;
  text = text.replace(/,\s*([}\]])/g, '$1');
  if (text !== beforeCommas) {
    repairedNotes.push('Trailing comma ঠিক করা হয়েছে');
  }

  return { text, repairedNotes };
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function toFiniteNumber(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return undefined;
}

function normalizePairToPixels(
  rawX: unknown,
  rawY: unknown,
  width: number,
  height: number,
  defaultX: number,
  defaultY: number
): { x: number; y: number; unitMode: 'px' | 'norm01' | 'pct100' } {
  const nx = toFiniteNumber(rawX);
  const ny = toFiniteNumber(rawY);

  if (nx === undefined && ny === undefined) {
    return { x: defaultX, y: defaultY, unitMode: 'px' };
  }

  const checkNormX = nx !== undefined && nx >= 0 && nx <= 1.05;
  const checkNormY = ny !== undefined && ny >= 0 && ny <= 1.05;
  if (
    (nx !== undefined && ny !== undefined && checkNormX && checkNormY) ||
    (nx !== undefined && ny === undefined && nx > 0 && nx <= 1) ||
    (ny !== undefined && nx === undefined && ny > 0 && ny <= 1)
  ) {
    return {
      x: clamp(Math.round((nx ?? 0.5) * width), 70, width - 70),
      y: clamp(Math.round((ny ?? 0.48) * height), 80, height - 110),
      unitMode: 'norm01',
    };
  }

  const checkPctX = nx !== undefined && nx >= 0 && nx <= 100;
  const checkPctY = ny !== undefined && ny >= 0 && ny <= 100;
  if (
    width >= 1000 &&
    ((nx !== undefined && ny !== undefined && checkPctX && checkPctY) ||
      (nx !== undefined && ny === undefined && nx > 1 && nx <= 100) ||
      (ny !== undefined && nx === undefined && ny > 1 && ny <= 100))
  ) {
    return {
      x: clamp(Math.round(((nx ?? 50) / 100) * width), 70, width - 70),
      y: clamp(Math.round(((ny ?? 48) / 100) * height), 80, height - 110),
      unitMode: 'pct100',
    };
  }

  return {
    x: clamp(Math.round(nx ?? defaultX), 70, width - 70),
    y: clamp(Math.round(ny ?? defaultY), 80, height - 110),
    unitMode: 'px',
  };
}

function normalizeLength(
  rawVal: unknown,
  axisSize: number,
  unitMode: 'px' | 'norm01' | 'pct100',
  fallback: number,
  minVal: number
): number {
  const num = toFiniteNumber(rawVal);
  if (num === undefined || num <= 0) return fallback;
  if (unitMode === 'norm01' || num <= 1.05) {
    return Math.max(minVal, Math.round(num * axisSize));
  }
  if (unitMode === 'pct100' && num <= 100) {
    return Math.max(minVal, Math.round((num / 100) * axisSize));
  }
  return Math.max(minVal, Math.round(num));
}

function normalizeElementType(rawType: unknown, rawObj: Record<string, unknown>): {
  type: MotionElement['type'] | null;
  inferredKind?: string;
} {
  const t = String(rawType || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  switch (t) {
    case 'glow':
    case 'halo':
    case 'radial_glow':
    case 'spotlight':
      return { type: 'glow' };
    case 'card':
    case 'rect':
    case 'box':
    case 'panel':
    case 'container':
    case 'frame':
      return { type: 'card' };
    case 'pill':
    case 'badge':
    case 'chip':
    case 'tag':
      return { type: 'pill' };
    case 'text':
    case 'title':
    case 'headline':
    case 'heading':
    case 'caption':
    case 'subtitle_text':
    case 'txt':
      return { type: 'text' };
    case 'label':
      return typeof rawObj.text === 'string' ? { type: 'text' } : { type: 'pill' };
    case 'counter':
    case 'stat':
    case 'metric':
    case 'number':
    case 'kpi':
      return { type: 'counter' };
    case 'icon3d':
    case 'icon':
    case 'emoji':
    case 'illustration':
    case 'graphic':
    case 'vector':
    case 'shape':
    case 'clay':
      return { type: 'icon3d' };
    case 'accent':
    case 'fx':
    case 'highlight':
      return { type: 'accent' };
    case 'underline':
    case 'strike':
    case 'rings':
    case 'sparkles':
    case 'glow_pulse':
      return { type: 'accent', inferredKind: t };
    case 'line':
    case 'arrow':
    case 'connector':
    case 'path':
      return { type: 'line' };
    case 'timeline':
    case 'steps':
      return { type: 'timeline' };
    case 'pathfollow':
    case 'path_follow':
    case 'route':
      return { type: 'pathfollow' };
    case 'morph':
    case 'chain':
    case 'flow':
      return { type: 'morph' };
    case 'button':
    case 'cta':
      return { type: 'button' };
    default:
      if (typeof rawObj.text === 'string' || typeof rawObj.title === 'string') {
        return { type: 'text' };
      }
      if (typeof rawObj.name === 'string' && !rawObj.label) {
        return { type: 'icon3d' };
      }
      if (typeof rawObj.label === 'string') {
        return { type: 'pill' };
      }
      return { type: null };
  }
}

function normalizePoints(
  rawPts: unknown,
  width: number,
  height: number
): [number, number][] {
  if (!Array.isArray(rawPts)) return [];
  const pts: [number, number][] = [];
  for (const item of rawPts) {
    if (Array.isArray(item) && item.length >= 2) {
      const mapped = normalizePairToPixels(item[0], item[1], width, height, width / 2, height / 2);
      pts.push([mapped.x, mapped.y]);
    } else if (item && typeof item === 'object') {
      const obj = item as Record<string, unknown>;
      const mapped = normalizePairToPixels(obj.x, obj.y, width, height, width / 2, height / 2);
      pts.push([mapped.x, mapped.y]);
    }
  }
  return pts;
}

function normalizeMotionElement(
  rawEl: unknown,
  width: number,
  height: number,
  sceneDur: number,
  colors: MotionColors,
  look: LookTheme,
  sceneContext: string,
  parentOrigin?: { x: number; y: number; w: number; h: number; delay: number }
): MotionElement | null {
  if (!rawEl || typeof rawEl !== 'object') return null;
  const r = rawEl as Record<string, unknown>;
  const { type, inferredKind } = normalizeElementType(r.type, r);
  if (!type) return null;

  const isTall = height > width;
  const cx = Math.round(width / 2);
  const cy = Math.round(height / 2);

  let pos: { x: number; y: number; unitMode: 'px' | 'norm01' | 'pct100' };
  if (parentOrigin) {
    const relX = toFiniteNumber(r.x) ?? 0;
    const relY = toFiniteNumber(r.y) ?? 0;
    pos = {
      x: clamp(Math.round(parentOrigin.x + relX), 70, width - 70),
      y: clamp(Math.round(parentOrigin.y + relY), 80, height - 110),
      unitMode: 'px',
    };
  } else {
    pos = normalizePairToPixels(r.x, r.y, width, height, cx, Math.round(height * 0.48));
  }

  const baseDelay = parentOrigin ? parentOrigin.delay + 0.08 : 0;
  const rawDelay = toFiniteNumber(r.delay) ?? baseDelay;
  const delay = clamp(rawDelay, 0, Math.max(0.15, sceneDur - 0.65));
  const dur = Math.max(0.35, toFiniteNumber(r.dur) ?? 0.55);
  const rawOpacity = toFiniteNumber(r.opacity);
  const opacity = rawOpacity === undefined || rawOpacity <= 0.05 ? 1 : Math.min(1, rawOpacity);
  const id = typeof r.id === 'string' ? r.id : undefined;

  switch (type) {
    case 'glow':
      return {
        id,
        type: 'glow',
        x: pos.x,
        y: pos.y,
        r: normalizeLength(r.r ?? r.radius ?? r.size, Math.min(width, height), pos.unitMode, 300, 110),
        color: typeof r.color === 'string' && r.color ? r.color : colors.accent,
        delay,
        dur,
        opacity,
      };

    case 'card':
      return {
        id,
        type: 'card',
        x: pos.x,
        y: pos.y,
        w: normalizeLength(r.w ?? r.width, width, pos.unitMode, Math.round(width * 0.72), 140),
        h: normalizeLength(r.h ?? r.height, height, pos.unitMode, isTall ? 380 : 320, 90),
        bg: typeof r.bg === 'string' ? r.bg : colors.cardBg || look.cardBg,
        borderColor: typeof r.borderColor === 'string' ? r.borderColor : look.borderColor,
        radius: toFiniteNumber(r.radius) ?? 28,
        enter: (['slideLeft', 'slideRight', 'pop', 'fade'].includes(String(r.enter))
          ? String(r.enter)
          : 'pop') as 'slideLeft' | 'slideRight' | 'pop' | 'fade',
        delay,
        dur,
        opacity,
      };

    case 'pill': {
      const label = String(r.label ?? r.text ?? r.title ?? 'মূল পয়েন্ট').trim();
      return {
        id,
        type: 'pill',
        x: pos.x,
        y: pos.y,
        label: label || 'মূল পয়েন্ট',
        bg: typeof r.bg === 'string' ? r.bg : undefined,
        color: typeof r.color === 'string' ? r.color : undefined,
        enter: (['pop', 'slideUp', 'fade'].includes(String(r.enter))
          ? String(r.enter)
          : 'pop') as 'pop' | 'slideUp' | 'fade',
        delay,
        dur,
        opacity,
      };
    }

    case 'text': {
      const textVal = String(r.text ?? r.title ?? r.headline ?? r.label ?? '').trim();
      if (!textVal) return null;
      const safeTextColor = ensureContrastTextColor(
        colors.bg,
        typeof r.color === 'string' ? r.color : colors.text,
        look
      );
      const rawSize = toFiniteNumber(r.size ?? r.fontSize);
      const fontSize = rawSize
        ? rawSize < 12
          ? Math.max(28, Math.round(rawSize * 12))
          : clamp(Math.round(rawSize), 26, 130)
        : isTall
          ? 50
          : 56;
      const rawMaxW = toFiniteNumber(r.maxWidth);
      const maxWidth = rawMaxW
        ? rawMaxW <= 1.05
          ? Math.round(rawMaxW * width)
          : rawMaxW <= 100
            ? Math.round((rawMaxW / 100) * width)
            : Math.max(240, Math.round(rawMaxW))
        : Math.round(width * 0.82);

      return {
        id,
        type: 'text',
        x: pos.x,
        y: pos.y,
        text: textVal,
        size: fontSize,
        weight: typeof r.weight === 'number' || typeof r.weight === 'string' ? r.weight : 700,
        align: (['left', 'center', 'right'].includes(String(r.align))
          ? String(r.align)
          : 'center') as 'left' | 'center' | 'right',
        color: safeTextColor,
        maxWidth,
        enter: (['focus', 'typewriter', 'slideUp', 'swap'].includes(String(r.enter))
          ? String(r.enter)
          : 'slideUp') as 'focus' | 'typewriter' | 'slideUp' | 'swap',
        swapWords: Array.isArray(r.swapWords) ? r.swapWords.map(String) : undefined,
        swapInterval: toFiniteNumber(r.swapInterval),
        delay,
        dur,
        opacity,
      };
    }

    case 'counter':
      return {
        id,
        type: 'counter',
        x: pos.x,
        y: pos.y,
        from: toFiniteNumber(r.from) ?? 0,
        to: toFiniteNumber(r.to ?? r.value) ?? 100,
        prefix: typeof r.prefix === 'string' ? r.prefix : undefined,
        suffix: typeof r.suffix === 'string' ? r.suffix : undefined,
        size: clamp(toFiniteNumber(r.size) ?? 88, 36, 160),
        color: typeof r.color === 'string' ? r.color : colors.accent,
        align: (['left', 'center', 'right'].includes(String(r.align))
          ? String(r.align)
          : 'center') as 'left' | 'center' | 'right',
        useBanglaDigits: r.useBanglaDigits !== false,
        delay,
        dur: Math.max(0.6, dur),
        opacity,
      };

    case 'icon3d': {
      const iconRawName = String(r.name ?? r.icon ?? '');
      const resolvedIcon = resolveClayIconName(iconRawName, sceneContext);
      const rawSize = toFiniteNumber(r.size ?? r.r);
      const sizePx = rawSize
        ? rawSize <= 1.05
          ? Math.max(96, Math.round(rawSize * Math.min(width, height)))
          : rawSize <= 100
            ? Math.max(96, Math.round((rawSize / 100) * Math.min(width, height)))
            : clamp(Math.round(rawSize), 64, 420)
        : 165;

      return {
        id,
        type: 'icon3d',
        x: pos.x,
        y: pos.y,
        size: sizePx,
        name: resolvedIcon,
        parts: Array.isArray(r.parts) ? (r.parts as never[]) : undefined,
        color: typeof r.color === 'string' ? r.color : colors.accent,
        enter: (['pop', 'slideUp', 'slideLeft', 'slideRight', 'fade'].includes(String(r.enter))
          ? String(r.enter)
          : 'pop') as 'pop' | 'slideUp' | 'slideLeft' | 'slideRight' | 'fade',
        idleFloat: r.idleFloat !== false,
        delay,
        dur,
        opacity,
      };
    }

    case 'accent': {
      const rawKind = String(inferredKind || r.kind || 'sparkles');
      const kind = (['underline', 'strike', 'rings', 'sparkles', 'glow_pulse'].includes(rawKind)
        ? rawKind
        : 'sparkles') as 'underline' | 'strike' | 'rings' | 'sparkles' | 'glow_pulse';
      const rawCount = toFiniteNumber(r.count);
      const count = rawCount !== undefined ? clamp(Math.round(rawCount), 1, 25) : undefined;
      return {
        id,
        type: 'accent',
        kind,
        x: pos.x,
        y: pos.y,
        w: normalizeLength(r.w ?? r.width, width, pos.unitMode, 340, 120),
        h: normalizeLength(r.h ?? r.height, height, pos.unitMode, 70, 30),
        r: Math.min(
          650,
          normalizeLength(r.r ?? r.radius, Math.min(width, height), pos.unitMode, 140, 60)
        ),
        count,
        color: typeof r.color === 'string' ? r.color : undefined,
        delay,
        dur,
        opacity,
      };
    }

    case 'line': {
      const pts = normalizePoints(r.pts ?? r.points, width, height).map(([px, py]): [number, number] =>
        parentOrigin ? [clamp(parentOrigin.x + px, 60, width - 60), clamp(parentOrigin.y + py, 60, height - 60)] : [px, py]
      );
      if (pts.length < 2) {
        pts.push([Math.round(width * 0.25), cy], [Math.round(width * 0.75), cy]);
      }
      return {
        id,
        type: 'line',
        pts,
        color: typeof r.color === 'string' ? r.color : colors.accent2,
        width: clamp(toFiniteNumber(r.width) ?? 6, 2, 24),
        dashed: Boolean(r.dashed),
        arrowEnd: r.arrowEnd !== false,
        delay,
        dur: Math.max(0.5, dur),
        opacity,
      };
    }

    case 'timeline': {
      const rawNodes = Array.isArray(r.nodes) ? (r.nodes as Record<string, unknown>[]) : [];
      const nodes = rawNodes.map((n, ni) => ({
        label: String(n.label ?? n.title ?? `ধাপ ${ni + 1}`),
        sublabel: typeof n.sublabel === 'string' ? n.sublabel : undefined,
        icon: n.icon ? resolveClayIconName(String(n.icon), sceneContext) : undefined,
      }));
      return {
        id,
        type: 'timeline',
        x: pos.x,
        y: pos.y,
        w: normalizeLength(r.w ?? r.width, width, pos.unitMode, Math.round(width * 0.72), 260),
        labels: Array.isArray(r.labels) ? r.labels.map(String) : undefined,
        nodes: nodes.length > 0 ? nodes : undefined,
        color: typeof r.color === 'string' ? r.color : undefined,
        accentColor: typeof r.accentColor === 'string' ? r.accentColor : colors.accent,
        dashed: Boolean(r.dashed),
        delay,
        dur: Math.max(0.8, dur),
        opacity,
      };
    }

    case 'pathfollow': {
      const pts = normalizePoints(r.pts ?? r.points, width, height);
      if (pts.length < 2) {
        pts.push([Math.round(width * 0.22), cy + 60], [cx, cy - 60], [Math.round(width * 0.78), cy + 60]);
      }
      return {
        id,
        type: 'pathfollow',
        targetId: typeof r.targetId === 'string' ? r.targetId : undefined,
        icon: resolveClayIconName(typeof r.icon === 'string' ? r.icon : '', sceneContext),
        iconSize: clamp(toFiniteNumber(r.iconSize) ?? 135, 64, 300),
        pts,
        autoRotate: Boolean(r.autoRotate),
        flipOnReverse: r.flipOnReverse !== false,
        showTrail: r.showTrail !== false,
        trailColor: typeof r.trailColor === 'string' ? r.trailColor : colors.accent,
        delay,
        dur: Math.max(0.9, dur),
        opacity,
      };
    }

    case 'morph': {
      const rawStages = Array.isArray(r.stages)
        ? (r.stages as Record<string, unknown>[])
        : Array.isArray(r.items)
          ? (r.items as Record<string, unknown>[])
          : [];
      const stages = rawStages.slice(0, 12).map((st, si) => ({
        icon: resolveClayIconName(typeof st.icon === 'string' ? st.icon : '', sceneContext),
        label: String(st.label ?? st.title ?? st.text ?? `ধাপ ${si + 1}`),
        sublabel: typeof st.sublabel === 'string' ? st.sublabel : undefined,
        color: typeof st.color === 'string' ? st.color : undefined,
      }));
      if (stages.length === 0) return null;
      return {
        id,
        type: 'morph',
        x: pos.x,
        y: pos.y,
        w: normalizeLength(r.w ?? r.width, width, pos.unitMode, Math.round(width * 0.74), 260),
        stages,
        connector: (['arrow', 'dna', 'line'].includes(String(r.connector))
          ? String(r.connector)
          : 'arrow') as 'arrow' | 'dna' | 'line',
        delay,
        dur: Math.max(0.8, dur),
        opacity,
      };
    }

    case 'button':
      return {
        id,
        type: 'button',
        x: pos.x,
        y: pos.y,
        label: String(r.label ?? r.text ?? 'আরও জানুন').trim() || 'আরও জানুন',
        bg: typeof r.bg === 'string' ? r.bg : colors.accent,
        color: typeof r.color === 'string' ? r.color : look.isDark ? '#0F1117' : '#FFFFFF',
        clickAtSec: clamp(toFiniteNumber(r.clickAtSec) ?? 1.4, 0.4, Math.max(0.8, sceneDur - 0.3)),
        showCursor: r.showCursor !== false,
        delay,
        dur,
        opacity,
      };
  }
}

export function repairAndParseJson(raw: string): {
  ok: boolean;
  data?: MotionProject;
  error?: string;
  repairedNotes: string[];
} {
  const prep = repairRawJsonText(raw);
  if (prep.error) {
    return { ok: false, error: prep.error, repairedNotes: prep.repairedNotes };
  }

  try {
    const parsed = JSON.parse(prep.text);
    const wrapped = Array.isArray(parsed) ? { scenes: parsed } : parsed;
    const normalized = normalizeProjectSchema(wrapped as Record<string, unknown>);
    return { ok: true, data: normalized, repairedNotes: prep.repairedNotes };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown JSON syntax error';
    return {
      ok: false,
      error: `JSON পার্স করা যায়নি: ${msg}`,
      repairedNotes: prep.repairedNotes,
    };
  }
}

export function repairAndParseScenePlan(
  raw: string,
  defaults?: { title?: string; size?: AspectRatioSize; look?: string }
): {
  ok: boolean;
  data?: ScenePlan;
  totalDurationSec?: number;
  error?: string;
  repairedNotes: string[];
} {
  const prep = repairRawJsonText(raw);
  if (prep.error) {
    return { ok: false, error: prep.error, repairedNotes: prep.repairedNotes };
  }

  try {
    const parsed = JSON.parse(prep.text);
    const obj: Record<string, unknown> = Array.isArray(parsed)
      ? { scenes: parsed }
      : (parsed as Record<string, unknown>);

    const rawList = Array.isArray(obj.scenes)
      ? obj.scenes
      : Array.isArray(obj.beats)
        ? obj.beats
        : Array.isArray(obj.plan)
          ? obj.plan
          : Array.isArray(obj.items)
            ? obj.items
            : [];

    if (rawList.length === 0) {
      return {
        ok: false,
        error: 'Scene Plan JSON-এ কোনো scenes বা beats তালিকা পাওয়া যায়নি।',
        repairedNotes: prep.repairedNotes,
      };
    }

    const size = (['16:9', '9:16', '1:1', '4:5'].includes(String(obj.size))
      ? String(obj.size)
      : defaults?.size || '16:9') as AspectRatioSize;

    const lookId =
      typeof obj.look === 'string' && obj.look.trim()
        ? getLookById(obj.look.trim()).id
        : defaults?.look || 'eggshell-lab';

    const title =
      typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim()
        : defaults?.title || 'নতুন Scene Plan';

    const validSfx = new Set<string>([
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
    ]);

    const scenes: ScenePlanBeat[] = rawList.map((item, idx) => {
      const s = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const voiceText = String(
        s.voiceText ?? s.voice ?? s.narration ?? s.script ?? s.text ?? ''
      ).trim();
      const words = voiceText.split(/\s+/).filter(Boolean).length;
      const rawDur = toFiniteNumber(s.dur ?? s.duration);
      const dur =
        rawDur !== undefined && rawDur >= 0.8
          ? Number(rawDur.toFixed(1))
          : Number(Math.max(2.6, words > 0 ? words / 2.3 + 0.5 : 4.0).toFixed(1));

      const rawName = String(s.name ?? s.beat ?? s.stage ?? '').trim();
      const name =
        rawName ||
        (idx === 0 ? 'Hook' : idx === rawList.length - 1 ? 'CTA Outro' : `Beat ${idx}`);

      const rawText = String(s.text ?? s.headline ?? s.title ?? s.onScreenText ?? '').trim();
      const text = extractHeadlineFromSceneMeta({
        text: rawText,
        voiceText,
        show: typeof s.show === 'string' ? s.show : undefined,
        name,
      });

      const show = String(
        s.show ?? s.visual ?? s.visuals ?? s.description ?? 'ক্লে-শেডেড ভিজ্যুয়াল ও হেডলাইন'
      ).trim();
      const motion = String(
        s.motion ?? s.animation ?? s.camera ?? 'Zoom + Pop Reveal'
      ).trim();
      const sfxCandidate = String(s.sfx || 'pop').trim().toLowerCase();
      const sfx = (validSfx.has(sfxCandidate) ? sfxCandidate : 'pop') as SfxName;

      return {
        id: typeof s.id === 'string' && s.id.trim() ? s.id.trim() : `s${idx + 1}`,
        name,
        dur,
        show,
        text,
        motion,
        voiceText: voiceText || text.replace(/\[|\]/g, ''),
        sfx,
      };
    });

    const totalDurationSec = Number(
      scenes.reduce((acc, sc) => acc + Math.max(0.5, sc.dur), 0).toFixed(1)
    );

    return {
      ok: true,
      data: { title, size, look: lookId, scenes },
      totalDurationSec,
      repairedNotes: prep.repairedNotes,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unknown JSON syntax error';
    return {
      ok: false,
      error: `Scene Plan পার্স করা যায়নি: ${msg}`,
      repairedNotes: prep.repairedNotes,
    };
  }
}

export function normalizeProjectSchema(raw: Record<string, unknown>): MotionProject {
  const lookId = typeof raw.look === 'string' ? raw.look : 'eggshell-lab';
  const look = getLookById(lookId);
  const size = (['16:9', '9:16', '1:1', '4:5'].includes(String(raw.size))
    ? String(raw.size)
    : '16:9') as AspectRatioSize;
  const { width, height } = getVirtualDimensions(size);

  const rawColors = (raw.colors as Record<string, string>) || {};
  const bg = rawColors.bg || look.bg;
  const colors: MotionColors = {
    bg,
    bg2: rawColors.bg2 || look.bg2,
    cardBg: rawColors.cardBg || look.cardBg,
    text: ensureContrastTextColor(bg, rawColors.text, look),
    accent: rawColors.accent || look.accent,
    accent2: rawColors.accent2 || look.accent2,
    danger: rawColors.danger || look.danger,
  };

  const rawMusic = (raw.music as Record<string, string>) || {};
  const mood = (['happy', 'curious', 'dramatic', 'tech', 'off'].includes(rawMusic.mood)
    ? rawMusic.mood
    : 'happy') as MusicMood;

  const rawScenes = Array.isArray(raw.scenes) ? raw.scenes : [];
  const scenes: MotionScene[] = rawScenes.map((s: Record<string, unknown>, idx: number) => {
    const sceneLookId = typeof s.lookOverride === 'string' ? s.lookOverride : look.id;
    const scLook = getLookById(sceneLookId);
    const scColors: MotionColors = s.lookOverride
      ? {
          bg: scLook.bg,
          bg2: scLook.bg2,
          cardBg: scLook.cardBg,
          text: scLook.textPrimary,
          accent: scLook.accent,
          accent2: scLook.accent2,
          danger: scLook.danger,
        }
      : colors;

    const voiceText = String(s.voiceText ?? s.voice ?? s.narration ?? '').trim();
    const words = voiceText.split(/\s+/).filter(Boolean).length;
    const computedDur = words > 0 ? Number((words / 2.3 + 0.4).toFixed(2)) : 4.0;
    const rawDur = toFiniteNumber(s.dur ?? s.duration);
    const dur = rawDur !== undefined && rawDur > 0.5 ? rawDur : computedDur;

    const camRaw = ((s.camera || s.cam) as Record<string, unknown>) || {};
    const rawCamType = String(camRaw.type || '')
      .trim()
      .toLowerCase()
      .replace(/[\s-]+/g, '_');
    const camAlias: Record<string, CameraType> = {
      punch_zoom: 'punch_zoom',
      punch: 'punch_zoom',
      zoom_in: 'zoom_in',
      zoom: 'zoom_in',
      push: 'zoom_in',
      pan_right: 'pan_right',
      panright: 'pan_right',
      pan_left: 'pan_left',
      panleft: 'pan_left',
      wide: 'wide',
      static: 'wide',
    };
    const camType: CameraType = camAlias[rawCamType] || (idx % 2 === 0 ? 'zoom_in' : 'wide');
    const camFrom = clamp(
      toFiniteNumber(camRaw.fromScale ?? camRaw.from ?? camRaw.zoomFrom) ?? 1,
      0.75,
      1.45
    );
    const camTo = clamp(
      toFiniteNumber(camRaw.toScale ?? camRaw.to ?? camRaw.zoomTo ?? camRaw.zoom) ??
        (camType === 'punch_zoom' ? 1.0 : 1.05),
      0.75,
      1.45
    );

    const rawElements = Array.isArray(s.elements)
      ? s.elements
      : Array.isArray(s.els)
        ? s.els
        : Array.isArray(s.items)
          ? s.items
          : Array.isArray(s.layers)
            ? s.layers
            : Array.isArray(s.objects)
              ? s.objects
              : [];

    const name = typeof s.name === 'string' && s.name.trim() ? s.name.trim() : `দৃশ্য ${idx + 1}`;
    const sceneContext = `${name} ${s.text || ''} ${s.show || ''} ${s.motion || ''} ${voiceText}`;

    const normalizedElements: MotionElement[] = [];
    const appendWithChildren = (
      list: unknown[],
      parentOrigin?: { x: number; y: number; w: number; h: number; delay: number },
      depth = 0
    ) => {
      if (depth > 3) return;
      for (const item of list) {
        if (normalizedElements.length >= 120) break;
        const norm = normalizeMotionElement(
          item,
          width,
          height,
          dur,
          scColors,
          scLook,
          sceneContext,
          parentOrigin
        );
        if (!norm) continue;
        normalizedElements.push(norm);

        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          const nested = Array.isArray(obj.children)
            ? obj.children
            : Array.isArray(obj.els)
              ? obj.els
              : Array.isArray(obj.elements)
                ? obj.elements
                : null;
          if (nested && nested.length > 0 && 'x' in norm && 'y' in norm) {
            const pW = 'w' in norm && typeof norm.w === 'number' ? norm.w : Math.round(width * 0.7);
            const pH = 'h' in norm && typeof norm.h === 'number' ? norm.h : 340;
            appendWithChildren(
              nested,
              {
                x: norm.x,
                y: norm.y,
                w: pW,
                h: pH,
                delay: norm.delay ?? 0,
              },
              depth + 1
            );
          }
        }
      }
    };

    appendWithChildren(rawElements);

    const finalElements = hasPrimaryVisualElements(normalizedElements)
      ? normalizedElements
      : buildFallbackElementsForScene(
          {
            name,
            dur,
            voiceText,
            text: typeof s.text === 'string' ? s.text : undefined,
            show: typeof s.show === 'string' ? s.show : undefined,
            motion: typeof s.motion === 'string' ? s.motion : undefined,
          },
          size,
          scLook,
          idx,
          idx === rawScenes.length - 1
        );

    return {
      id: `s${idx + 1}`,
      name,
      dur,
      voiceText,
      camera: {
        type: camType,
        fromScale: camFrom,
        toScale: camTo,
        panX: toFiniteNumber(camRaw.panX) ?? 0,
        panY: toFiniteNumber(camRaw.panY) ?? 0,
      },
      sfx: (typeof s.sfx === 'string' ? s.sfx : 'pop') as SfxName,
      lookOverride: typeof s.lookOverride === 'string' ? s.lookOverride : undefined,
      elements: finalElements,
    };
  });

  if (scenes.length === 0) {
    throw new Error('JSON-এ কোনো scenes পাওয়া যায়নি।');
  }

  return {
    bm: 'free',
    spec: 4,
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title : 'নতুন মোশন ভিডিও',
    size,
    look: look.id,
    blendedLooks: Array.isArray(raw.blendedLooks) ? (raw.blendedLooks as string[]) : undefined,
    colors,
    music: {
      src: rawMusic.src || 'auto',
      mood,
    },
    scenes,
  };
}

export function rebuildProjectVisuals(
  project: MotionProject,
  onlyMissing = false
): MotionProject {
  const nextScenes = project.scenes.map((sc, idx) => {
    if (onlyMissing && hasPrimaryVisualElements(sc.elements)) {
      return sc;
    }
    const lookId =
      sc.lookOverride ||
      (project.blendedLooks?.length ? project.blendedLooks[idx % project.blendedLooks.length] : project.look);
    const scLook = getLookById(lookId);
    const existingTextEl = sc.elements.find((e) => e.type === 'text');
    const existingText =
      existingTextEl && existingTextEl.type === 'text' ? existingTextEl.text : undefined;

    const elements = buildFallbackElementsForScene(
      {
        name: sc.name,
        dur: sc.dur,
        voiceText: sc.voiceText,
        text: existingText,
      },
      project.size,
      scLook,
      idx,
      idx === project.scenes.length - 1
    );
    return {
      ...sc,
      elements,
    };
  });

  return {
    ...project,
    scenes: nextScenes,
  };
}

export function mergeMotionJsonParts(partsRaw: string[]): {
  ok: boolean;
  project?: MotionProject;
  error?: string;
} {
  if (partsRaw.length === 0) {
    return { ok: false, error: 'কোনো Part যোগ করা হয়নি।' };
  }

  let baseProject: MotionProject | null = null;
  const mergedScenes: MotionScene[] = [];

  for (let i = 0; i < partsRaw.length; i++) {
    const res = repairAndParseJson(partsRaw[i]);
    if (!res.ok || !res.data) {
      return { ok: false, error: `Part ${i + 1}-এ সমস্যা: ${res.error}` };
    }
    if (!baseProject) baseProject = res.data;
    for (const sc of res.data.scenes) {
      mergedScenes.push({
        ...sc,
        id: `s${mergedScenes.length + 1}`,
      });
    }
  }

  if (!baseProject) return { ok: false, error: 'মার্জ করা যায়নি।' };
  return {
    ok: true,
    project: {
      ...baseProject,
      scenes: mergedScenes,
    },
  };
}

export function generateStage1Prompt(params: {
  inputMode: InputMode;
  inputText: string;
  size: AspectRatioSize;
  targetSec: number;
  selectedLooks: string[];
}): string {
  const { sceneCount, wordBudget } = getBudgetInfo(params.targetSec);
  const modeNote =
    params.inputMode === 'script'
      ? 'ব্যবহারকারীর দেওয়া স্ক্রিপ্ট হুবহু (verbatim) রেখে প্রতিটি দৃশ্যে ভাগ করুন।'
      : params.inputMode === 'oneline'
        ? 'এই এক লাইনের হুক থেকে কৌতূহলপূর্ণ পুরো এক্সপ্লেইনার স্টোরি তৈরি করুন।'
        : 'এই বিষয়ের ওপর গবেষণাভিত্তিক সহজ ও আকর্ষণীয় বাংলা এক্সপ্লেইনার তৈরি করুন।';

  return `তুমি একজন বিশ্বমানের বাংলা মোশন গ্রাফিক্স ডিরেক্টর। নিচের নির্দেশনা অনুযায়ী Stage 1: Visual Scene Plan তৈরি করো।

ইনপুট (${params.inputMode === 'script' ? 'নিজের লেখা স্ক্রিপ্ট' : params.inputMode === 'oneline' ? 'এক লাইন হুক' : 'বিষয়'}):
"""
${params.inputText}
"""

স্পেসিফিকেশন:
- লক্ষ্য সময়: ${params.targetSec} সেকেন্ড (প্রায় ${sceneCount}টি দৃশ্য, ~${wordBudget} বাংলা শব্দ)
- মাপ (Aspect Ratio): ${params.size}
- ভিজ্যুয়াল থিম (Look): ${params.selectedLooks.join(', ')}
- নির্দেশনা: ${modeNote}
- প্রতি ১.৫ সেকেন্ডে ভিজ্যুয়াল পরিবর্তন রাখো (একই কম্পোজিশন পরপর ২ বার নয়)।

শুধু নিচের JSON ফরম্যাটে আউটপুট দাও:
{
  "title": "ভিডিওর আকর্ষণীয় বাংলা শিরোনাম",
  "size": "${params.size}",
  "look": "${params.selectedLooks[0] || 'eggshell-lab'}",
  "scenes": [
    {
      "id": "s1",
      "name": "Hook",
      "dur": 4.0,
      "show": "ক্যানভাসে কী ভিজ্যুয়াল ও আইকন দেখা যাবে",
      "text": "স্ক্রিনের মূল [হাইলাইট] টেক্সট",
      "motion": "ক্যামেরা ও অ্যানিমেশন কোরিওগ্রাফি",
      "voiceText": "ভয়েসওভারের বাংলা লাইন",
      "sfx": "pop"
    }
  ]
}`;
}

export function generateStage2Prompt(plan: ScenePlan, selectedLooks: string[], musicMood: MusicMood): string {
  const dim = getVirtualDimensions(plan.size);
  const look = getLookById(selectedLooks[0] || plan.look);
  const iconsList = BUILTIN_ICON_NAMES.join(', ');

  return `তুমি একজন deterministic BanglaMotion JSON ইঞ্জিনিয়ার। নিচের অনুমোদিত Scene Plan-কে পূর্ণাঙ্গ "bm": "free", "spec": 4 অ্যানিমেশন JSON-এ রূপান্তর করো।

কঠোর নিয়মাবলি:
1. শুধু বৈধ compact JSON আউটপুট দাও (কোনো ব্যাখ্যা বা markdown ছাড়া)।
2. ভার্চুয়াল ক্যানভাস সাইজ: ${dim.width}x${dim.height} (${plan.size})। সব x, y অবশ্যই ভার্চুয়াল পিক্সেলে দিও।
3. প্রতিটি দৃশ্যের "dur" অবশ্যই wordCount / 2.3 + 0.4 সেকেন্ড হতে হবে এবং কোন এলিমেন্টের delay যেন scene.dur-এর চেয়ে বড় না হয়।
4. ভয়েসওভারে উল্লেখ করা প্রতিটি ধারণার জন্য দৃশ্যমান ভিজ্যুয়াল এলিমেন্ট (icon3d, card, counter, timeline, morph, accent, pathfollow) যোগ করো।
5. Supported element types: glow, card, pill, text (supports [bracket] highlight & swapWords), counter, icon3d, accent (underline/strike/rings/sparkles/glow_pulse), line, timeline, pathfollow, morph, button.
6. Available clay icon3d names: ${iconsList}.
7. Look palette: bg="${look.bg}", bg2="${look.bg2}", text="${look.textPrimary}", accent="${look.accent}", accent2="${look.accent2}", danger="${look.danger}".
8. যদি ভিডিও ৩ মিনিট বা তার বেশি লম্বা হয় এবং আউটপুট বড় হয়, তাহলে {"bm":"free","spec":4,"title":"...","size":"${plan.size}","look":"${look.id}","colors":{...},"music":{"src":"auto","mood":"${musicMood}"},"scenes":[...]} ফরম্যাটে পার্ট ১, পার্ট ২ করে দিতে পারো।

অনুমোদিত Scene Plan:
${JSON.stringify(plan, null, 2)}`;
}

function buildTopicSpecificBeats(rawInput: string, sceneCount: number): {
  voice: string;
  headline: string;
  show: string;
  name: string;
}[] {
  const cleanTitle = rawInput.replace(/[।?!]+$/, '').trim();
  const words = cleanTitle.split(/\s+/).filter(Boolean);
  // Extract core subject terms & contrast clauses (e.g., "কিন্তু", "নাকি", "vs")
  const contrastMatch = cleanTitle.split(/\s+(?:কিন্তু|নাকি|অথবা|vs|versus)\s+/i);
  const subjectA = contrastMatch[0]?.trim() || words.slice(0, Math.min(4, words.length)).join(' ');
  const subjectB = contrastMatch[1]?.replace(/\s*(কেন|কিভাবে|কীভাবে)\s*$/i, '').trim() || '';
  const shortFocus = words.slice(0, Math.min(3, words.length)).join(' ') || 'এই বিষয়টি';

  const blueprint: {
    voice: string;
    headline: string;
    show: string;
    name: string;
  }[] = [
    {
      name: 'Hook',
      headline: ensureBracketHighlight(cleanTitle.length > 44 ? `${subjectA} [কেন?]` : cleanTitle),
      show: subjectB
        ? `Split তুলনা: একপাশে "${subjectA}" আর অন্যপাশে "${subjectB}" আইকন`
        : `হিরো ভিজ্যুয়াল ও প্রশ্নবোধক কার্ড: ${shortFocus}`,
      voice: `${cleanTitle} — এই প্রশ্নটা শুনেই অনেকে অবাক হন! কিন্তু এর পেছনের আসল কারণটা মাত্র কয়েক সেকেন্ডেই পরিষ্কার হয়ে যাবে।`,
    },
    {
      name: 'ভুল ধারণা',
      headline: subjectB ? `[${subjectA}] নাকি ওজন?` : `${shortFocus}: [প্রচলিত ভুল]`,
      show: `লাল ক্রস-আউট কার্ডে "${shortFocus}" নিয়ে প্রচলিত ভুল ধারণা ভাঙা`,
      voice: `সাধারণত আমরা ভাবি ভারী বা বড় কিছু মানেই ভিন্ন ফল — কিন্তু ${subjectA} এর ক্ষেত্রে শুধু চোখে দেখা ওজনই আসল হিসাব নয়।`,
    },
    {
      name: 'মূল সূত্র',
      headline: subjectB ? `[আয়তন] বনাম ঘনত্ব` : `[মূল কারণ] ও বিজ্ঞান`,
      show: `কাউন্টার ও টাইমলাইন: ${shortFocus} বিশ্লেষণের ৩টি মূল ধাপ`,
      voice: subjectB
        ? `এখানেই লুকিয়ে আছে আসল বিজ্ঞান: ${subjectA} আর ${subjectB}-এর গঠনে থাকা ঘনত্ব এবং জায়গা দখলের পার্থক্য পুরো খেলা বদলে দেয়!`
        : `${shortFocus}-এর আসল রহস্য বুঝতে হলে আমাদের ভেতরের গঠন, চাপ ও কার্যপ্রণালির অনুপাত একসাথে মেলাতে হবে।`,
    },
    {
      name: 'প্রক্রিয়া',
      headline: `[ধাপে ধাপে] কীভাবে কাজ করে`,
      show: `অ্যানিমেটেড পাথ-ফলো ও ভিজ্যুয়াল ডায়াগ্রাম: ${shortFocus}`,
      voice: `যখন কোনো বস্তু বা সিস্টেম তার নিজস্ব আকার দিয়ে চারপাশে জায়গা ছড়িয়ে দেয়, তখন বিপরীত দিক থেকে এক শক্তিশালী ভারসাম্য বল তৈরি হয়।`,
    },
    {
      name: 'রূপান্তর',
      headline: `[আকৃতি] বদলালেই ফল বদলায়`,
      show: `মরফ চেইন: ছোট উপাদান -> সঠিক বিন্যাস -> চূড়ান্ত ফলাফল`,
      voice: `অর্থাৎ মূল উপাদান একই থাকলেও শুধু সঠিক নকশা আর বিন্যাসের কারণে ${subjectB ? `${subjectA} সফলভাবে টিকে থাকে` : `${shortFocus} দারুণভাবে কাজ করে`}!`,
    },
    {
      name: 'বাস্তব প্রমাণ',
      headline: `[বাস্তব উদাহরণ] ও ডেটা`,
      show: `স্পটলাইট ক্লে আইকন ও আন্ডারলাইন হাইলাইট`,
      voice: `আধুনিক প্রকৌশল ও গবেষণায় এই একই নীতি ব্যবহার করে বড় বড় সমস্যার নির্ভুল সমাধান তৈরি করা হচ্ছে প্রতিদিন।`,
    },
    {
      name: 'মূল সিদ্ধান্ত',
      headline: `[সংক্ষেপে] আসল উত্তর`,
      show: `দাঁড়িপাল্লা ও গ্রিন চেক-ব্যাজ সহ চূড়ান্ত রায়`,
      voice: subjectB
        ? `তাই আসল উত্তর পরিষ্কার: ${subjectA} জেতে তার নিখুঁত নকশা ও ভারসাম্যের কারণে, আর ${subjectB} পিছিয়ে পড়ে ঘনত্বের চাপে!`
        : `সুতরাং মূল সিদ্ধান্ত একদম স্পষ্ট: ${shortFocus}-এর সাফল্যের পেছনে রয়েছে নিখুঁত ভারসাম্য ও বৈজ্ঞানিক নিয়ম!`,
    },
    {
      name: 'CTA Outro',
      headline: `ভালো লাগলে [শেয়ার] করুন`,
      show: `অ্যানিমেটেড বাটন + কার্সর ক্লিক`,
      voice: `${shortFocus} নিয়ে এই ব্যাখ্যাটি ভালো লাগলে এখনই ভিডিওটি শেয়ার করুন এবং নতুন বিজ্ঞানভিত্তিক গল্প পেতে ফলো করুন।`,
    },
  ];

  const result: { voice: string; headline: string; show: string; name: string }[] = [];
  for (let i = 0; i < sceneCount; i++) {
    if (i < blueprint.length - 1) {
      result.push(blueprint[i]);
    } else if (i === sceneCount - 1) {
      result.push(blueprint[blueprint.length - 1]);
    } else {
      result.push({
        name: `গভীর বিশ্লেষণ ${i}`,
        headline: `${shortFocus} · [পয়েন্ট ${i}]`,
        show: `${shortFocus} সম্পর্কিত অতিরিক্ত তথ্য ও তুলনামূলক কার্ড`,
        voice: `${shortFocus}-এর আরেকটি চমৎকার দিক হলো সময়ের সাথে এর ধারাবাহিক প্রভাব, যা বাস্তব জীবনে সরাসরি চোখে পড়ে।`,
      });
    }
  }
  return result;
}

export function generateBuiltInScenePlan(params: {
  inputMode: InputMode;
  inputText: string;
  size: AspectRatioSize;
  targetSec: number;
  look: string;
}): ScenePlan {
  const raw = params.inputText.trim() || 'ডিম আগে নাকি মুরগি আগে?';
  const { sceneCount } = getBudgetInfo(params.targetSec);
  const sfxCycle: SfxName[] = ['pop', 'strike', 'chime', 'whoosh', 'sparkle', 'ding', 'success', 'click'];

  if (params.inputMode === 'script') {
    const sentences = raw
      .split(/(?<=[।?!.\n])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    const chunks: string[] = [];
    if (sentences.length >= 3) {
      const groupSize = Math.max(1, Math.ceil(sentences.length / Math.max(sceneCount, 4)));
      for (let i = 0; i < sentences.length; i += groupSize) {
        chunks.push(sentences.slice(i, i + groupSize).join(' '));
      }
    } else {
      const words = raw.split(/\s+/);
      const perBeat = Math.max(6, Math.ceil(words.length / Math.max(3, sceneCount)));
      for (let i = 0; i < words.length; i += perBeat) {
        chunks.push(words.slice(i, i + perBeat).join(' '));
      }
    }

    const compositions = [
      'Split Comparison + Swap Hook',
      'Myth Bust Card + Strike-Through',
      'Big Counter + Horizontal Timeline',
      'Map Route + Path Follow',
      'DNA / Process Morph Chain',
      'Hero Clay Icon + Underline Highlight',
      'Verdict Card + Balance Scale',
      'CTA Button + Animated Cursor',
    ];

    const scenes: ScenePlanBeat[] = chunks.map((voice, idx) => {
      const words = voice.split(/\s+/).filter(Boolean);
      const dur = Number(Math.max(2.6, Math.min(9.5, words.length / 2.3 + 0.5)).toFixed(1));
      const shortText = extractHeadlineFromSceneMeta({ voiceText: voice });
      const isLast = idx === chunks.length - 1;
      const isFirst = idx === 0;

      return {
        id: `s${idx + 1}`,
        name: isFirst ? 'Hook' : isLast ? 'CTA Outro' : idx === chunks.length - 2 ? 'Verdict' : `Beat ${idx}`,
        dur,
        show: compositions[idx % compositions.length],
        text: shortText,
        motion: idx % 2 === 0 ? 'Punch Zoom + Pop Icon' : 'Pan Camera + Staggered Reveal',
        voiceText: voice,
        sfx: isLast ? 'click' : sfxCycle[idx % sfxCycle.length],
      };
    });

    return {
      title: raw.length > 52 ? raw.slice(0, 52) + '...' : raw,
      size: params.size,
      look: params.look,
      scenes,
    };
  }

  const beats = buildTopicSpecificBeats(raw, sceneCount);
  const scenes: ScenePlanBeat[] = beats.map((b, idx) => {
    const words = b.voice.split(/\s+/).filter(Boolean);
    const dur = Number(Math.max(2.8, Math.min(8.5, words.length / 2.3 + 0.5)).toFixed(1));
    const isLast = idx === beats.length - 1;

    return {
      id: `s${idx + 1}`,
      name: b.name,
      dur,
      show: b.show,
      text: b.headline,
      motion: idx % 2 === 0 ? 'Punch Zoom + Pop Icon' : 'Pan Camera + Staggered Reveal',
      voiceText: b.voice,
      sfx: isLast ? 'click' : sfxCycle[idx % sfxCycle.length],
    };
  });

  return {
    title: raw.length > 52 ? raw.slice(0, 52) + '...' : raw,
    size: params.size,
    look: params.look,
    scenes,
  };
}

export function compileScenePlanToProject(
  plan: ScenePlan,
  selectedLooks: string[],
  musicMood: MusicMood,
  introOutro?: { enabled: boolean; brandName: string; brandBadge: string }
): MotionProject {
  const primaryLook = getLookById(selectedLooks[0] || plan.look || 'eggshell-lab');
  const { width, height } = getVirtualDimensions(plan.size);
  const isTall = height > width;
  const cx = Math.round(width / 2);
  const cy = Math.round(height / 2);

  const scenes: MotionScene[] = plan.scenes.map((beat, idx) => {
    const icons = pickIconsForText(`${beat.name} ${beat.text} ${beat.show} ${beat.voiceText}`, idx);
    const sceneLookId =
      selectedLooks.length > 1 ? selectedLooks[idx % selectedLooks.length] : primaryLook.id;
    const scLook = getLookById(sceneLookId);
    const pattern = idx % 8;
    const elements: MotionElement[] = [];

    elements.push({
      type: 'glow',
      x: cx,
      y: cy - Math.round(height * 0.04),
      r: Math.round(Math.min(width, height) * 0.38),
      color: scLook.accent,
      delay: 0,
    });

    elements.push({
      type: 'pill',
      x: cx,
      y: isTall ? 210 : 135,
      label: `${beat.name} · ধাপ ${idx + 1}`,
      delay: 0.05,
    });

    const headlineText = ensureBracketHighlight(beat.text);

    if (pattern === 0) {
      const offset = isTall ? 230 : 410;
      const cardY = isTall ? cy - 20 : cy + 40;
      elements.push(
        {
          type: 'text',
          x: cx,
          y: isTall ? 380 : 255,
          text: headlineText,
          size: isTall ? 56 : 64,
          weight: 800,
          maxWidth: width * 0.84,
          enter: 'focus',
          delay: 0.12,
        },
        {
          type: 'card',
          x: isTall ? cx : cx - offset,
          y: isTall ? cardY - 190 : cardY,
          w: isTall ? 780 : 520,
          h: isTall ? 300 : 390,
          enter: 'slideLeft',
          delay: 0.18,
        },
        {
          type: 'card',
          x: isTall ? cx : cx + offset,
          y: isTall ? cardY + 190 : cardY,
          w: isTall ? 780 : 520,
          h: isTall ? 300 : 390,
          enter: 'slideRight',
          delay: 0.24,
        },
        {
          type: 'icon3d',
          x: isTall ? cx - 190 : cx - offset,
          y: isTall ? cardY - 190 : cardY - 30,
          size: isTall ? 160 : 200,
          name: icons[0],
          enter: 'pop',
          delay: 0.3,
        },
        {
          type: 'icon3d',
          x: isTall ? cx - 190 : cx + offset,
          y: isTall ? cardY + 190 : cardY - 30,
          size: isTall ? 160 : 200,
          name: icons[1],
          enter: 'pop',
          delay: 0.38,
        },
        {
          type: 'accent',
          kind: 'sparkles',
          x: cx,
          y: cardY,
          r: 130,
          color: scLook.accent,
          delay: 0.5,
        }
      );
    } else if (pattern === 1) {
      elements.push(
        {
          type: 'card',
          x: cx,
          y: cy - 80,
          w: Math.round(width * 0.72),
          h: 250,
          enter: 'pop',
          delay: 0.12,
        },
        {
          type: 'icon3d',
          x: cx - Math.round(width * 0.2),
          y: cy - 80,
          size: 150,
          name: 'warning',
          enter: 'slideLeft',
          delay: 0.2,
        },
        {
          type: 'text',
          x: cx + 70,
          y: cy - 80,
          text: 'প্রচলিত ভুল ধারণা',
          size: isTall ? 46 : 52,
          weight: 800,
          delay: 0.25,
        },
        {
          type: 'accent',
          kind: 'strike',
          x: cx,
          y: cy - 80,
          w: Math.round(width * 0.56),
          h: 80,
          color: scLook.danger,
          delay: 0.65,
        },
        {
          type: 'icon3d',
          x: cx,
          y: cy + 165,
          size: 155,
          name: icons[0],
          enter: 'pop',
          delay: 0.8,
        },
        {
          type: 'text',
          x: cx,
          y: cy + 310,
          text: headlineText,
          size: isTall ? 44 : 48,
          weight: 700,
          maxWidth: width * 0.82,
          enter: 'slideUp',
          delay: 0.95,
        }
      );
    } else if (pattern === 2) {
      elements.push(
        {
          type: 'counter',
          x: cx,
          y: isTall ? 420 : 280,
          from: 0,
          to: 100 + idx * 45,
          suffix: '% বিশ্লেষিত',
          size: isTall ? 88 : 96,
          color: scLook.accent2,
          delay: 0.15,
          dur: 1.2,
        },
        {
          type: 'text',
          x: cx,
          y: isTall ? 560 : 410,
          text: headlineText,
          size: isTall ? 46 : 48,
          maxWidth: width * 0.82,
          delay: 0.35,
        },
        {
          type: 'timeline',
          x: cx,
          y: isTall ? 1050 : 700,
          w: Math.round(width * 0.72),
          accentColor: scLook.accent,
          delay: 0.55,
          dur: 1.5,
          nodes: [
            { label: 'পর্যবেক্ষণ', icon: icons[0] },
            { label: 'বিশ্লেষণ', icon: icons[1] },
            { label: 'সিদ্ধান্ত', icon: 'check_badge' },
          ],
        }
      );
    } else if (pattern === 3) {
      const yBase = cy + 80;
      const leftX = Math.round(width * 0.22);
      const rightX = Math.round(width * 0.78);
      elements.push(
        {
          type: 'text',
          x: cx,
          y: isTall ? 420 : 270,
          text: headlineText,
          size: isTall ? 50 : 54,
          weight: 800,
          maxWidth: width * 0.84,
          delay: 0.12,
        },
        {
          type: 'card',
          x: cx,
          y: yBase,
          w: Math.round(width * 0.78),
          h: isTall ? 460 : 420,
          enter: 'fade',
          delay: 0.2,
        },
        { type: 'icon3d', x: leftX, y: yBase, size: 140, name: icons[1], enter: 'pop', delay: 0.3 },
        { type: 'icon3d', x: rightX, y: yBase, size: 140, name: 'target', enter: 'pop', delay: 0.5 },
        {
          type: 'pathfollow',
          icon: icons[0],
          iconSize: 135,
          pts: [
            [leftX + 40, yBase],
            [cx, yBase - 110],
            [rightX - 40, yBase],
          ],
          flipOnReverse: true,
          showTrail: true,
          trailColor: scLook.accent,
          delay: 0.45,
          dur: Math.max(1.6, beat.dur * 0.6),
        }
      );
    } else if (pattern === 4) {
      elements.push(
        {
          type: 'text',
          x: cx,
          y: isTall ? 420 : 270,
          text: headlineText,
          size: isTall ? 50 : 54,
          weight: 800,
          maxWidth: width * 0.84,
          delay: 0.12,
        },
        {
          type: 'morph',
          x: cx,
          y: cy + 80,
          w: Math.round(width * 0.74),
          connector: 'arrow',
          delay: 0.35,
          stages: [
            { icon: icons[0], label: 'কারণ', color: scLook.accent },
            { icon: icons[1], label: 'প্রক্রিয়া', color: scLook.accent2 },
            { icon: 'check_badge', label: 'সমাধান', color: '#10B981' },
          ],
        }
      );
    } else if (pattern === 5) {
      elements.push(
        { type: 'accent', kind: 'rings', x: cx, y: cy - 80, r: 170, color: scLook.accent, delay: 0.2 },
        { type: 'icon3d', x: cx, y: cy - 80, size: 220, name: icons[0], enter: 'pop', delay: 0.15 },
        {
          type: 'text',
          x: cx,
          y: cy + 165,
          text: headlineText,
          size: isTall ? 52 : 58,
          weight: 800,
          maxWidth: width * 0.82,
          enter: 'slideUp',
          delay: 0.4,
        },
        {
          type: 'accent',
          kind: 'underline',
          x: cx,
          y: cy + 230,
          w: Math.round(width * 0.42),
          color: scLook.accent,
          delay: 0.75,
        }
      );
    } else if (pattern === 6) {
      elements.push(
        { type: 'accent', kind: 'glow_pulse', x: cx, y: cy, r: 300, color: '#10B981', delay: 0 },
        {
          type: 'card',
          x: cx,
          y: cy + 30,
          w: Math.round(width * 0.74),
          h: isTall ? 580 : 520,
          enter: 'pop',
          delay: 0.12,
        },
        { type: 'icon3d', x: cx, y: cy - 85, size: 175, name: 'scale_balance', enter: 'pop', delay: 0.25 },
        {
          type: 'text',
          x: cx,
          y: cy + 115,
          text: headlineText,
          size: isTall ? 50 : 56,
          weight: 800,
          maxWidth: width * 0.64,
          enter: 'focus',
          delay: 0.4,
        }
      );
    } else {
      elements.push(
        { type: 'icon3d', x: cx, y: cy - 170, size: 175, name: icons[0] || 'rocket', enter: 'pop', delay: 0.15 },
        {
          type: 'text',
          x: cx,
          y: cy + 10,
          text: headlineText,
          size: isTall ? 48 : 54,
          weight: 800,
          maxWidth: width * 0.82,
          enter: 'slideUp',
          delay: 0.3,
        },
        {
          type: 'button',
          x: cx,
          y: cy + 190,
          label: 'সাবস্ক্রাইব ও শেয়ার করুন',
          bg: scLook.accent,
          color: scLook.isDark ? '#0F1117' : '#FFFFFF',
          clickAtSec: Math.min(2.0, beat.dur * 0.55),
          showCursor: true,
          delay: 0.45,
        }
      );
    }

    return {
      id: beat.id,
      name: beat.name,
      dur: beat.dur,
      voiceText: beat.voiceText,
      camera: {
        type: idx === 0 ? 'punch_zoom' : idx % 3 === 1 ? 'pan_right' : 'zoom_in',
        fromScale: idx === 0 ? 1.07 : 1,
        toScale: idx === 0 ? 1.0 : 1.05,
      },
      sfx: beat.sfx,
      lookOverride: selectedLooks.length > 1 ? sceneLookId : undefined,
      elements,
    };
  });

  void LOOK_THEMES;

  return {
    bm: 'free',
    spec: 4,
    title: plan.title,
    size: plan.size,
    look: primaryLook.id,
    blendedLooks: selectedLooks.length > 1 ? selectedLooks : undefined,
    colors: {
      bg: primaryLook.bg,
      bg2: primaryLook.bg2,
      cardBg: primaryLook.cardBg,
      text: primaryLook.textPrimary,
      accent: primaryLook.accent,
      accent2: primaryLook.accent2,
      danger: primaryLook.danger,
    },
    music: {
      src: 'auto',
      mood: musicMood,
    },
    introOutro: introOutro
      ? {
          enabled: introOutro.enabled,
          brandName: introOutro.brandName,
          badgeText: introOutro.brandBadge,
        }
      : undefined,
    scenes,
  };
}

export function cleanVoiceNarrationLine(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw
    // Strip bracketed scene/beat/timestamp/duration headers like "[16. Habit Math — 4.75s]", "[দৃশ্য ২ — ৪s]", "[00:15]"
    .replace(
      /\[\s*(?:[\d০-৯]+\s*[.):\-–—]|(?:scene|beat|hook|intro|outro|cta|দৃশ্য)\b)[^\]]*\]/gi,
      ' '
    )
    .replace(/\[\s*[^\]]*?(?:—|-|–)\s*[\d০-৯]+(?:\.[\d০-৯]+)?\s*(?:s|sec|সেকেন্ড|m|min)\s*\]/gi, ' ')
    .replace(/\[\s*\d{1,2}:\d{2}(?::\d{2})?\s*\]/g, ' ')
    // Strip parenthetical duration tags like "(4.75s)" or "(৫ সেকেন্ড)"
    .replace(/\(\s*[\d০-৯]+(?:\.[\d০-৯]+)?\s*(?:s|sec|সেকেন্ড)\s*\)/gi, ' ');

  const cleanedLines = text
    .split(/\r?\n/)
    .map((line) =>
      line
        // Strip leading scene/beat labels like "Scene 1:", "Beat 2 -", "দৃশ্য ৩:"
        .replace(/^\s*(?:scene|beat|hook|intro|outro|cta|দৃশ্য)\s*[\d০-৯]*\s*[:\-—–.]\s*/i, '')
        // Strip leading numbered English scene headings like "16. Habit Math — "
        .replace(/^\s*[\d০-৯]{1,3}\.\s+[A-Za-z][A-Za-z0-9\s,'"&/]{1,40}\s*(?:—|-|–|:)\s*/g, '')
        // Strip remaining formatting brackets [ and ] around highlight words
        .replace(/\[|\]/g, '')
        .replace(/[ \t]+/g, ' ')
        .trim()
    )
    .filter(Boolean);

  return cleanedLines.join(' ').trim();
}

export function extractVoiceScript(project: MotionProject): string {
  if (!project || !Array.isArray(project.scenes)) return '';
  return project.scenes
    .map((s) => cleanVoiceNarrationLine(s?.voiceText || ''))
    .filter(Boolean)
    .join('\n');
}
