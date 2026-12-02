import { resolveClayIconName } from './clayIcons';
import {
  AspectRatioSize,
  LookTheme,
  MotionElement,
  ScenePlanBeat,
} from '../types/motion';

export function getVirtualDimensions(size: AspectRatioSize): { width: number; height: number } {
  switch (size) {
    case '9:16':
      return { width: 1080, height: 1920 };
    case '1:1':
      return { width: 1080, height: 1080 };
    case '4:5':
      return { width: 1080, height: 1350 };
    case '16:9':
    default:
      return { width: 1920, height: 1080 };
  }
}

function parseHexRgb(hex?: string): [number, number, number] | null {
  if (!hex || typeof hex !== 'string') return null;
  const clean = hex.trim().replace('#', '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return Number.isNaN(r) ? null : [r, g, b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return Number.isNaN(r) ? null : [r, g, b];
  }
  return null;
}

function relativeLuminance(rgb: [number, number, number]): number {
  const [r, g, b] = rgb.map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function ensureContrastTextColor(
  bgHex: string,
  candidateTextHex: string | undefined,
  look: LookTheme
): string {
  const bgRgb = parseHexRgb(bgHex) || parseHexRgb(look.bg);
  const txtRgb = parseHexRgb(candidateTextHex);
  if (!bgRgb || !txtRgb) return look.textPrimary;

  const l1 = relativeLuminance(bgRgb);
  const l2 = relativeLuminance(txtRgb);
  const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  if (ratio < 3.0) {
    return look.textPrimary;
  }
  return candidateTextHex as string;
}

export function pickIconsForText(text: string, idx: number): string[] {
  const lower = text.toLowerCase();
  const matches: string[] = [];

  const pushUnique = (name: string) => {
    if (!matches.includes(name)) matches.push(name);
  };

  if (/জাহাজ|নৌকা|ship|boat|vessel|titanic/.test(lower)) pushUnique('ship');
  if (/পানি|জল|সমুদ্র|ঢেউ|ভাস|ডুব|water|wave|ocean|float|sink|buoyancy/.test(lower)) pushUnique('water_wave');
  if (/লোহা|ইস্পাত|পেরেক|ধাতু|iron|steel|nail|metal|density|ঘনত্ব|ওজন/.test(lower)) pushUnique('iron_block');
  if (/আর্কিমিডিস|ভারসাম্য|ওজন|তুলনা|scale|balance|archimedes/.test(lower)) pushUnique('scale_balance');
  if (/ডিম|egg/.test(lower)) {
    pushUnique('egg');
    pushUnique('cracked_egg');
  }
  if (/মুরগি|hen|চিক|পাখি/.test(lower)) {
    pushUnique('hen');
    pushUnique('chick');
  }
  if (/ডাইনোসর|ইতিহাস|পুরোনো|dino/.test(lower)) {
    pushUnique('dinosaur');
    pushUnique('clock');
  }
  if (/জিন|ডিএনএ|dna|বিজ্ঞান|গবেষণা|পদার্থ|science|physics|lab/.test(lower)) {
    pushUnique('flask');
    pushUnique('atom');
  }
  if (/পৃথিবী|দেশ|মানচিত্র|এশিয়া|যাত্রা|globe|world/.test(lower)) {
    pushUnique('globe');
    pushUnique('map_pin');
  }
  if (/টাকা|অর্থ|বিনিয়োগ|ব্যবসা|আয়|money|coin/.test(lower)) {
    pushUnique('coin');
    pushUnique('chart_up');
  }
  if (/মস্তিষ্ক|বুদ্ধি|চিন্তা|মন|brain/.test(lower)) {
    pushUnique('brain');
    pushUnique('lightbulb');
  }
  if (/রকেট|দ্রুত|শুরু|ভবিষ্যৎ|প্রযুক্তি|rocket|tech/.test(lower)) {
    pushUnique('rocket');
    pushUnique('laptop');
  }
  if (/সতর্ক|ভুল|মিথ|না|myth|wrong|warning/.test(lower)) {
    pushUnique('warning');
    pushUnique('magnifying_glass');
  }
  if (/রায়|প্রমাণ|সঠিক|জয়|verdict|proof|check/.test(lower)) {
    pushUnique('scale_balance');
    pushUnique('check_badge');
  }
  if (/কেন|কীভাবে|প্রশ্ন|রহস্য|why|how|\?/.test(lower)) {
    pushUnique('question_mark');
  }

  if (matches.length === 0) {
    pushUnique(resolveClayIconName('', text));
  }

  const fallbackPool = [
    'lightbulb',
    'flask',
    'scale_balance',
    'chart_up',
    'rocket',
    'globe',
    'brain',
    'target',
    'check_badge',
    'book',
  ];
  while (matches.length < 3) {
    pushUnique(fallbackPool[(idx + matches.length) % fallbackPool.length]);
  }
  return matches.slice(0, 3);
}

export function ensureBracketHighlight(rawText: string): string {
  const cleaned = rawText.trim();
  if (!cleaned) return '[মূল পয়েন্ট]';
  if (/\[[^\]]+\]/.test(cleaned)) return cleaned;

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length <= 2) return `[${cleaned}]`;
  const mid = Math.min(words.length - 1, Math.max(1, Math.floor(words.length / 2)));
  return words
    .map((w, i) => (i === mid ? `[${w}]` : w))
    .join(' ');
}

export function extractHeadlineFromSceneMeta(meta: {
  text?: string;
  voiceText?: string;
  show?: string;
  name?: string;
}): string {
  if (meta.text && meta.text.trim()) {
    return ensureBracketHighlight(meta.text.trim());
  }
  const source = (meta.voiceText || meta.show || meta.name || '').trim();
  if (!source) return '[গুরুত্বপূর্ণ তথ্য]';
  const firstClause = source.split(/[।?!,\n]/)[0].trim() || source;
  const words = firstClause.split(/\s+/).filter(Boolean);
  const clipped = words.slice(0, 7).join(' ');
  return ensureBracketHighlight(clipped);
}

export function hasPrimaryVisualElements(elements: MotionElement[]): boolean {
  if (!Array.isArray(elements) || elements.length === 0) return false;
  return elements.some(
    (el) =>
      el &&
      (el.type === 'text' ||
        el.type === 'icon3d' ||
        el.type === 'counter' ||
        el.type === 'timeline' ||
        el.type === 'morph' ||
        el.type === 'button' ||
        el.type === 'card')
  );
}

export function buildFallbackElementsForScene(
  beat: Pick<ScenePlanBeat, 'name' | 'dur' | 'voiceText'> & {
    text?: string;
    show?: string;
    motion?: string;
  },
  size: AspectRatioSize,
  scLook: LookTheme,
  idx: number,
  isLastScene = false
): MotionElement[] {
  const { width, height } = getVirtualDimensions(size);
  const isTall = height > width;
  const cx = Math.round(width / 2);
  const cy = Math.round(height / 2);

  const context = `${beat.name || ''} ${beat.text || ''} ${beat.show || ''} ${beat.motion || ''} ${beat.voiceText || ''}`;
  const icons = pickIconsForText(context, idx);
  const headline = extractHeadlineFromSceneMeta(beat);
  const pattern = isLastScene ? 7 : idx % 7;
  const dur = Math.max(1.5, beat.dur || 4);
  const elements: MotionElement[] = [];

  elements.push({
    type: 'glow',
    x: cx,
    y: cy - Math.round(height * 0.04),
    r: Math.round(Math.min(width, height) * 0.4),
    color: scLook.accent,
    delay: 0,
    opacity: 1,
  });

  elements.push({
    type: 'pill',
    x: cx,
    y: isTall ? 210 : 125,
    label: `${beat.name || `ধাপ ${idx + 1}`}`,
    delay: 0.04,
    opacity: 1,
  });

  if (pattern === 0) {
    // Split Comparison + Dual Clay Icons
    const offset = isTall ? 230 : 410;
    const cardY = isTall ? cy + 10 : cy + 45;
    elements.push(
      {
        type: 'text',
        x: cx,
        y: isTall ? 385 : 245,
        text: headline,
        size: isTall ? 54 : 62,
        weight: 800,
        maxWidth: width * 0.84,
        enter: 'focus',
        delay: 0.1,
      },
      {
        type: 'card',
        x: isTall ? cx : cx - offset,
        y: isTall ? cardY - 190 : cardY,
        w: isTall ? 780 : 520,
        h: isTall ? 290 : 380,
        enter: 'slideLeft',
        delay: 0.16,
      },
      {
        type: 'card',
        x: isTall ? cx : cx + offset,
        y: isTall ? cardY + 190 : cardY,
        w: isTall ? 780 : 520,
        h: isTall ? 290 : 380,
        enter: 'slideRight',
        delay: 0.22,
      },
      {
        type: 'icon3d',
        x: isTall ? cx : cx - offset,
        y: isTall ? cardY - 190 : cardY - 20,
        size: isTall ? 165 : 205,
        name: icons[0],
        enter: 'pop',
        delay: 0.26,
      },
      {
        type: 'icon3d',
        x: isTall ? cx : cx + offset,
        y: isTall ? cardY + 190 : cardY - 20,
        size: isTall ? 165 : 205,
        name: icons[1],
        enter: 'pop',
        delay: 0.34,
      },
      {
        type: 'accent',
        kind: 'sparkles',
        x: cx,
        y: cardY,
        r: 135,
        color: scLook.accent,
        delay: 0.42,
      }
    );
  } else if (pattern === 1) {
    // Styled Card + Hero Clay Icon + Underline
    elements.push(
      {
        type: 'card',
        x: cx,
        y: cy + 20,
        w: Math.round(width * 0.78),
        h: isTall ? 680 : 520,
        enter: 'pop',
        delay: 0.1,
      },
      {
        type: 'accent',
        kind: 'rings',
        x: cx,
        y: cy - 95,
        r: 165,
        color: scLook.accent,
        delay: 0.15,
      },
      {
        type: 'icon3d',
        x: cx,
        y: cy - 95,
        size: isTall ? 200 : 215,
        name: icons[0],
        enter: 'pop',
        delay: 0.18,
      },
      {
        type: 'text',
        x: cx,
        y: cy + 145,
        text: headline,
        size: isTall ? 50 : 54,
        weight: 800,
        maxWidth: width * 0.68,
        enter: 'slideUp',
        delay: 0.28,
      },
      {
        type: 'accent',
        kind: 'underline',
        x: cx,
        y: cy + 225,
        w: Math.round(width * 0.42),
        color: scLook.accent,
        delay: 0.55,
      }
    );
  } else if (pattern === 2) {
    // Timeline Process Flow
    elements.push(
      {
        type: 'text',
        x: cx,
        y: isTall ? 410 : 255,
        text: headline,
        size: isTall ? 50 : 56,
        weight: 800,
        maxWidth: width * 0.84,
        enter: 'focus',
        delay: 0.1,
      },
      {
        type: 'card',
        x: cx,
        y: cy + 75,
        w: Math.round(width * 0.82),
        h: isTall ? 500 : 410,
        enter: 'fade',
        delay: 0.15,
      },
      {
        type: 'timeline',
        x: cx,
        y: cy + 90,
        w: Math.round(width * 0.68),
        accentColor: scLook.accent,
        delay: 0.3,
        dur: Math.min(1.5, dur * 0.55),
        nodes: [
          { label: 'পর্যবেক্ষণ', icon: icons[0] },
          { label: 'বিশ্লেষণ', icon: icons[1] },
          { label: 'সিদ্ধান্ত', icon: icons[2] || 'check_badge' },
        ],
      }
    );
  } else if (pattern === 3) {
    // Path Follow Showcase
    const yBase = cy + 80;
    const leftX = Math.round(width * 0.22);
    const rightX = Math.round(width * 0.78);
    elements.push(
      {
        type: 'text',
        x: cx,
        y: isTall ? 400 : 255,
        text: headline,
        size: isTall ? 50 : 54,
        weight: 800,
        maxWidth: width * 0.84,
        delay: 0.1,
      },
      {
        type: 'card',
        x: cx,
        y: yBase,
        w: Math.round(width * 0.8),
        h: isTall ? 450 : 410,
        enter: 'fade',
        delay: 0.16,
      },
      { type: 'icon3d', x: leftX, y: yBase, size: 145, name: icons[1], enter: 'pop', delay: 0.22 },
      { type: 'icon3d', x: rightX, y: yBase, size: 145, name: 'target', enter: 'pop', delay: 0.32 },
      {
        type: 'pathfollow',
        icon: icons[0],
        iconSize: 135,
        pts: [
          [leftX + 45, yBase],
          [cx, yBase - 110],
          [rightX - 45, yBase],
        ],
        flipOnReverse: true,
        showTrail: true,
        trailColor: scLook.accent,
        delay: 0.4,
        dur: Math.max(1.4, dur * 0.6),
      }
    );
  } else if (pattern === 4) {
    // Morph Chain
    elements.push(
      {
        type: 'text',
        x: cx,
        y: isTall ? 400 : 255,
        text: headline,
        size: isTall ? 50 : 56,
        weight: 800,
        maxWidth: width * 0.84,
        delay: 0.1,
      },
      {
        type: 'morph',
        x: cx,
        y: cy + 80,
        w: Math.round(width * 0.74),
        connector: 'arrow',
        delay: 0.24,
        stages: [
          { icon: icons[0], label: 'মূল কারণ', color: scLook.accent },
          { icon: icons[1], label: 'প্রক্রিয়া', color: scLook.accent2 },
          { icon: 'check_badge', label: 'ফলাফল', color: '#10B981' },
        ],
      }
    );
  } else if (pattern === 5) {
    // Spotlight Verdict Card
    elements.push(
      { type: 'accent', kind: 'glow_pulse', x: cx, y: cy, r: 300, color: scLook.accent2, delay: 0 },
      {
        type: 'card',
        x: cx,
        y: cy + 25,
        w: Math.round(width * 0.76),
        h: isTall ? 600 : 510,
        enter: 'pop',
        delay: 0.1,
      },
      { type: 'icon3d', x: cx, y: cy - 95, size: 185, name: icons[0], enter: 'pop', delay: 0.2 },
      {
        type: 'text',
        x: cx,
        y: cy + 120,
        text: headline,
        size: isTall ? 50 : 54,
        weight: 800,
        maxWidth: width * 0.64,
        enter: 'focus',
        delay: 0.3,
      },
      {
        type: 'accent',
        kind: 'sparkles',
        x: cx,
        y: cy - 95,
        r: 145,
        color: scLook.accent,
        delay: 0.45,
      }
    );
  } else {
    // CTA / Summary Card
    elements.push(
      { type: 'icon3d', x: cx, y: cy - 170, size: 175, name: icons[0] || 'rocket', enter: 'pop', delay: 0.1 },
      {
        type: 'text',
        x: cx,
        y: cy + 10,
        text: headline,
        size: isTall ? 48 : 54,
        weight: 800,
        maxWidth: width * 0.82,
        enter: 'slideUp',
        delay: 0.22,
      },
      {
        type: 'button',
        x: cx,
        y: cy + 185,
        label: isLastScene ? 'সাবস্ক্রাইব ও শেয়ার করুন' : 'পরবর্তী ধাপ দেখুন',
        bg: scLook.accent,
        color: scLook.isDark ? '#0F1117' : '#FFFFFF',
        clickAtSec: Math.min(1.8, dur * 0.5),
        showCursor: true,
        delay: 0.35,
      }
    );
  }

  return elements;
}
