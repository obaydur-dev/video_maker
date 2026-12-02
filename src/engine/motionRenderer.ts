import { getLookById } from '../data/looks';
import { drawClayIcon } from './clayIcons';
import {
  buildFallbackElementsForScene,
  ensureContrastTextColor,
  getVirtualDimensions,
  hasPrimaryVisualElements,
} from './sceneFallback';
import {
  AspectRatioSize,
  LookTheme,
  MotionColors,
  MotionElement,
  MotionProject,
  MotionScene,
  SubtitleStyle,
  TimelineNode,
} from '../types/motion';

export { getVirtualDimensions };

export interface SrtCue {
  start: number;
  end: number;
  text: string;
}

export interface RenderOptions {
  showSafeZone?: boolean;
  subtitleEnabled?: boolean;
  subtitleStyle?: SubtitleStyle;
  srtCues?: SrtCue[];
  logoIntroEnabled?: boolean;
  brandName?: string;
  brandBadge?: string;
}

export function reflowProjectToSize(project: MotionProject, newSize: AspectRatioSize): MotionProject {
  if (project.size === newSize) return project;
  const oldDim = getVirtualDimensions(project.size);
  const newDim = getVirtualDimensions(newSize);
  const sx = newDim.width / oldDim.width;
  const sy = newDim.height / oldDim.height;
  const sUniform = Math.min(sx, sy);

  const mapPt = (pt: [number, number]): [number, number] => [
    Math.round(pt[0] * sx),
    Math.round(pt[1] * sy),
  ];

  const scenes = project.scenes.map((scene) => ({
    ...scene,
    elements: scene.elements.map((el) => {
      const cloned = { ...el } as MotionElement;
      if ('x' in cloned && typeof cloned.x === 'number') cloned.x = Math.round(cloned.x * sx);
      if ('y' in cloned && typeof cloned.y === 'number') cloned.y = Math.round(cloned.y * sy);
      if ('w' in cloned && typeof cloned.w === 'number') cloned.w = Math.round(cloned.w * sx);
      if ('h' in cloned && typeof cloned.h === 'number') cloned.h = Math.round(cloned.h * sy);
      if ('r' in cloned && typeof cloned.r === 'number') cloned.r = Math.round(cloned.r * sUniform);
      if ('size' in cloned && typeof cloned.size === 'number') {
        cloned.size = Math.max(18, Math.round(cloned.size * Math.max(0.75, sUniform)));
      }
      if ('maxWidth' in cloned && typeof cloned.maxWidth === 'number') {
        cloned.maxWidth = Math.round(cloned.maxWidth * sx);
      }
      if ('iconSize' in cloned && typeof cloned.iconSize === 'number') {
        cloned.iconSize = Math.round(cloned.iconSize * sUniform);
      }
      if ('pts' in cloned && Array.isArray(cloned.pts)) {
        cloned.pts = cloned.pts.map(mapPt);
      }
      return cloned;
    }),
  }));

  return {
    ...project,
    size: newSize,
    scenes,
  };
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function easeOutBack(t: number): number {
  const x = clamp01(t);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
export function toBanglaDigits(numStr: string | number): string {
  return String(numStr).replace(/\d/g, (d) => BN_DIGITS[Number(d)] || d);
}

function parseRichTextSegments(text: string): { text: string; highlight: boolean }[] {
  const parts: { text: string; highlight: boolean }[] = [];
  const regex = /\[([^\]]+)\]/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ text: text.slice(lastIndex, match.index), highlight: false });
    }
    parts.push({ text: match[1], highlight: true });
    lastIndex = regex.lastIndex;
  }
  if (lastIndex < text.length) {
    parts.push({ text: text.slice(lastIndex), highlight: false });
  }
  return parts;
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  look: LookTheme,
  colors: MotionColors,
  t: number
) {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, colors.bg || look.bg);
  grad.addColorStop(1, colors.bg2 || look.bg2);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  if (look.gridStyle === 'dots') {
    ctx.fillStyle = look.isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.07)';
    const gap = 52;
    ctx.beginPath();
    for (let x = gap / 2; x < w; x += gap) {
      for (let y = gap / 2; y < h; y += gap) {
        ctx.moveTo(x + 2, y);
        ctx.arc(x, y, 2, 0, Math.PI * 2);
      }
    }
    ctx.fill();
  } else if (look.gridStyle === 'grid' || look.gridStyle === 'blueprint') {
    ctx.strokeStyle =
      look.gridStyle === 'blueprint'
        ? 'rgba(56, 189, 248, 0.11)'
        : look.isDark
          ? 'rgba(255,255,255,0.05)'
          : 'rgba(15,23,42,0.055)';
    ctx.lineWidth = 1;
    const step = 60;
    ctx.beginPath();
    for (let x = 0; x <= w; x += step) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
    }
    for (let y = 0; y <= h; y += step) {
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
  } else if (look.gridStyle === 'paper') {
    // Subtle organic paper vignette & soft warm grain circles
    const rad = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.1, w * 0.5, h * 0.5, w * 0.8);
    rad.addColorStop(0, 'rgba(255,255,255,0.22)');
    rad.addColorStop(1, 'rgba(0,0,0,0.04)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
  }

  // Subtle ambient drift line accent at top/bottom
  ctx.strokeStyle = look.isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.035)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(w * 0.88, h * 0.16, 140 + Math.sin(t * 0.8) * 10, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawRichTextLines(
  ctx: CanvasRenderingContext2D,
  rawText: string,
  x: number,
  y: number,
  fontSize: number,
  weight: number | string,
  align: 'left' | 'center' | 'right',
  baseColor: string,
  accentColor: string,
  maxWidth: number,
  revealRatio = 1
) {
  const cleanText = rawText.replace(/\[|\]/g, '');
  const segments = parseRichTextSegments(rawText);

  // Build token list (word + highlight flag)
  const tokens: { word: string; highlight: boolean }[] = [];
  for (const seg of segments) {
    const words = seg.text.split(/(\s+)/);
    for (const w of words) {
      if (w.length > 0) {
        tokens.push({ word: w, highlight: seg.highlight });
      }
    }
  }

  ctx.font = `${weight} ${fontSize}px "Anek Bangla", "Hind Siliguri", "Noto Sans Bengali", sans-serif`;
  ctx.textBaseline = 'middle';

  // Wrap tokens into lines
  const lines: { tokens: { word: string; highlight: boolean }[]; width: number }[] = [];
  let currentLine: { word: string; highlight: boolean }[] = [];
  let currentW = 0;

  for (const tk of tokens) {
    if (tk.word === '\n') {
      lines.push({ tokens: currentLine, width: currentW });
      currentLine = [];
      currentW = 0;
      continue;
    }
    const tw = ctx.measureText(tk.word).width;
    if (currentW + tw > maxWidth && currentLine.length > 0 && tk.word.trim().length > 0) {
      lines.push({ tokens: currentLine, width: currentW });
      currentLine = [tk];
      currentW = tw;
    } else {
      currentLine.push(tk);
      currentW += tw;
    }
  }
  if (currentLine.length > 0) {
    lines.push({ tokens: currentLine, width: currentW });
  }

  const lineHeight = fontSize * 1.28;
  const totalH = lines.length * lineHeight;
  const startY = y - totalH / 2 + lineHeight / 2;

  const totalChars = cleanText.length;
  const allowedChars = Math.floor(totalChars * revealRatio);
  let charCursor = 0;

  lines.forEach((line, li) => {
    const ly = startY + li * lineHeight;
    let cursorX = x;
    if (align === 'center') cursorX = x - line.width / 2;
    else if (align === 'right') cursorX = x - line.width;

    ctx.textAlign = 'left';
    for (const tk of line.tokens) {
      if (charCursor >= allowedChars) break;
      const remaining = allowedChars - charCursor;
      const drawStr = tk.word.length <= remaining ? tk.word : tk.word.slice(0, remaining);
      charCursor += tk.word.length;

      const w = ctx.measureText(tk.word).width;
      if (tk.highlight && drawStr.trim().length > 0) {
        // Subtle soft glow highlight behind keyword
        ctx.save();
        ctx.fillStyle = `${accentColor}22`;
        ctx.beginPath();
        ctx.roundRect(cursorX - 4, ly - fontSize * 0.56, ctx.measureText(drawStr).width + 8, fontSize * 1.12, 10);
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = tk.highlight ? accentColor : baseColor;
      ctx.fillText(drawStr, cursorX, ly);
      cursorX += w;
    }
  });
}

function getSceneLookAndColors(
  project: MotionProject,
  scene: MotionScene,
  sceneIndex: number
): { look: LookTheme; colors: MotionColors } {
  let lookId = scene.lookOverride || project.look || 'eggshell-lab';
  if (project.blendedLooks && project.blendedLooks.length > 0 && !scene.lookOverride) {
    lookId = project.blendedLooks[sceneIndex % project.blendedLooks.length];
  }
  const look = getLookById(lookId);
  const useProjectColors = !project.blendedLooks?.length && !scene.lookOverride && lookId === project.look;
  const rawBg = useProjectColors ? (project.colors.bg || look.bg) : look.bg;
  const rawText = useProjectColors ? (project.colors.text || look.textPrimary) : look.textPrimary;
  const colors: MotionColors = useProjectColors
    ? {
        bg: rawBg,
        bg2: project.colors.bg2 || look.bg2,
        cardBg: project.colors.cardBg || look.cardBg,
        text: ensureContrastTextColor(rawBg, rawText, look),
        accent: project.colors.accent || look.accent,
        accent2: project.colors.accent2 || look.accent2,
        danger: project.colors.danger || look.danger,
      }
    : {
        bg: look.bg,
        bg2: look.bg2,
        cardBg: look.cardBg,
        text: look.textPrimary,
        accent: look.accent,
        accent2: look.accent2,
        danger: look.danger,
      };
  return { look, colors };
}

function renderElement(
  ctx: CanvasRenderingContext2D,
  el: MotionElement,
  localT: number,
  sceneDur: number,
  colors: MotionColors,
  look: LookTheme,
  virtualW: number,
  iconMap: Map<string, { x: number; y: number; size: number; name: string; color?: string }>
) {
  const maxDelay = Math.max(0.1, sceneDur - 0.55);
  const delay = Math.max(0, Math.min(el.delay ?? 0, maxDelay));
  const elapsed = localT - delay;
  if (elapsed < 0) return;

  const enterDur = Math.min(0.55, Math.max(0.25, el.dur ?? 0.45));
  const enterP = clamp01(elapsed / enterDur);
  const exitFade = sceneDur > 1.2 && localT > sceneDur - 0.25 ? clamp01((sceneDur - localT) / 0.25) : 1;
  const safeOpacity = typeof el.opacity === 'number' && el.opacity > 0.05 ? Math.min(1, el.opacity) : 1;
  const baseOpacity = safeOpacity * exitFade;

  ctx.save();
  ctx.globalAlpha = baseOpacity;

  switch (el.type) {
    case 'glow': {
      const pulse = 1 + Math.sin(elapsed * 2.2) * 0.08;
      const radius = el.r * pulse;
      const grad = ctx.createRadialGradient(el.x, el.y, 0, el.x, el.y, radius);
      const col = el.color || colors.accent;
      grad.addColorStop(0, `${col}44`);
      grad.addColorStop(0.55, `${col}18`);
      grad.addColorStop(1, `${col}00`);
      ctx.globalAlpha = baseOpacity * easeOutCubic(enterP);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(el.x, el.y, radius, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'card': {
      const enter = el.enter || 'pop';
      let dx = 0;
      let dy = 0;
      let sc = 1;
      const e = easeOutBack(enterP);
      if (enter === 'slideLeft') dx = (1 - easeOutCubic(enterP)) * -120;
      else if (enter === 'slideRight') dx = (1 - easeOutCubic(enterP)) * 120;
      else if (enter === 'pop') sc = 0.85 + 0.15 * e;
      ctx.globalAlpha = baseOpacity * easeOutCubic(enterP);

      const cx = el.x + dx;
      const cy = el.y + dy;
      ctx.translate(cx, cy);
      ctx.scale(sc, sc);
      ctx.shadowColor = look.isDark ? 'rgba(0,0,0,0.45)' : 'rgba(15,23,42,0.10)';
      ctx.shadowBlur = 32;
      ctx.shadowOffsetY = 12;
      ctx.beginPath();
      ctx.roundRect(-el.w / 2, -el.h / 2, el.w, el.h, el.radius ?? 28);
      ctx.fillStyle = el.bg || colors.cardBg || look.cardBg;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = el.borderColor || look.borderColor;
      ctx.lineWidth = 2;
      ctx.stroke();
      break;
    }

    case 'pill': {
      const sc = 0.75 + 0.25 * easeOutBack(enterP);
      ctx.globalAlpha = baseOpacity * easeOutCubic(enterP);
      ctx.translate(el.x, el.y);
      ctx.scale(sc, sc);
      ctx.font = `700 26px "Anek Bangla", "Hind Siliguri", sans-serif`;
      const tw = ctx.measureText(el.label).width;
      const pw = tw + 44;
      const ph = 50;
      ctx.beginPath();
      ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 25);
      ctx.fillStyle = el.bg || `${colors.accent}24`;
      ctx.fill();
      ctx.strokeStyle = `${el.color || colors.accent}66`;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = el.color || colors.accent;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(el.label, 0, 2);
      break;
    }

    case 'text': {
      const enter = el.enter || 'slideUp';
      const fontSize = el.size || 56;
      const weight = el.weight || 700;
      const align = el.align || 'center';
      const maxWidth = el.maxWidth || virtualW * 0.82;
      let ty = el.y;
      let sc = 1;
      let reveal = 1;
      let displayText = el.text;

      if (enter === 'slideUp') {
        ty += (1 - easeOutCubic(enterP)) * 36;
        ctx.globalAlpha = baseOpacity * easeOutCubic(enterP);
      } else if (enter === 'focus') {
        sc = 0.92 + 0.08 * easeOutCubic(enterP);
        ctx.globalAlpha = baseOpacity * easeOutCubic(enterP);
      } else if (enter === 'typewriter') {
        reveal = clamp01(elapsed / Math.max(0.8, el.text.length * 0.032));
        ctx.globalAlpha = baseOpacity;
      } else if (enter === 'swap' && el.swapWords && el.swapWords.length > 0) {
        const interval = el.swapInterval || 1.25;
        const idx = Math.floor(elapsed / interval) % el.swapWords.length;
        const wordT = (elapsed % interval) / interval;
        const swapPop = wordT < 0.18 ? 0.9 + 0.1 * easeOutBack(wordT / 0.18) : 1;
        sc = swapPop;
        if (displayText.includes('{swap}')) {
          displayText = displayText.replace('{swap}', `[${el.swapWords[idx]}]`);
        } else {
          displayText = `${el.text} [${el.swapWords[idx]}]`;
        }
        ctx.globalAlpha = baseOpacity * easeOutCubic(enterP);
      }

      ctx.translate(el.x, ty);
      ctx.scale(sc, sc);
      drawRichTextLines(
        ctx,
        displayText,
        0,
        0,
        fontSize,
        weight,
        align,
        el.color || colors.text,
        colors.accent,
        maxWidth,
        reveal
      );
      break;
    }

    case 'counter': {
      const rollDur = el.dur ?? 1.2;
      const p = easeOutCubic(clamp01(elapsed / rollDur));
      const from = el.from ?? 0;
      const val = Math.round(from + (el.to - from) * p);
      const formatted = el.useBanglaDigits === false ? val.toLocaleString() : toBanglaDigits(val);
      const fullStr = `${el.prefix || ''}${formatted}${el.suffix ? ' ' + el.suffix : ''}`;
      const popScale = p >= 1 ? 1 + Math.sin((elapsed - rollDur) * 6) * 0.015 : 0.9 + 0.1 * p;

      ctx.globalAlpha = baseOpacity * easeOutCubic(enterP);
      ctx.translate(el.x, el.y);
      ctx.scale(popScale, popScale);
      ctx.font = `800 ${el.size || 96}px "Anek Bangla", "JetBrains Mono", sans-serif`;
      ctx.fillStyle = el.color || colors.accent;
      ctx.textAlign = el.align || 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(fullStr, 0, 0);
      break;
    }

    case 'icon3d': {
      // Check if controlled by a pathfollow element in same scene (handled in pathfollow too)
      const enter = el.enter || 'pop';
      let dx = 0;
      let dy = 0;
      let sc = 1;
      if (enter === 'pop') sc = easeOutBack(enterP);
      else if (enter === 'slideUp') dy = (1 - easeOutCubic(enterP)) * 60;
      else if (enter === 'slideLeft') dx = (1 - easeOutCubic(enterP)) * -90;
      else if (enter === 'slideRight') dx = (1 - easeOutCubic(enterP)) * 90;

      const floatY = el.idleFloat !== false ? Math.sin(localT * 2.4 + el.x * 0.01) * 7 : 0;
      const rot = el.idleFloat !== false ? Math.sin(localT * 1.6 + el.y * 0.01) * 0.03 : 0;

      ctx.globalAlpha = baseOpacity * easeOutCubic(enterP);
      ctx.translate(el.x + dx, el.y + dy + floatY);
      ctx.rotate(rot);
      ctx.scale(sc, sc);
      drawClayIcon(
        ctx,
        el.name,
        0,
        0,
        el.size || 160,
        el.color || colors.accent,
        colors.accent2,
        el.parts,
        localT
      );
      break;
    }

    case 'accent': {
      const p = easeOutCubic(clamp01(elapsed / (el.dur ?? 0.55)));
      const col = el.color || (el.kind === 'strike' ? colors.danger : colors.accent);
      ctx.strokeStyle = col;
      ctx.fillStyle = col;

      if (el.kind === 'underline') {
        const w = el.w || 320;
        const startX = el.x - w / 2;
        const endX = startX + w * p;
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(startX, el.y);
        ctx.quadraticCurveTo(startX + w * 0.5 * p, el.y + 8, endX, el.y - 2);
        ctx.stroke();
      } else if (el.kind === 'strike') {
        const w = el.w || 340;
        const h = el.h || 60;
        const x1 = el.x - w / 2;
        const y1 = el.y + h * 0.35;
        const x2 = el.x + w / 2;
        const y2 = el.y - h * 0.35;
        ctx.lineWidth = 14;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 + (x2 - x1) * p, y1 + (y2 - y1) * p);
        ctx.stroke();
      } else if (el.kind === 'rings') {
        const maxR = Math.min(650, el.r || 150);
        const ringCount = Math.min(25, Math.max(1, Math.round(el.count ?? 3)));
        for (let i = 0; i < ringCount; i++) {
          const ringP = (elapsed * 0.8 + i / ringCount) % 1;
          ctx.globalAlpha = baseOpacity * (1 - ringP) * 0.65;
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(el.x, el.y, 24 + ringP * maxR, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (el.kind === 'sparkles') {
        const rad = Math.min(650, el.r || 110);
        const sparkCount = Math.min(25, Math.max(1, Math.round(el.count ?? 6)));
        for (let i = 0; i < sparkCount; i++) {
          const ang = (i * Math.PI * 2) / sparkCount + elapsed * 0.6;
          const sx = el.x + Math.cos(ang) * rad;
          const sy = el.y + Math.sin(ang) * rad;
          const starScale = 0.5 + 0.5 * Math.abs(Math.sin(elapsed * 3.5 + i));
          ctx.save();
          ctx.translate(sx, sy);
          ctx.scale(starScale, starScale);
          ctx.beginPath();
          for (let k = 0; k < 4; k++) {
            const a = (k * Math.PI) / 2;
            ctx.lineTo(Math.cos(a) * 16, Math.sin(a) * 16);
            ctx.lineTo(Math.cos(a + Math.PI / 4) * 5, Math.sin(a + Math.PI / 4) * 5);
          }
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      } else if (el.kind === 'glow_pulse') {
        const pulse = 1 + Math.sin(elapsed * 3) * 0.12;
        const rad = (el.r || 160) * pulse;
        const g = ctx.createRadialGradient(el.x, el.y, 0, el.x, el.y, rad);
        g.addColorStop(0, `${col}40`);
        g.addColorStop(1, `${col}00`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(el.x, el.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'line': {
      if (!el.pts || el.pts.length < 2) break;
      const drawP = easeInOutCubic(clamp01(elapsed / (el.dur ?? 1.0)));
      ctx.strokeStyle = el.color || colors.accent2;
      ctx.lineWidth = el.width || 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      if (el.dashed) ctx.setLineDash([16, 12]);

      // Compute cumulative lengths
      const segLens: number[] = [];
      let totalLen = 0;
      for (let i = 1; i < el.pts.length; i++) {
        const len = Math.hypot(el.pts[i][0] - el.pts[i - 1][0], el.pts[i][1] - el.pts[i - 1][1]);
        segLens.push(len);
        totalLen += len;
      }
      let targetLen = totalLen * drawP;
      ctx.beginPath();
      ctx.moveTo(el.pts[0][0], el.pts[0][1]);
      let endPt = el.pts[0];
      let prevPt = el.pts[0];

      for (let i = 0; i < segLens.length; i++) {
        const len = segLens[i];
        if (targetLen <= 0) break;
        if (targetLen >= len) {
          ctx.lineTo(el.pts[i + 1][0], el.pts[i + 1][1]);
          prevPt = el.pts[i];
          endPt = el.pts[i + 1];
          targetLen -= len;
        } else {
          const r = targetLen / (len || 1);
          const ix = el.pts[i][0] + (el.pts[i + 1][0] - el.pts[i][0]) * r;
          const iy = el.pts[i][1] + (el.pts[i + 1][1] - el.pts[i][1]) * r;
          ctx.lineTo(ix, iy);
          prevPt = el.pts[i];
          endPt = [ix, iy];
          targetLen = 0;
        }
      }
      ctx.stroke();

      if (el.arrowEnd && drawP > 0.15) {
        const ang = Math.atan2(endPt[1] - prevPt[1], endPt[0] - prevPt[0]);
        ctx.setLineDash([]);
        ctx.fillStyle = el.color || colors.accent2;
        ctx.beginPath();
        ctx.moveTo(endPt[0], endPt[1]);
        ctx.lineTo(endPt[0] - 24 * Math.cos(ang - 0.45), endPt[1] - 24 * Math.sin(ang - 0.45));
        ctx.lineTo(endPt[0] - 24 * Math.cos(ang + 0.45), endPt[1] - 24 * Math.sin(ang + 0.45));
        ctx.closePath();
        ctx.fill();
      }
      break;
    }

    case 'timeline': {
      const nodes: TimelineNode[] = el.nodes && el.nodes.length > 0
        ? el.nodes
        : (el.labels || ['ধাপ ১', 'ধাপ ২', 'ধাপ ৩']).map((l): TimelineNode => ({ label: l }));
      const count = nodes.length;
      const startX = el.x - el.w / 2;
      const endX = el.x + el.w / 2;
      const lineP = easeOutCubic(clamp01(elapsed / (el.dur ?? 1.4)));

      // Track line
      ctx.strokeStyle = look.borderColor;
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(startX, el.y);
      ctx.lineTo(endX, el.y);
      ctx.stroke();

      // Active progress beam
      ctx.strokeStyle = el.accentColor || colors.accent;
      ctx.lineWidth = 8;
      if (el.dashed) ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.moveTo(startX, el.y);
      ctx.lineTo(startX + el.w * lineP, el.y);
      ctx.stroke();
      ctx.setLineDash([]);

      nodes.forEach((node, idx) => {
        const frac = count === 1 ? 0.5 : idx / (count - 1);
        const nx = startX + frac * el.w;
        const nodeT = clamp01((lineP - frac * 0.75) / 0.25);
        if (nodeT <= 0) return;
        const sc = easeOutBack(nodeT);

        ctx.save();
        ctx.translate(nx, el.y);
        ctx.scale(sc, sc);
        // Node dot
        ctx.beginPath();
        ctx.arc(0, 0, 20, 0, Math.PI * 2);
        ctx.fillStyle = el.accentColor || colors.accent;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(0, 0, 9, 0, Math.PI * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.fill();

        if (node.icon) {
          drawClayIcon(ctx, node.icon, 0, -78, 86, colors.accent, colors.accent2, undefined, localT);
        }

        ctx.font = `700 28px "Anek Bangla", "Hind Siliguri", sans-serif`;
        ctx.fillStyle = colors.text;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(node.label, 0, 34);

        if (node.sublabel) {
          ctx.font = `500 22px "Hind Siliguri", sans-serif`;
          ctx.fillStyle = colors.accent2;
          ctx.fillText(node.sublabel, 0, 72);
        }
        ctx.restore();
      });
      break;
    }

    case 'pathfollow': {
      if (!el.pts || el.pts.length < 2) break;
      const moveP = easeInOutCubic(clamp01(elapsed / (el.dur ?? Math.max(1.8, sceneDur * 0.7))));

      // Optional dashed trail
      if (el.showTrail !== false) {
        ctx.strokeStyle = el.trailColor || `${colors.accent}88`;
        ctx.lineWidth = 6;
        ctx.setLineDash([12, 10]);
        ctx.beginPath();
        ctx.moveTo(el.pts[0][0], el.pts[0][1]);
        for (let i = 1; i < el.pts.length; i++) ctx.lineTo(el.pts[i][0], el.pts[i][1]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      const segLens: number[] = [];
      let totalLen = 0;
      for (let i = 1; i < el.pts.length; i++) {
        const l = Math.hypot(el.pts[i][0] - el.pts[i - 1][0], el.pts[i][1] - el.pts[i - 1][1]);
        segLens.push(l);
        totalLen += l;
      }

      let target = totalLen * moveP;
      let px = el.pts[0][0];
      let py = el.pts[0][1];
      let ang = 0;

      for (let i = 0; i < segLens.length; i++) {
        const l = segLens[i];
        if (target <= l || i === segLens.length - 1) {
          const r = l ? clamp01(target / l) : 0;
          px = el.pts[i][0] + (el.pts[i + 1][0] - el.pts[i][0]) * r;
          py = el.pts[i][1] + (el.pts[i + 1][1] - el.pts[i][1]) * r;
          ang = Math.atan2(el.pts[i + 1][1] - el.pts[i][1], el.pts[i + 1][0] - el.pts[i][0]);
          break;
        }
        target -= l;
      }

      const targetIcon = el.targetId ? iconMap.get(el.targetId) : undefined;
      const iconName = el.icon || targetIcon?.name || 'rocket';
      const iconSize = el.iconSize || targetIcon?.size || 130;

      ctx.translate(px, py);
      if (el.autoRotate) ctx.rotate(ang);
      if (el.flipOnReverse && Math.cos(ang) < 0) ctx.scale(-1, 1);
      drawClayIcon(ctx, iconName, 0, 0, iconSize, colors.accent, colors.accent2, undefined, localT);
      break;
    }

    case 'morph': {
      const stages = el.stages || [];
      if (stages.length === 0) break;
      const totalW = el.w || virtualW * 0.78;
      const startX = el.x - totalW / 2;
      const spacing = stages.length > 1 ? totalW / (stages.length - 1) : 0;

      stages.forEach((st, idx) => {
        const stageDelay = idx * 0.45;
        const sp = clamp01((elapsed - stageDelay) / 0.45);
        if (sp <= 0) return;
        const sx = stages.length === 1 ? el.x : startX + idx * spacing;
        const sc = easeOutBack(sp);

        // Connector arrow before stage
        if (idx > 0) {
          const prevX = startX + (idx - 1) * spacing;
          const midStart = prevX + 85;
          const midEnd = sx - 85;
          const connP = easeOutCubic(clamp01((elapsed - (stageDelay - 0.25)) / 0.35));
          if (midEnd > midStart && connP > 0) {
            ctx.save();
            ctx.strokeStyle = colors.accent2;
            ctx.lineWidth = 6;
            ctx.lineCap = 'round';
            if (el.connector === 'dna') ctx.setLineDash([8, 8]);
            ctx.beginPath();
            ctx.moveTo(midStart, el.y - 20);
            ctx.lineTo(midStart + (midEnd - midStart) * connP, el.y - 20);
            ctx.stroke();
            ctx.setLineDash([]);
            if (connP > 0.85) {
              ctx.fillStyle = colors.accent2;
              ctx.beginPath();
              ctx.moveTo(midEnd + 10, el.y - 20);
              ctx.lineTo(midEnd - 10, el.y - 32);
              ctx.lineTo(midEnd - 10, el.y - 8);
              ctx.closePath();
              ctx.fill();
            }
            ctx.restore();
          }
        }

        ctx.save();
        ctx.globalAlpha = baseOpacity * easeOutCubic(sp);
        ctx.translate(sx, el.y);
        ctx.scale(sc, sc);
        // Backdrop ring
        ctx.beginPath();
        ctx.arc(0, -20, 86, 0, Math.PI * 2);
        ctx.fillStyle = look.cardBg;
        ctx.fill();
        ctx.strokeStyle = st.color || colors.accent;
        ctx.lineWidth = 4;
        ctx.stroke();

        if (st.icon) {
          drawClayIcon(ctx, st.icon, 0, -20, 110, st.color || colors.accent, colors.accent2, undefined, localT);
        }

        ctx.font = `700 28px "Anek Bangla", "Hind Siliguri", sans-serif`;
        ctx.fillStyle = colors.text;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(st.label, 0, 82);
        if (st.sublabel) {
          ctx.font = `500 21px "Hind Siliguri", sans-serif`;
          ctx.fillStyle = colors.accent2;
          ctx.fillText(st.sublabel, 0, 120);
        }
        ctx.restore();
      });
      break;
    }

    case 'button': {
      const sc = easeOutBack(enterP);
      const clickAt = el.clickAtSec ?? 1.6;
      const isClicking = elapsed >= clickAt && elapsed <= clickAt + 0.25;
      const clickScale = isClicking ? 0.92 : 1;

      ctx.globalAlpha = baseOpacity * easeOutCubic(enterP);
      ctx.translate(el.x, el.y);
      ctx.scale(sc * clickScale, sc * clickScale);

      ctx.font = `700 36px "Anek Bangla", "Hind Siliguri", sans-serif`;
      const tw = ctx.measureText(el.label).width;
      const bw = Math.max(280, tw + 90);
      const bh = 88;

      ctx.shadowColor = `${el.bg || colors.accent}55`;
      ctx.shadowBlur = 28;
      ctx.shadowOffsetY = 10;
      ctx.beginPath();
      ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 44);
      ctx.fillStyle = el.bg || colors.accent;
      ctx.fill();
      ctx.shadowColor = 'transparent';

      ctx.fillStyle = el.color || '#0F1117';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(el.label, 0, 2);

      // Click ripple
      if (elapsed >= clickAt) {
        const rp = clamp01((elapsed - clickAt) / 0.55);
        if (rp < 1) {
          ctx.save();
          ctx.globalAlpha = (1 - rp) * 0.7;
          ctx.strokeStyle = el.bg || colors.accent;
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.roundRect(
            -bw / 2 - rp * 34,
            -bh / 2 - rp * 20,
            bw + rp * 68,
            bh + rp * 40,
            44 + rp * 20
          );
          ctx.stroke();
          ctx.restore();
        }
      }

      // Animated pointer cursor
      if (el.showCursor !== false) {
        const cursorMoveP = easeInOutCubic(clamp01((elapsed - 0.35) / Math.max(0.5, clickAt - 0.35)));
        const cx = 180 * (1 - cursorMoveP) + 45;
        const cy = 150 * (1 - cursorMoveP) + 28;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(isClicking ? 0.85 : 1, isClicking ? 0.85 : 1);
        drawClayIcon(ctx, 'cursor_hand', 0, 0, 74, '#FFFFFF', '#0F172A', undefined, localT);
        ctx.restore();
      }
      break;
    }
  }

  ctx.restore();
}

function renderSubtitle(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  text: string,
  progress: number,
  style: SubtitleStyle,
  isDark: boolean,
  accent: string
) {
  if (!text.trim()) return;
  ctx.save();
  const y = h - (h > w ? 220 : 88);
  const maxW = w * 0.82;
  ctx.font = `600 ${h > w ? 34 : 30}px "Hind Siliguri", "Noto Sans Bengali", sans-serif`;

  const words = text.trim().split(/\s+/);
  const activeIdx = Math.min(words.length - 1, Math.floor(progress * words.length));

  let displayStr = text;
  if (style === 'typewriter') {
    displayStr = words.slice(0, activeIdx + 1).join(' ');
  }

  // Measure and draw pill backdrop
  const measuredW = Math.min(maxW, ctx.measureText(displayStr).width + 52);
  ctx.fillStyle = isDark ? 'rgba(15, 17, 23, 0.82)' : 'rgba(15, 23, 42, 0.84)';
  ctx.beginPath();
  ctx.roundRect(w / 2 - measuredW / 2, y - 30, measuredW, 60, 16);
  ctx.fill();

  ctx.textBaseline = 'middle';
  if (style === 'word_highlight') {
    // Draw words horizontally centered, highlighting activeIdx
    const lineWords = words.slice(Math.max(0, activeIdx - 5), Math.min(words.length, activeIdx + 6));
    const offset = Math.max(0, activeIdx - 5);
    let totalW = 0;
    const widths = lineWords.map((wd) => {
      const ww = ctx.measureText(wd + ' ').width;
      totalW += ww;
      return ww;
    });
    let cx = w / 2 - totalW / 2;
    ctx.textAlign = 'left';
    lineWords.forEach((wd, i) => {
      const isCurrent = offset + i === activeIdx;
      ctx.fillStyle = isCurrent ? accent : '#F8FAFC';
      ctx.fillText(wd, cx, y + 1);
      cx += widths[i];
    });
  } else {
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F8FAFC';
    const trimmed =
      ctx.measureText(displayStr).width > maxW - 36
        ? displayStr.slice(0, 56) + '...'
        : displayStr;
    ctx.fillText(trimmed, w / 2, y + 1);
  }
  ctx.restore();
}

function drawSafeZones(ctx: CanvasRenderingContext2D, w: number, h: number, size: AspectRatioSize) {
  ctx.save();
  ctx.strokeStyle = 'rgba(245, 166, 35, 0.55)';
  ctx.lineWidth = 2;
  ctx.setLineDash([10, 8]);
  const mx = w * 0.06;
  const my = size === '9:16' ? h * 0.12 : h * 0.08;
  const bottomMargin = size === '9:16' ? h * 0.22 : h * 0.12;
  ctx.strokeRect(mx, my, w - mx * 2, h - my - bottomMargin);

  if (size === '9:16') {
    // Right side Reels/TikTok button danger zone
    ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
    ctx.fillRect(w - 150, h * 0.45, 130, h * 0.38);
  }
  ctx.restore();
}

export function getTotalDuration(project: MotionProject): number {
  if (!project || !Array.isArray(project.scenes) || project.scenes.length === 0) {
    return 0;
  }
  return project.scenes.reduce((acc, s) => {
    const rawDur = s && typeof s.dur === 'number' && Number.isFinite(s.dur) ? s.dur : 3;
    return acc + Math.max(0.5, rawDur);
  }, 0);
}

export function getSceneAtTime(
  project: MotionProject,
  timeSec: number
): { scene: MotionScene; index: number; startSec: number; localT: number } {
  if (!project || !Array.isArray(project.scenes) || project.scenes.length === 0) {
    return {
      scene: {
        id: 'empty',
        name: 'Empty',
        dur: 3,
        voiceText: '',
        sfx: 'none',
        camera: { type: 'wide' },
        elements: [],
      },
      index: 0,
      startSec: 0,
      localT: 0,
    };
  }
  const safeTime = Number.isFinite(timeSec) ? Math.max(0, timeSec) : 0;
  let cursor = 0;
  for (let i = 0; i < project.scenes.length; i++) {
    const s = project.scenes[i];
    const rawDur = s && typeof s.dur === 'number' && Number.isFinite(s.dur) ? s.dur : 3;
    const dur = Math.max(0.5, rawDur);
    if (safeTime < cursor + dur || i === project.scenes.length - 1) {
      return {
        scene: s,
        index: i,
        startSec: cursor,
        localT: Math.max(0, Math.min(dur, safeTime - cursor)),
      };
    }
    cursor += dur;
  }
  return {
    scene: project.scenes[0],
    index: 0,
    startSec: 0,
    localT: 0,
  };
}

export function renderProjectFrame(
  ctx: CanvasRenderingContext2D,
  project: MotionProject,
  timeSec: number,
  options: RenderOptions = {}
) {
  if (!ctx || !ctx.canvas || ctx.canvas.width <= 0 || ctx.canvas.height <= 0) return;
  if (!project || !Array.isArray(project.scenes) || project.scenes.length === 0) return;
  const { width, height } = getVirtualDimensions(project.size || '16:9');
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return;

  const { scene, index, localT } = getSceneAtTime(project, timeSec);
  const { look, colors } = getSceneLookAndColors(project, scene, index);

  ctx.save();
  ctx.clearRect(0, 0, width, height);

  // Camera Rig
  const cam = scene.camera || { type: 'wide', fromScale: 1, toScale: 1.03, panX: 0, panY: 0 };
  const camP = easeInOutCubic(clamp01(localT / Math.max(0.5, scene.dur)));
  let scale = 1;
  let panX = (cam.panX ?? 0) * camP;
  let panY = (cam.panY ?? 0) * camP;

  if (cam.type === 'punch_zoom') {
    const punchP = easeOutCubic(clamp01(localT / 0.45));
    scale = (cam.fromScale ?? 1.08) + ((cam.toScale ?? 1.0) - (cam.fromScale ?? 1.08)) * punchP;
  } else if (cam.type === 'zoom_in') {
    scale = (cam.fromScale ?? 1) + ((cam.toScale ?? 1.06) - (cam.fromScale ?? 1)) * camP;
  } else if (cam.type === 'pan_right') {
    scale = cam.toScale ?? 1.04;
    panX = -32 + 64 * camP;
  } else if (cam.type === 'pan_left') {
    scale = cam.toScale ?? 1.04;
    panX = 32 - 64 * camP;
  } else {
    scale = 1 + 0.02 * camP;
  }

  drawBackground(ctx, width, height, look, colors, timeSec);

  ctx.save();
  ctx.translate(width / 2 + panX, height / 2 + panY);
  ctx.scale(scale, scale);
  ctx.translate(-width / 2, -height / 2);

  // Guarantee every scene renders rich vector visuals even if elements are empty or minimal
  const rawList = Array.isArray(scene.elements) ? scene.elements : [];
  const elementsToRender = hasPrimaryVisualElements(rawList)
    ? rawList
    : buildFallbackElementsForScene(
        {
          name: scene.name,
          dur: scene.dur,
          voiceText: scene.voiceText,
        },
        project.size,
        look,
        index,
        index === project.scenes.length - 1
      );

  // Collect icon3d references for pathfollow targets
  const iconMap = new Map<string, { x: number; y: number; size: number; name: string; color?: string }>();
  const pathTargetIds = new Set<string>();
  for (const el of elementsToRender) {
    if (el.type === 'icon3d' && el.id) {
      iconMap.set(el.id, { x: el.x, y: el.y, size: el.size, name: el.name, color: el.color });
    }
    if (el.type === 'pathfollow' && el.targetId) {
      pathTargetIds.add(el.targetId);
    }
  }

  for (const el of elementsToRender) {
    if (el.type === 'icon3d' && el.id && pathTargetIds.has(el.id)) {
      // Rendered dynamically along pathfollow
      continue;
    }
    try {
      renderElement(ctx, el, localT, scene.dur, colors, look, width, iconMap);
    } catch {
      // Isolate malformed element so rest of scene continues rendering cleanly
    }
  }

  ctx.restore();

  // Logo Intro / Brand Badge overlay
  if (options.logoIntroEnabled && options.brandName) {
    ctx.save();
    ctx.font = `700 24px "Anek Bangla", "Hind Siliguri", sans-serif`;
    const badgeLabel = options.brandBadge
      ? `${options.brandName} · ${options.brandBadge}`
      : options.brandName;
    const bw = ctx.measureText(badgeLabel).width + 36;
    ctx.fillStyle = look.isDark ? 'rgba(15,17,23,0.72)' : 'rgba(255,255,255,0.82)';
    ctx.beginPath();
    ctx.roundRect(42, 36, bw, 44, 12);
    ctx.fill();
    ctx.strokeStyle = colors.accent;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = colors.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeLabel, 60, 58);
    ctx.restore();
  }

  // Subtitles (SRT cue overrides scene voiceText if loaded)
  if (options.subtitleEnabled) {
    let subText = scene.voiceText || '';
    let subProgress = clamp01(localT / Math.max(0.5, scene.dur));
    if (options.srtCues && options.srtCues.length > 0) {
      const activeCue = options.srtCues.find((c) => timeSec >= c.start && timeSec <= c.end);
      if (activeCue) {
        subText = activeCue.text;
        subProgress = clamp01((timeSec - activeCue.start) / Math.max(0.2, activeCue.end - activeCue.start));
      }
    }
    renderSubtitle(
      ctx,
      width,
      height,
      subText,
      subProgress,
      options.subtitleStyle || 'word_highlight',
      look.isDark,
      colors.accent
    );
  }

  if (options.showSafeZone) {
    drawSafeZones(ctx, width, height, project.size);
  }

  ctx.restore();
}
