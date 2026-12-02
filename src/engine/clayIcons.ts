import { CustomPart } from '../types/motion';

function shadeHex(hex: string, percent: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const num = parseInt(clean, 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 0xff) + Math.round(2.55 * percent)));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + Math.round(2.55 * percent)));
  const b = Math.min(255, Math.max(0, (num & 0xff) + Math.round(2.55 * percent)));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
}

function clayFill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  baseHex: string
): CanvasGradient {
  const grad = ctx.createRadialGradient(x - r * 0.32, y - r * 0.32, r * 0.08, x, y, r * 1.15);
  grad.addColorStop(0, shadeHex(baseHex, 24));
  grad.addColorStop(0.55, baseHex);
  grad.addColorStop(1, shadeHex(baseHex, -22));
  return grad;
}

function clayCircle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  color: string,
  withSpecular = true
) {
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.22)';
  ctx.shadowBlur = r * 0.35;
  ctx.shadowOffsetY = r * 0.16;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = clayFill(ctx, x, y, r, color);
  ctx.fill();
  ctx.restore();

  // Inner soft rim light
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, Math.max(1, r - 1.5), 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.32)';
  ctx.lineWidth = Math.max(1, r * 0.06);
  ctx.stroke();
  if (withSpecular) {
    ctx.beginPath();
    ctx.ellipse(x - r * 0.3, y - r * 0.34, r * 0.24, r * 0.12, -0.55, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fill();
  }
  ctx.restore();
}

function clayEllipse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
  rot = 0,
  withSpecular = true
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.shadowColor = 'rgba(15, 23, 42, 0.2)';
  ctx.shadowBlur = Math.max(rx, ry) * 0.3;
  ctx.shadowOffsetY = Math.max(rx, ry) * 0.15;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = clayFill(ctx, 0, 0, Math.max(rx, ry), color);
  ctx.fill();
  ctx.restore();

  if (withSpecular) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    ctx.ellipse(-rx * 0.28, -ry * 0.32, rx * 0.24, ry * 0.14, -0.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.fill();
    ctx.restore();
  }
}

function clayRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  color: string
) {
  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.2)';
  ctx.shadowBlur = Math.max(w, h) * 0.14;
  ctx.shadowOffsetY = Math.max(w, h) * 0.08;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = clayFill(ctx, x + w * 0.5, y + h * 0.5, Math.max(w, h) * 0.65, color);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = Math.max(1.2, Math.min(w, h) * 0.03);
  ctx.stroke();
  ctx.restore();
}

export function drawCustomParts(
  ctx: CanvasRenderingContext2D,
  parts: CustomPart[],
  scale: number,
  fallbackColor: string
) {
  ctx.save();
  ctx.scale(scale, scale);
  for (const part of parts) {
    const color = part.color || fallbackColor;
    ctx.save();
    if (part.rotation) {
      ctx.translate(part.x || 0, part.y || 0);
      ctx.rotate((part.rotation * Math.PI) / 180);
      ctx.translate(-(part.x || 0), -(part.y || 0));
    }

    if (part.type === 'circle') {
      clayCircle(ctx, part.x || 0, part.y || 0, part.r || 0.2, color, part.highlight !== false);
    } else if (part.type === 'ellipse') {
      clayEllipse(
        ctx,
        part.x || 0,
        part.y || 0,
        part.rx || 0.25,
        part.ry || 0.18,
        color,
        0,
        part.highlight !== false
      );
    } else if (part.type === 'rect' || part.type === 'capsule') {
      const w = part.w || 0.4;
      const h = part.h || 0.25;
      const rad = part.type === 'capsule' ? Math.min(w, h) / 2 : part.r || 0.06;
      clayRoundRect(ctx, (part.x || 0) - w / 2, (part.y || 0) - h / 2, w, h, rad, color);
    } else if (part.type === 'polygon' && part.pts && part.pts.length > 2) {
      ctx.beginPath();
      ctx.moveTo(part.pts[0][0], part.pts[0][1]);
      for (let i = 1; i < part.pts.length; i++) {
        ctx.lineTo(part.pts[i][0], part.pts[i][1]);
      }
      ctx.closePath();
      ctx.fillStyle = clayFill(ctx, 0, 0, 0.5, color);
      ctx.fill();
      if (part.stroke) {
        ctx.strokeStyle = part.stroke;
        ctx.lineWidth = part.strokeWidth || 0.03;
        ctx.stroke();
      }
    } else if (part.type === 'arc') {
      ctx.beginPath();
      ctx.arc(
        part.x || 0,
        part.y || 0,
        part.r || 0.25,
        part.startAngle ?? 0,
        part.endAngle ?? Math.PI
      );
      ctx.strokeStyle = part.stroke || color;
      ctx.lineWidth = part.strokeWidth || 0.06;
      ctx.lineCap = 'round';
      ctx.stroke();
    } else if (part.type === 'line' && part.pts && part.pts.length >= 2) {
      ctx.beginPath();
      ctx.moveTo(part.pts[0][0], part.pts[0][1]);
      for (let i = 1; i < part.pts.length; i++) {
        ctx.lineTo(part.pts[i][0], part.pts[i][1]);
      }
      ctx.strokeStyle = part.stroke || color;
      ctx.lineWidth = part.strokeWidth || 0.05;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
    } else if (part.type === 'path' && part.d) {
      const p2d = new Path2D(part.d);
      ctx.fillStyle = color;
      ctx.fill(p2d);
      if (part.stroke) {
        ctx.strokeStyle = part.stroke;
        ctx.lineWidth = part.strokeWidth || 0.03;
        ctx.stroke(p2d);
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

export const BUILTIN_ICON_NAMES = [
  'egg',
  'cracked_egg',
  'chick',
  'hen',
  'junglefowl',
  'dinosaur',
  'dna_helix',
  'book',
  'flask',
  'globe',
  'map_pin',
  'paddy_wheat',
  'clock',
  'brain',
  'lightbulb',
  'rocket',
  'coin',
  'chart_up',
  'chart_down',
  'magnifying_glass',
  'scale_balance',
  'shield',
  'trophy',
  'person_thinking',
  'person_presenting',
  'cursor_hand',
  'warning',
  'check_badge',
  'question_mark',
  'microscope',
  'atom',
  'calendar',
  'megaphone',
  'heart',
  'lightning',
  'gear',
  'camera',
  'laptop',
  'target',
  'arrow_cycle',
  'star_medal',
  'speaker',
  'ship',
  'water_wave',
  'iron_block',
  'anchor',
  'magnet',
  'sun',
  'moon',
  'building',
] as const;

const ICON_KEYWORD_RULES: [RegExp, string][] = [
  [/ship|boat|vessel|cargo|ferry|titanic|cruise|sail|নৌকা|জাহাজ|স্টিমার|তরী/i, 'ship'],
  [/water|wave|ocean|sea|river|liquid|buoyancy|float|sink|swim|পানি|জল|সমুদ্র|নদী|ঢেউ|প্লবতা|ভাস|ডুব/i, 'water_wave'],
  [/iron|steel|metal|nail|heavy|weight|mass|density|ingot|bar|cube|লোহা|ইস্পাত|ধাতু|পেরেক|ভারী|ঘনত্ব/i, 'iron_block'],
  [/anchor|harbor|port|dock|নোঙর|বন্দর/i, 'anchor'],
  [/magnet|magnetic|attract|pole|চুম্বক/i, 'magnet'],
  [/sun|solar|day|sunlight|heat|warm|সূর্য|রোদ|তাপ/i, 'sun'],
  [/moon|lunar|night|crescent|চাঁদ|রাত/i, 'moon'],
  [/building|house|home|city|factory|office|tower|school|architecture|বাড়ি|ভবন|কারখানা|শহর/i, 'building'],
  [/cracked_egg|crack|hatch|shell|ফাট/i, 'cracked_egg'],
  [/egg|ovum|ডিম/i, 'egg'],
  [/chick|chicklet|ছানা/i, 'chick'],
  [/junglefowl|jungle/i, 'junglefowl'],
  [/hen|chicken|rooster|bird|poultry|মুরগি|পাখি/i, 'hen'],
  [/dino|dinosaur|ancient|fossil|prehistoric|ডাইনোসর|প্রাচীন|জীবাশ্ম/i, 'dinosaur'],
  [/dna|gene|genetic|biology|cell|protein|helix|জিন|ডিএনএ|কোষ/i, 'dna_helix'],
  [/book|read|study|learn|story|history|বই|পড়া|গল্প|ইতিহাস/i, 'book'],
  [/flask|lab|chem|experiment|beaker|potion|রসায়ন|পরীক্ষা/i, 'flask'],
  [/microscope|virus|bacteria|zoom_in_lab|অণুবীক্ষণ/i, 'microscope'],
  [/atom|physics|science|quantum|molecule|energy|পরমাণু|অণু|বিজ্ঞান|পদার্থ/i, 'atom'],
  [/globe|world|earth|planet|country|পৃথিবী|বিশ্ব|দেশ/i, 'globe'],
  [/map_pin|location|pin|place|route|travel|মানচিত্র|স্থান|ভ্রমণ/i, 'map_pin'],
  [/paddy|wheat|rice|farm|crop|grain|agriculture|ধান|কৃষি|ফসল/i, 'paddy_wheat'],
  [/clock|time|second|minute|hour|year|watch|wait|সময়|ঘড়ি|ঘণ্টা/i, 'clock'],
  [/brain|mind|think|smart|memory|ai|neuro|মস্তিষ্ক|বুদ্ধি|চিন্তা/i, 'brain'],
  [/lightbulb|bulb|idea|concept|discover|insight|আইডিয়া|আলো/i, 'lightbulb'],
  [/rocket|launch|fast|speed|space|future|boost|রকেট|গতি|মহাকাশ|ভবিষ্যৎ/i, 'rocket'],
  [/coin|money|cash|wealth|dollar|taka|price|gold|টাকা|অর্থ|ব্যবসা|স্বর্ণ/i, 'coin'],
  [/chart_down|drop|loss|crash|decline|হ্রাস|কমা/i, 'chart_down'],
  [/chart|graph|growth|profit|stat|data|up|বৃদ্ধি|গ্রাফ|হিসাব/i, 'chart_up'],
  [/magnifying|search|find|clue|investigate|detective|খোঁজ|তদন্ত/i, 'magnifying_glass'],
  [/scale|balance|compare|vs|justice|law|verdict|archimedes|তুলনা|ভারসাম্য|ওজন|রায়|আর্কিমিডিস/i, 'scale_balance'],
  [/shield|safe|protect|security|guard|সুরক্ষা|নিরাপদ/i, 'shield'],
  [/trophy|win|best|champion|award|জয়|পুরস্কার/i, 'trophy'],
  [/person_presenting|present|teacher|explain|শিক্ষক|উপস্থাপন/i, 'person_presenting'],
  [/person|human|man|woman|people|user|thinker|মানুষ|ব্যক্তি|দর্শক/i, 'person_thinking'],
  [/cursor|click|tap|hand|pointer|ক্লিক/i, 'cursor_hand'],
  [/warn|myth|wrong|error|danger|alert|mistake|ভুল|সতর্ক|বিপদ|মিথ/i, 'warning'],
  [/check|verify|correct|proof|done|truth|সঠিক|প্রমাণ|সত্য/i, 'check_badge'],
  [/question|why|how|mystery|secret|কেন|কীভাবে|প্রশ্ন|রহস্য/i, 'question_mark'],
  [/calendar|date|day|month|তারিখ|দিন/i, 'calendar'],
  [/megaphone|announce|share|news|ঘোষণা|শেয়ার/i, 'megaphone'],
  [/heart|love|health|life|ভালোবাসা|হৃদয়|জীবন|স্বাস্থ্য/i, 'heart'],
  [/lightning|power|electric|bolt|শক্তি|বিদ্যুৎ/i, 'lightning'],
  [/gear|engine|machine|system|process|cog|যন্ত্র|প্রক্রিয়া/i, 'gear'],
  [/camera|video|film|photo|ক্যামেরা|ভিডিও/i, 'camera'],
  [/laptop|computer|tech|code|software|screen|কম্পিউটার|প্রযুক্তি/i, 'laptop'],
  [/target|goal|aim|focus|লক্ষ্য/i, 'target'],
  [/cycle|loop|repeat|recycle|চক্র/i, 'arrow_cycle'],
  [/star|medal|শ্রেষ্ঠ|তারা/i, 'star_medal'],
  [/speaker|sound|voice|audio|আওয়াজ|ভয়েস/i, 'speaker'],
];

const BUILTIN_ICON_SET = new Set<string>(BUILTIN_ICON_NAMES);

export function resolveClayIconName(rawName?: string, contextText = ''): string {
  const cleaned = (rawName || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  if (cleaned && BUILTIN_ICON_SET.has(cleaned)) {
    return cleaned;
  }

  // First try matching rawName directly
  if (cleaned) {
    for (const [pattern, target] of ICON_KEYWORD_RULES) {
      if (pattern.test(cleaned)) return target;
    }
  }

  // Fallback to scanning scene/context text
  if (contextText) {
    for (const [pattern, target] of ICON_KEYWORD_RULES) {
      if (pattern.test(contextText)) return target;
    }
  }

  return 'lightbulb';
}

export function drawClayIcon(
  ctx: CanvasRenderingContext2D,
  name: string,
  cx: number,
  cy: number,
  size: number,
  accentColor = '#F59E0B',
  accent2Color = '#0D9488',
  parts?: CustomPart[],
  timeSec = 0
) {
  ctx.save();
  ctx.translate(cx, cy);

  if (parts && parts.length > 0) {
    drawCustomParts(ctx, parts, size * 0.5, accentColor);
    ctx.restore();
    return;
  }

  const resolvedName = resolveClayIconName(name);
  const s = size * 0.5; // half-size radius unit

  // Ground shadow under every 2.5D clay object
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, s * 0.92, s * 0.58, s * 0.13, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.fill();
  ctx.restore();

  switch (resolvedName) {
    case 'egg': {
      ctx.save();
      ctx.shadowColor = 'rgba(15,23,42,0.22)';
      ctx.shadowBlur = s * 0.28;
      ctx.shadowOffsetY = s * 0.12;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.85);
      ctx.bezierCurveTo(s * 0.62, -s * 0.82, s * 0.72, s * 0.15, s * 0.54, s * 0.58);
      ctx.bezierCurveTo(s * 0.36, s * 0.9, -s * 0.36, s * 0.9, -s * 0.54, s * 0.58);
      ctx.bezierCurveTo(-s * 0.72, s * 0.15, -s * 0.62, -s * 0.82, 0, -s * 0.85);
      ctx.closePath();
      ctx.fillStyle = clayFill(ctx, 0, 0, s * 0.95, '#FDE68A');
      ctx.fill();
      ctx.restore();
      ctx.beginPath();
      ctx.ellipse(-s * 0.22, -s * 0.28, s * 0.14, s * 0.26, 0.25, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.58)';
      ctx.fill();
      break;
    }

    case 'cracked_egg': {
      // Bottom shell
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-s * 0.58, -s * 0.05);
      ctx.lineTo(-s * 0.28, s * 0.14);
      ctx.lineTo(0, -s * 0.08);
      ctx.lineTo(s * 0.3, s * 0.15);
      ctx.lineTo(s * 0.58, -s * 0.04);
      ctx.bezierCurveTo(s * 0.62, s * 0.65, s * 0.28, s * 0.88, 0, s * 0.88);
      ctx.bezierCurveTo(-s * 0.28, s * 0.88, -s * 0.62, s * 0.65, -s * 0.58, -s * 0.05);
      ctx.closePath();
      ctx.fillStyle = clayFill(ctx, 0, s * 0.35, s * 0.8, '#FDE68A');
      ctx.fill();
      ctx.restore();

      // Top tilted cap
      ctx.save();
      ctx.translate(0, -s * 0.16);
      ctx.rotate(-0.18);
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.72);
      ctx.bezierCurveTo(s * 0.5, -s * 0.68, s * 0.58, -s * 0.15, s * 0.56, s * 0.04);
      ctx.lineTo(s * 0.28, s * 0.18);
      ctx.lineTo(0, -s * 0.04);
      ctx.lineTo(-s * 0.26, s * 0.16);
      ctx.lineTo(-s * 0.56, s * 0.02);
      ctx.bezierCurveTo(-s * 0.58, -s * 0.15, -s * 0.5, -s * 0.68, 0, -s * 0.72);
      ctx.closePath();
      ctx.fillStyle = clayFill(ctx, 0, -s * 0.3, s * 0.7, '#FEF3C7');
      ctx.fill();
      ctx.restore();

      // Peek yolk/chick eye inside
      clayCircle(ctx, 0, -s * 0.08, s * 0.2, '#F59E0B');
      break;
    }

    case 'chick': {
      clayCircle(ctx, 0, s * 0.2, s * 0.52, '#FACC15');
      clayCircle(ctx, 0, -s * 0.34, s * 0.38, '#FDE047');
      // Wings
      clayEllipse(ctx, -s * 0.48, s * 0.2, s * 0.16, s * 0.28, '#EAB308', 0.3);
      clayEllipse(ctx, s * 0.48, s * 0.2, s * 0.16, s * 0.28, '#EAB308', -0.3);
      // Eyes
      clayCircle(ctx, -s * 0.15, -s * 0.38, s * 0.06, '#1E293B', false);
      clayCircle(ctx, s * 0.15, -s * 0.38, s * 0.06, '#1E293B', false);
      // Beak
      ctx.beginPath();
      ctx.moveTo(-s * 0.1, -s * 0.24);
      ctx.lineTo(s * 0.1, -s * 0.24);
      ctx.lineTo(0, -s * 0.08);
      ctx.closePath();
      ctx.fillStyle = '#EA580C';
      ctx.fill();
      break;
    }

    case 'hen':
    case 'junglefowl': {
      const bodyCol = name === 'junglefowl' ? '#C2410C' : '#F8FAFC';
      const wingCol = name === 'junglefowl' ? '#0F766E' : '#E2E8F0';
      const combCol = '#EF4444';
      // Tail feathers
      clayEllipse(ctx, -s * 0.58, -s * 0.12, s * 0.26, s * 0.14, name === 'junglefowl' ? '#065F46' : '#CBD5E1', -0.6);
      clayEllipse(ctx, -s * 0.64, s * 0.02, s * 0.24, s * 0.12, name === 'junglefowl' ? '#0D9488' : '#E2E8F0', -0.35);
      // Body
      clayEllipse(ctx, -s * 0.06, s * 0.22, s * 0.56, s * 0.44, bodyCol);
      // Wing
      clayEllipse(ctx, -s * 0.12, s * 0.25, s * 0.32, s * 0.22, wingCol, -0.15);
      // Neck & Head
      clayCircle(ctx, s * 0.35, -s * 0.26, s * 0.28, name === 'junglefowl' ? '#EA580C' : bodyCol);
      // Red Comb
      clayCircle(ctx, s * 0.28, -s * 0.56, s * 0.11, combCol, false);
      clayCircle(ctx, s * 0.4, -s * 0.53, s * 0.1, combCol, false);
      clayCircle(ctx, s * 0.18, -s * 0.5, s * 0.09, combCol, false);
      // Wattle
      clayCircle(ctx, s * 0.48, -s * 0.05, s * 0.09, combCol, false);
      // Beak
      ctx.beginPath();
      ctx.moveTo(s * 0.58, -s * 0.3);
      ctx.lineTo(s * 0.82, -s * 0.22);
      ctx.lineTo(s * 0.58, -s * 0.14);
      ctx.closePath();
      ctx.fillStyle = '#F59E0B';
      ctx.fill();
      // Eye
      clayCircle(ctx, s * 0.44, -s * 0.3, s * 0.055, '#0F172A', false);
      // Legs
      ctx.strokeStyle = '#D97706';
      ctx.lineWidth = s * 0.08;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-s * 0.1, s * 0.62);
      ctx.lineTo(-s * 0.1, s * 0.85);
      ctx.moveTo(s * 0.14, s * 0.62);
      ctx.lineTo(s * 0.14, s * 0.85);
      ctx.stroke();
      break;
    }

    case 'dinosaur': {
      const dinoCol = '#10B981';
      // Tail
      clayEllipse(ctx, -s * 0.52, s * 0.22, s * 0.42, s * 0.16, '#059669', -0.25);
      // Body
      clayEllipse(ctx, -s * 0.05, s * 0.18, s * 0.46, s * 0.38, dinoCol);
      // Neck & Head
      clayRoundRect(ctx, s * 0.18, -s * 0.62, s * 0.28, s * 0.64, s * 0.12, dinoCol);
      clayEllipse(ctx, s * 0.46, -s * 0.52, s * 0.3, s * 0.2, dinoCol);
      // Dorsal spikes
      for (let i = 0; i < 3; i++) {
        clayCircle(ctx, -s * 0.24 + i * s * 0.18, -s * 0.18 + i * s * 0.03, s * 0.08, '#F59E0B', false);
      }
      clayCircle(ctx, s * 0.5, -s * 0.56, s * 0.05, '#0F172A', false);
      // Legs
      clayRoundRect(ctx, -s * 0.28, s * 0.42, s * 0.18, s * 0.4, s * 0.08, '#047857');
      clayRoundRect(ctx, s * 0.08, s * 0.42, s * 0.18, s * 0.4, s * 0.08, '#047857');
      break;
    }

    case 'dna_helix': {
      ctx.lineCap = 'round';
      const steps = 6;
      for (let i = 0; i < steps; i++) {
        const y = -s * 0.72 + (i / (steps - 1)) * s * 1.44;
        const phase = i * 0.9 + timeSec * 1.8;
        const x1 = Math.sin(phase) * s * 0.42;
        const x2 = -x1;
        ctx.beginPath();
        ctx.moveTo(x1, y);
        ctx.lineTo(x2, y);
        ctx.strokeStyle = 'rgba(148,163,184,0.65)';
        ctx.lineWidth = s * 0.07;
        ctx.stroke();
        clayCircle(ctx, x1, y, s * 0.13, accentColor);
        clayCircle(ctx, x2, y, s * 0.13, accent2Color);
      }
      break;
    }

    case 'book': {
      clayRoundRect(ctx, -s * 0.72, -s * 0.54, s * 1.44, s * 1.08, s * 0.12, accent2Color);
      clayRoundRect(ctx, -s * 0.62, -s * 0.46, s * 0.58, s * 0.9, s * 0.06, '#FFFBEB');
      clayRoundRect(ctx, s * 0.04, -s * 0.46, s * 0.58, s * 0.9, s * 0.06, '#FEF3C7');
      ctx.strokeStyle = 'rgba(30,41,59,0.22)';
      ctx.lineWidth = s * 0.04;
      for (let i = 0; i < 4; i++) {
        const ly = -s * 0.25 + i * s * 0.17;
        ctx.beginPath();
        ctx.moveTo(-s * 0.48, ly);
        ctx.lineTo(-s * 0.16, ly);
        ctx.moveTo(s * 0.16, ly);
        ctx.lineTo(s * 0.48, ly);
        ctx.stroke();
      }
      break;
    }

    case 'flask': {
      // Flask body
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-s * 0.18, -s * 0.75);
      ctx.lineTo(s * 0.18, -s * 0.75);
      ctx.lineTo(s * 0.18, -s * 0.28);
      ctx.lineTo(s * 0.65, s * 0.58);
      ctx.quadraticCurveTo(s * 0.72, s * 0.8, s * 0.45, s * 0.8);
      ctx.lineTo(-s * 0.45, s * 0.8);
      ctx.quadraticCurveTo(-s * 0.72, s * 0.8, -s * 0.65, s * 0.58);
      ctx.lineTo(-s * 0.18, -s * 0.28);
      ctx.closePath();
      ctx.fillStyle = clayFill(ctx, 0, 0, s * 0.9, '#E0F2FE');
      ctx.fill();
      ctx.strokeStyle = '#7DD3FC';
      ctx.lineWidth = s * 0.05;
      ctx.stroke();
      ctx.restore();

      // Liquid inside
      ctx.beginPath();
      ctx.moveTo(-s * 0.38, s * 0.15);
      ctx.lineTo(s * 0.38, s * 0.15);
      ctx.lineTo(s * 0.58, s * 0.58);
      ctx.quadraticCurveTo(s * 0.62, s * 0.74, s * 0.42, s * 0.74);
      ctx.lineTo(-s * 0.42, s * 0.74);
      ctx.quadraticCurveTo(-s * 0.62, s * 0.74, -s * 0.58, s * 0.58);
      ctx.closePath();
      ctx.fillStyle = accent2Color;
      ctx.fill();

      // Bubbles
      clayCircle(ctx, -s * 0.12, s * 0.42, s * 0.08, '#A7F3D0', false);
      clayCircle(ctx, s * 0.16, s * 0.52, s * 0.06, '#A7F3D0', false);
      clayRoundRect(ctx, -s * 0.25, -s * 0.84, s * 0.5, s * 0.14, s * 0.06, accentColor);
      break;
    }

    case 'globe': {
      clayCircle(ctx, 0, 0, s * 0.76, '#38BDF8');
      // Continents
      clayEllipse(ctx, -s * 0.25, -s * 0.18, s * 0.28, s * 0.2, '#10B981', 0.3, false);
      clayEllipse(ctx, s * 0.24, s * 0.14, s * 0.26, s * 0.28, '#10B981', -0.2, false);
      clayEllipse(ctx, s * 0.1, -s * 0.45, s * 0.22, s * 0.12, '#34D399', 0.1, false);
      // Latitude arc
      ctx.beginPath();
      ctx.ellipse(0, 0, s * 0.75, s * 0.26, 0, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.lineWidth = s * 0.04;
      ctx.stroke();
      break;
    }

    case 'map_pin': {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, -s * 0.22, s * 0.48, Math.PI * 0.85, Math.PI * 0.15);
      ctx.lineTo(0, s * 0.82);
      ctx.closePath();
      ctx.fillStyle = clayFill(ctx, 0, -s * 0.1, s * 0.85, '#EF4444');
      ctx.fill();
      ctx.restore();
      clayCircle(ctx, 0, -s * 0.22, s * 0.2, '#FFFBEB');
      break;
    }

    case 'paddy_wheat': {
      ctx.strokeStyle = '#CA8A04';
      ctx.lineWidth = s * 0.07;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-s * 0.1, s * 0.78);
      ctx.quadraticCurveTo(-s * 0.05, 0, s * 0.22, -s * 0.72);
      ctx.stroke();
      for (let i = 0; i < 5; i++) {
        const t = i / 4;
        const gx = -s * 0.02 + t * s * 0.2;
        const gy = s * 0.25 - t * s * 0.82;
        clayEllipse(ctx, gx - s * 0.16, gy, s * 0.14, s * 0.08, '#FACC15', -0.5);
        clayEllipse(ctx, gx + s * 0.16, gy - s * 0.06, s * 0.14, s * 0.08, '#F59E0B', 0.5);
      }
      break;
    }

    case 'clock': {
      clayCircle(ctx, 0, 0, s * 0.76, accentColor);
      clayCircle(ctx, 0, 0, s * 0.58, '#FFFBEB');
      ctx.strokeStyle = '#1E293B';
      ctx.lineWidth = s * 0.08;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -s * 0.36);
      ctx.moveTo(0, 0);
      ctx.lineTo(s * 0.28, s * 0.14);
      ctx.stroke();
      clayCircle(ctx, 0, 0, s * 0.08, '#EF4444', false);
      break;
    }

    case 'brain': {
      clayCircle(ctx, -s * 0.25, -s * 0.1, s * 0.42, '#F472B6');
      clayCircle(ctx, s * 0.25, -s * 0.1, s * 0.42, '#EC4899');
      clayCircle(ctx, -s * 0.2, s * 0.24, s * 0.3, '#F472B6');
      clayCircle(ctx, s * 0.2, s * 0.24, s * 0.3, '#EC4899');
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = s * 0.05;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.45);
      ctx.lineTo(0, s * 0.45);
      ctx.stroke();
      break;
    }

    case 'lightbulb': {
      clayCircle(ctx, 0, -s * 0.2, s * 0.5, '#FACC15');
      clayRoundRect(ctx, -s * 0.24, s * 0.25, s * 0.48, s * 0.28, s * 0.08, '#94A3B8');
      clayRoundRect(ctx, -s * 0.18, s * 0.54, s * 0.36, s * 0.16, s * 0.06, '#64748B');
      ctx.strokeStyle = '#FEF08A';
      ctx.lineWidth = s * 0.06;
      ctx.lineCap = 'round';
      for (let a = 0; a < 5; a++) {
        const ang = -Math.PI * 0.85 + (a / 4) * Math.PI * 0.7;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * s * 0.62, -s * 0.2 + Math.sin(ang) * s * 0.62);
        ctx.lineTo(Math.cos(ang) * s * 0.8, -s * 0.2 + Math.sin(ang) * s * 0.8);
        ctx.stroke();
      }
      break;
    }

    case 'rocket': {
      ctx.save();
      ctx.rotate(-0.45);
      // Flame
      clayEllipse(ctx, 0, s * 0.68, s * 0.18, s * 0.28, '#F97316');
      // Fins
      clayEllipse(ctx, -s * 0.32, s * 0.36, s * 0.2, s * 0.12, '#EF4444', -0.4);
      clayEllipse(ctx, s * 0.32, s * 0.36, s * 0.2, s * 0.12, '#EF4444', 0.4);
      // Body
      clayEllipse(ctx, 0, 0, s * 0.3, s * 0.66, '#F8FAFC');
      // Nose
      clayEllipse(ctx, 0, -s * 0.44, s * 0.22, s * 0.24, '#EF4444');
      // Window
      clayCircle(ctx, 0, -s * 0.08, s * 0.16, '#38BDF8');
      ctx.restore();
      break;
    }

    case 'coin': {
      clayCircle(ctx, 0, 0, s * 0.74, '#F59E0B');
      clayCircle(ctx, 0, 0, s * 0.56, '#FBBF24');
      ctx.fillStyle = '#92400E';
      ctx.font = `800 ${Math.round(s * 0.68)}px "Anek Bangla", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('৳', 0, s * 0.04);
      break;
    }

    case 'chart_up':
    case 'chart_down': {
      const up = name === 'chart_up';
      clayRoundRect(ctx, -s * 0.78, -s * 0.68, s * 1.56, s * 1.36, s * 0.16, '#FFFFFF');
      const bars = up ? [0.35, 0.58, 0.85] : [0.85, 0.58, 0.35];
      const barCol = up ? '#10B981' : '#EF4444';
      bars.forEach((h, i) => {
        const bx = -s * 0.52 + i * s * 0.42;
        const bh = s * h;
        clayRoundRect(ctx, bx, s * 0.45 - bh, s * 0.24, bh, s * 0.05, barCol);
      });
      break;
    }

    case 'magnifying_glass': {
      ctx.save();
      ctx.rotate(-0.4);
      clayRoundRect(ctx, -s * 0.1, s * 0.28, s * 0.2, s * 0.68, s * 0.09, '#92400E');
      clayCircle(ctx, 0, -s * 0.2, s * 0.54, accent2Color);
      clayCircle(ctx, 0, -s * 0.2, s * 0.38, '#E0F2FE');
      ctx.restore();
      break;
    }

    case 'scale_balance': {
      clayRoundRect(ctx, -s * 0.45, s * 0.6, s * 0.9, s * 0.18, s * 0.08, '#475569');
      clayRoundRect(ctx, -s * 0.08, -s * 0.55, s * 0.16, s * 1.2, s * 0.06, '#64748B');
      clayRoundRect(ctx, -s * 0.7, -s * 0.48, s * 1.4, s * 0.12, s * 0.06, accentColor);
      clayCircle(ctx, -s * 0.54, s * 0.12, s * 0.24, '#FDE68A');
      clayCircle(ctx, s * 0.54, s * 0.04, s * 0.24, accent2Color);
      break;
    }

    case 'shield': {
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.78);
      ctx.lineTo(s * 0.66, -s * 0.52);
      ctx.quadraticCurveTo(s * 0.66, s * 0.42, 0, s * 0.84);
      ctx.quadraticCurveTo(-s * 0.66, s * 0.42, -s * 0.66, -s * 0.52);
      ctx.closePath();
      ctx.fillStyle = clayFill(ctx, 0, 0, s * 0.9, accent2Color);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = s * 0.12;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-s * 0.24, 0);
      ctx.lineTo(-s * 0.05, s * 0.2);
      ctx.lineTo(s * 0.28, -s * 0.2);
      ctx.stroke();
      break;
    }

    case 'trophy': {
      clayRoundRect(ctx, -s * 0.36, s * 0.54, s * 0.72, s * 0.22, s * 0.08, '#92400E');
      clayRoundRect(ctx, -s * 0.12, s * 0.2, s * 0.24, s * 0.38, s * 0.06, '#D97706');
      clayEllipse(ctx, 0, -s * 0.2, s * 0.52, s * 0.54, '#F59E0B');
      clayCircle(ctx, 0, -s * 0.2, s * 0.22, '#FEF3C7', false);
      break;
    }

    case 'person_thinking':
    case 'person_presenting': {
      clayEllipse(ctx, 0, s * 0.44, s * 0.54, s * 0.38, accent2Color);
      clayCircle(ctx, 0, -s * 0.22, s * 0.36, '#FDBA74');
      // Hair cap
      clayEllipse(ctx, 0, -s * 0.46, s * 0.34, s * 0.16, '#1E293B', 0, false);
      clayCircle(ctx, -s * 0.12, -s * 0.22, s * 0.045, '#1E293B', false);
      clayCircle(ctx, s * 0.12, -s * 0.22, s * 0.045, '#1E293B', false);
      if (name === 'person_thinking') {
        clayCircle(ctx, s * 0.52, -s * 0.62, s * 0.16, '#FDE047');
      } else {
        clayRoundRect(ctx, s * 0.38, -s * 0.35, s * 0.44, s * 0.48, s * 0.08, '#FEF3C7');
      }
      break;
    }

    case 'cursor_hand': {
      ctx.beginPath();
      ctx.moveTo(-s * 0.2, -s * 0.75);
      ctx.lineTo(s * 0.52, s * 0.05);
      ctx.lineTo(s * 0.14, s * 0.08);
      ctx.lineTo(s * 0.34, s * 0.66);
      ctx.lineTo(s * 0.08, s * 0.76);
      ctx.lineTo(-s * 0.12, s * 0.18);
      ctx.lineTo(-s * 0.4, s * 0.42);
      ctx.closePath();
      ctx.fillStyle = clayFill(ctx, 0, 0, s * 0.85, '#FFFFFF');
      ctx.fill();
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = s * 0.08;
      ctx.lineJoin = 'round';
      ctx.stroke();
      break;
    }

    case 'warning': {
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.78);
      ctx.lineTo(s * 0.76, s * 0.64);
      ctx.lineTo(-s * 0.76, s * 0.64);
      ctx.closePath();
      ctx.fillStyle = clayFill(ctx, 0, 0, s * 0.9, '#EF4444');
      ctx.fill();
      clayRoundRect(ctx, -s * 0.07, -s * 0.32, s * 0.14, s * 0.5, s * 0.06, '#FFFFFF');
      clayCircle(ctx, 0, s * 0.36, s * 0.08, '#FFFFFF', false);
      break;
    }

    case 'check_badge': {
      clayCircle(ctx, 0, 0, s * 0.74, '#10B981');
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = s * 0.14;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-s * 0.3, s * 0.04);
      ctx.lineTo(-s * 0.06, s * 0.28);
      ctx.lineTo(s * 0.34, -s * 0.22);
      ctx.stroke();
      break;
    }

    case 'question_mark': {
      clayCircle(ctx, 0, 0, s * 0.74, accentColor);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(s * 0.95)}px "Anek Bangla", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('?', 0, s * 0.05);
      break;
    }

    case 'microscope': {
      clayRoundRect(ctx, -s * 0.48, s * 0.56, s * 0.96, s * 0.2, s * 0.08, '#334155');
      clayRoundRect(ctx, -s * 0.08, -s * 0.64, s * 0.24, s * 0.78, s * 0.08, accent2Color);
      clayRoundRect(ctx, -s * 0.35, s * 0.26, s * 0.7, s * 0.14, s * 0.05, '#94A3B8');
      break;
    }

    case 'atom': {
      clayCircle(ctx, 0, 0, s * 0.22, accentColor);
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 3 + timeSec * 0.5);
        ctx.beginPath();
        ctx.ellipse(0, 0, s * 0.75, s * 0.26, 0, 0, Math.PI * 2);
        ctx.strokeStyle = accent2Color;
        ctx.lineWidth = s * 0.06;
        ctx.stroke();
        ctx.restore();
      }
      break;
    }

    case 'calendar': {
      clayRoundRect(ctx, -s * 0.68, -s * 0.58, s * 1.36, s * 1.24, s * 0.14, '#FFFFFF');
      clayRoundRect(ctx, -s * 0.68, -s * 0.58, s * 1.36, s * 0.36, s * 0.14, '#EF4444');
      clayCircle(ctx, 0, s * 0.16, s * 0.22, accentColor);
      break;
    }

    case 'megaphone': {
      ctx.save();
      ctx.rotate(-0.2);
      clayRoundRect(ctx, -s * 0.6, -s * 0.22, s * 0.5, s * 0.44, s * 0.1, accentColor);
      ctx.beginPath();
      ctx.moveTo(-s * 0.1, -s * 0.22);
      ctx.lineTo(s * 0.64, -s * 0.52);
      ctx.lineTo(s * 0.64, s * 0.52);
      ctx.lineTo(-s * 0.1, s * 0.22);
      ctx.closePath();
      ctx.fillStyle = clayFill(ctx, s * 0.25, 0, s * 0.65, '#F8FAFC');
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'heart': {
      ctx.beginPath();
      ctx.moveTo(0, s * 0.68);
      ctx.bezierCurveTo(-s * 0.88, s * 0.12, -s * 0.78, -s * 0.68, 0, -s * 0.22);
      ctx.bezierCurveTo(s * 0.78, -s * 0.68, s * 0.88, s * 0.12, 0, s * 0.68);
      ctx.fillStyle = clayFill(ctx, 0, 0, s * 0.9, '#EF4444');
      ctx.fill();
      break;
    }

    case 'lightning': {
      ctx.beginPath();
      ctx.moveTo(s * 0.12, -s * 0.8);
      ctx.lineTo(-s * 0.45, s * 0.08);
      ctx.lineTo(-s * 0.04, s * 0.08);
      ctx.lineTo(-s * 0.18, s * 0.8);
      ctx.lineTo(s * 0.48, -s * 0.1);
      ctx.lineTo(s * 0.06, -s * 0.1);
      ctx.closePath();
      ctx.fillStyle = clayFill(ctx, 0, 0, s * 0.9, '#FACC15');
      ctx.fill();
      break;
    }

    case 'gear': {
      ctx.save();
      ctx.rotate(timeSec * 0.4);
      for (let i = 0; i < 8; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 4);
        clayRoundRect(ctx, -s * 0.14, -s * 0.78, s * 0.28, s * 0.3, s * 0.06, '#64748B');
        ctx.restore();
      }
      clayCircle(ctx, 0, 0, s * 0.54, '#94A3B8');
      clayCircle(ctx, 0, 0, s * 0.22, '#1E293B', false);
      ctx.restore();
      break;
    }

    case 'camera': {
      clayRoundRect(ctx, -s * 0.72, -s * 0.44, s * 1.44, s * 0.96, s * 0.16, '#334155');
      clayRoundRect(ctx, -s * 0.3, -s * 0.62, s * 0.6, s * 0.24, s * 0.08, '#475569');
      clayCircle(ctx, 0, s * 0.04, s * 0.34, '#38BDF8');
      clayCircle(ctx, 0, s * 0.04, s * 0.16, '#0F172A', false);
      break;
    }

    case 'laptop': {
      clayRoundRect(ctx, -s * 0.66, -s * 0.56, s * 1.32, s * 0.88, s * 0.1, '#1E293B');
      clayRoundRect(ctx, -s * 0.56, -s * 0.46, s * 1.12, s * 0.68, s * 0.05, '#38BDF8');
      clayRoundRect(ctx, -s * 0.82, s * 0.34, s * 1.64, s * 0.2, s * 0.08, '#94A3B8');
      break;
    }

    case 'target': {
      clayCircle(ctx, 0, 0, s * 0.76, '#EF4444');
      clayCircle(ctx, 0, 0, s * 0.52, '#FFFFFF');
      clayCircle(ctx, 0, 0, s * 0.28, '#EF4444');
      break;
    }

    case 'arrow_cycle': {
      ctx.strokeStyle = accent2Color;
      ctx.lineWidth = s * 0.14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.54, 0.3, Math.PI * 1.75);
      ctx.stroke();
      clayCircle(ctx, 0, 0, s * 0.2, accentColor);
      break;
    }

    case 'star_medal': {
      clayCircle(ctx, 0, 0, s * 0.72, accentColor);
      ctx.fillStyle = '#FFFFFF';
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const outerAng = -Math.PI / 2 + (i * Math.PI * 2) / 5;
        const innerAng = outerAng + Math.PI / 5;
        const ox = Math.cos(outerAng) * s * 0.44;
        const oy = Math.sin(outerAng) * s * 0.44;
        const ix = Math.cos(innerAng) * s * 0.2;
        const iy = Math.sin(innerAng) * s * 0.2;
        if (i === 0) ctx.moveTo(ox, oy);
        else ctx.lineTo(ox, oy);
        ctx.lineTo(ix, iy);
      }
      ctx.closePath();
      ctx.fill();
      break;
    }

    case 'speaker': {
      clayRoundRect(ctx, -s * 0.56, -s * 0.26, s * 0.42, s * 0.52, s * 0.08, accent2Color);
      ctx.beginPath();
      ctx.moveTo(-s * 0.14, -s * 0.26);
      ctx.lineTo(s * 0.34, -s * 0.56);
      ctx.lineTo(s * 0.34, s * 0.56);
      ctx.lineTo(-s * 0.14, s * 0.26);
      ctx.closePath();
      ctx.fillStyle = clayFill(ctx, 0, 0, s * 0.6, accentColor);
      ctx.fill();
      ctx.strokeStyle = accentColor;
      ctx.lineWidth = s * 0.08;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(s * 0.38, 0, s * 0.24, -0.7, 0.7);
      ctx.stroke();
      break;
    }

    case 'ship': {
      // Smokestacks
      clayRoundRect(ctx, -s * 0.28, -s * 0.68, s * 0.18, s * 0.34, s * 0.04, '#EF4444');
      clayRoundRect(ctx, s * 0.02, -s * 0.62, s * 0.18, s * 0.28, s * 0.04, '#F59E0B');
      // Cabin deck
      clayRoundRect(ctx, -s * 0.44, -s * 0.36, s * 0.88, s * 0.36, s * 0.08, '#F8FAFC');
      // Cabin windows
      clayCircle(ctx, -s * 0.22, -s * 0.18, s * 0.055, '#38BDF8', false);
      clayCircle(ctx, 0, -s * 0.18, s * 0.055, '#38BDF8', false);
      clayCircle(ctx, s * 0.22, -s * 0.18, s * 0.055, '#38BDF8', false);
      // Curved ship hull
      ctx.save();
      ctx.shadowColor = 'rgba(15,23,42,0.22)';
      ctx.shadowBlur = s * 0.22;
      ctx.shadowOffsetY = s * 0.1;
      ctx.beginPath();
      ctx.moveTo(-s * 0.78, -s * 0.02);
      ctx.lineTo(s * 0.78, -s * 0.02);
      ctx.lineTo(s * 0.56, s * 0.46);
      ctx.lineTo(-s * 0.56, s * 0.46);
      ctx.closePath();
      ctx.fillStyle = clayFill(ctx, 0, s * 0.2, s * 0.85, '#1E3A8A');
      ctx.fill();
      ctx.restore();
      // Accent waterline stripe
      clayRoundRect(ctx, -s * 0.6, s * 0.32, s * 1.2, s * 0.14, s * 0.06, '#DC2626');
      // Animated water wave at bottom
      const waveShift = Math.sin(timeSec * 2.5) * s * 0.06;
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = s * 0.09;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-s * 0.76, s * 0.58 + waveShift);
      ctx.quadraticCurveTo(-s * 0.36, s * 0.44 - waveShift, 0, s * 0.58 + waveShift);
      ctx.quadraticCurveTo(s * 0.36, s * 0.72 - waveShift, s * 0.76, s * 0.58 + waveShift);
      ctx.stroke();
      break;
    }

    case 'water_wave': {
      const bob = Math.sin(timeSec * 2.2) * s * 0.05;
      clayCircle(ctx, 0, 0, s * 0.74, '#0284C7');
      // Glossy wave bands
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, s * 0.72, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = '#38BDF8';
      ctx.beginPath();
      ctx.moveTo(-s * 0.85, s * 0.08 + bob);
      ctx.bezierCurveTo(-s * 0.35, -s * 0.22 - bob, s * 0.25, s * 0.34 + bob, s * 0.85, -s * 0.02 - bob);
      ctx.lineTo(s * 0.85, s * 0.85);
      ctx.lineTo(-s * 0.85, s * 0.85);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#E0F2FE';
      ctx.beginPath();
      ctx.moveTo(-s * 0.85, s * 0.34 - bob);
      ctx.bezierCurveTo(-s * 0.25, s * 0.14 + bob, s * 0.3, s * 0.5 - bob, s * 0.85, s * 0.28 + bob);
      ctx.lineTo(s * 0.85, s * 0.85);
      ctx.lineTo(-s * 0.85, s * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'iron_block': {
      // 3D isometric metallic ingot / block
      ctx.save();
      ctx.shadowColor = 'rgba(15,23,42,0.28)';
      ctx.shadowBlur = s * 0.25;
      ctx.shadowOffsetY = s * 0.14;
      // Top face
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.62);
      ctx.lineTo(s * 0.68, -s * 0.28);
      ctx.lineTo(0, s * 0.06);
      ctx.lineTo(-s * 0.68, -s * 0.28);
      ctx.closePath();
      ctx.fillStyle = clayFill(ctx, 0, -s * 0.28, s * 0.75, '#CBD5E1');
      ctx.fill();
      // Left face
      ctx.beginPath();
      ctx.moveTo(-s * 0.68, -s * 0.28);
      ctx.lineTo(0, s * 0.06);
      ctx.lineTo(0, s * 0.66);
      ctx.lineTo(-s * 0.68, s * 0.3);
      ctx.closePath();
      ctx.fillStyle = '#64748B';
      ctx.fill();
      // Right face
      ctx.beginPath();
      ctx.moveTo(s * 0.68, -s * 0.28);
      ctx.lineTo(0, s * 0.06);
      ctx.lineTo(0, s * 0.66);
      ctx.lineTo(s * 0.68, s * 0.3);
      ctx.closePath();
      ctx.fillStyle = '#475569';
      ctx.fill();
      ctx.restore();
      break;
    }

    case 'anchor': {
      clayCircle(ctx, 0, -s * 0.56, s * 0.18, '#64748B');
      clayCircle(ctx, 0, -s * 0.56, s * 0.08, '#0F172A', false);
      clayRoundRect(ctx, -s * 0.08, -s * 0.42, s * 0.16, s * 1.0, s * 0.06, '#475569');
      clayRoundRect(ctx, -s * 0.38, -s * 0.22, s * 0.76, s * 0.14, s * 0.06, '#94A3B8');
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = s * 0.16;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, s * 0.18, s * 0.52, 0.25, Math.PI - 0.25);
      ctx.stroke();
      break;
    }

    case 'magnet': {
      ctx.strokeStyle = '#EF4444';
      ctx.lineWidth = s * 0.28;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.arc(0, s * 0.04, s * 0.48, Math.PI, 0, false);
      ctx.moveTo(-s * 0.48, s * 0.04);
      ctx.lineTo(-s * 0.48, s * 0.55);
      ctx.moveTo(s * 0.48, s * 0.04);
      ctx.lineTo(s * 0.48, s * 0.55);
      ctx.stroke();
      clayRoundRect(ctx, -s * 0.62, s * 0.38, s * 0.28, s * 0.28, s * 0.05, '#CBD5E1');
      clayRoundRect(ctx, s * 0.34, s * 0.38, s * 0.28, s * 0.28, s * 0.05, '#CBD5E1');
      break;
    }

    case 'sun': {
      ctx.save();
      ctx.rotate(timeSec * 0.3);
      for (let i = 0; i < 8; i++) {
        ctx.save();
        ctx.rotate((i * Math.PI) / 4);
        clayRoundRect(ctx, -s * 0.07, -s * 0.84, s * 0.14, s * 0.24, s * 0.06, '#F59E0B');
        ctx.restore();
      }
      ctx.restore();
      clayCircle(ctx, 0, 0, s * 0.5, '#FACC15');
      break;
    }

    case 'moon': {
      clayCircle(ctx, 0, 0, s * 0.66, '#FEF08A');
      clayCircle(ctx, -s * 0.22, -s * 0.16, s * 0.14, '#EAB308', false);
      clayCircle(ctx, s * 0.18, s * 0.22, s * 0.18, '#EAB308', false);
      clayCircle(ctx, s * 0.24, -s * 0.26, s * 0.09, '#EAB308', false);
      break;
    }

    case 'building': {
      clayRoundRect(ctx, -s * 0.54, -s * 0.72, s * 1.08, s * 1.44, s * 0.1, '#3B82F6');
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 2; col++) {
          clayRoundRect(
            ctx,
            -s * 0.36 + col * s * 0.42,
            -s * 0.54 + row * s * 0.34,
            s * 0.3,
            s * 0.22,
            s * 0.04,
            '#FEF08A'
          );
        }
      }
      clayRoundRect(ctx, -s * 0.16, s * 0.38, s * 0.32, s * 0.34, s * 0.04, '#1E293B');
      break;
    }

    default: {
      clayCircle(ctx, 0, 0, s * 0.68, accentColor);
      clayCircle(ctx, 0, 0, s * 0.3, '#FFFFFF', false);
      break;
    }
  }

  ctx.restore();
}
