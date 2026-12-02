export type AspectRatioSize = '16:9' | '9:16' | '1:1' | '4:5';

export type CameraType = 'punch_zoom' | 'pan_right' | 'pan_left' | 'zoom_in' | 'wide';

export type SfxName =
  | 'pop'
  | 'whoosh'
  | 'chime'
  | 'strike'
  | 'ding'
  | 'click'
  | 'tick'
  | 'sparkle'
  | 'thud'
  | 'success'
  | 'none';

export type MusicMood = 'happy' | 'curious' | 'dramatic' | 'tech' | 'off';

export type SubtitleStyle = 'typewriter' | 'word_highlight' | 'clean_bar';

export type InputMode = 'topic' | 'script' | 'oneline';

export type DurationPreset =
  | 'auto'
  | '15s'
  | '30s'
  | '45s'
  | '1m'
  | '3m'
  | '5m'
  | '7m'
  | '10m'
  | '15m'
  | 'custom';

export interface MotionColors {
  bg: string;
  bg2: string;
  cardBg?: string;
  text: string;
  accent: string;
  accent2: string;
  danger: string;
}

export interface CameraConfig {
  type: CameraType;
  fromScale?: number;
  toScale?: number;
  panX?: number;
  panY?: number;
}

export interface CustomPart {
  type: 'circle' | 'ellipse' | 'rect' | 'capsule' | 'polygon' | 'arc' | 'path' | 'line';
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  r?: number;
  rx?: number;
  ry?: number;
  pts?: [number, number][];
  d?: string;
  startAngle?: number;
  endAngle?: number;
  color?: string;
  stroke?: string;
  strokeWidth?: number;
  shadow?: boolean;
  highlight?: boolean;
  rotation?: number;
}

export interface MorphStage {
  icon?: string;
  label: string;
  sublabel?: string;
  color?: string;
}

export interface TimelineNode {
  label: string;
  sublabel?: string;
  icon?: string;
}

export interface BaseElement {
  id?: string;
  delay?: number;
  dur?: number;
  opacity?: number;
}

export interface GlowElement extends BaseElement {
  type: 'glow';
  x: number;
  y: number;
  r: number;
  color: string;
}

export interface CardElement extends BaseElement {
  type: 'card';
  x: number;
  y: number;
  w: number;
  h: number;
  bg?: string;
  borderColor?: string;
  radius?: number;
  enter?: 'slideLeft' | 'slideRight' | 'pop' | 'fade';
  children?: MotionElement[];
}

export interface PillElement extends BaseElement {
  type: 'pill';
  x: number;
  y: number;
  label: string;
  bg?: string;
  color?: string;
  enter?: 'pop' | 'slideUp' | 'fade';
}

export interface TextElement extends BaseElement {
  type: 'text';
  x: number;
  y: number;
  text: string;
  size?: number;
  weight?: number | string;
  align?: 'left' | 'center' | 'right';
  color?: string;
  maxWidth?: number;
  enter?: 'focus' | 'typewriter' | 'slideUp' | 'swap';
  swapWords?: string[];
  swapInterval?: number;
}

export interface CounterElement extends BaseElement {
  type: 'counter';
  x: number;
  y: number;
  from?: number;
  to: number;
  prefix?: string;
  suffix?: string;
  size?: number;
  color?: string;
  align?: 'left' | 'center' | 'right';
  useBanglaDigits?: boolean;
}

export interface Icon3DElement extends BaseElement {
  type: 'icon3d';
  x: number;
  y: number;
  size: number;
  name: string;
  parts?: CustomPart[];
  color?: string;
  enter?: 'pop' | 'slideUp' | 'slideLeft' | 'slideRight' | 'fade';
  idleFloat?: boolean;
}

export interface AccentElement extends BaseElement {
  type: 'accent';
  kind: 'underline' | 'strike' | 'rings' | 'sparkles' | 'glow_pulse';
  x: number;
  y: number;
  w?: number;
  h?: number;
  r?: number;
  count?: number;
  color?: string;
}

export interface LineElement extends BaseElement {
  type: 'line';
  pts: [number, number][];
  color?: string;
  width?: number;
  dashed?: boolean;
  arrowEnd?: boolean;
}

export interface TimelineElement extends BaseElement {
  type: 'timeline';
  x: number;
  y: number;
  w: number;
  pts?: [number, number][];
  labels?: string[];
  nodes?: TimelineNode[];
  color?: string;
  accentColor?: string;
  dashed?: boolean;
}

export interface PathFollowElement extends BaseElement {
  type: 'pathfollow';
  targetId?: string;
  icon?: string;
  iconSize?: number;
  pts: [number, number][];
  autoRotate?: boolean;
  flipOnReverse?: boolean;
  showTrail?: boolean;
  trailColor?: string;
}

export interface MorphElement extends BaseElement {
  type: 'morph';
  x: number;
  y: number;
  w?: number;
  stages: MorphStage[];
  connector?: 'arrow' | 'dna' | 'line';
}

export interface ButtonElement extends BaseElement {
  type: 'button';
  x: number;
  y: number;
  label: string;
  bg?: string;
  color?: string;
  clickAtSec?: number;
  showCursor?: boolean;
}

export type MotionElement =
  | GlowElement
  | CardElement
  | PillElement
  | TextElement
  | CounterElement
  | Icon3DElement
  | AccentElement
  | LineElement
  | TimelineElement
  | PathFollowElement
  | MorphElement
  | ButtonElement;

export interface MotionScene {
  id: string;
  name: string;
  dur: number;
  voiceText: string;
  camera: CameraConfig;
  sfx: SfxName;
  lookOverride?: string;
  elements: MotionElement[];
}

export interface MotionProject {
  bm: 'free';
  spec: 4;
  title: string;
  size: AspectRatioSize;
  look: string;
  blendedLooks?: string[];
  colors: MotionColors;
  music: {
    src: 'auto' | string;
    mood: MusicMood;
  };
  introOutro?: {
    enabled: boolean;
    brandName: string;
    badgeText: string;
  };
  scenes: MotionScene[];
}

export interface ScenePlanBeat {
  id: string;
  name: string;
  dur: number;
  show: string;
  text: string;
  motion: string;
  voiceText: string;
  sfx: SfxName;
}

export interface ScenePlan {
  title: string;
  size: AspectRatioSize;
  look: string;
  scenes: ScenePlanBeat[];
}

export interface LookTheme {
  id: string;
  name: string;
  bnLabel: string;
  bg: string;
  bg2: string;
  cardBg: string;
  textPrimary: string;
  accent: string;
  accent2: string;
  danger: string;
  gridStyle: 'dots' | 'grid' | 'blueprint' | 'paper' | 'clean';
  borderColor: string;
  isDark: boolean;
}

export interface StudioPreferences {
  planFirst: boolean;
  ownVoiceLater: boolean;
  subtitleEnabled: boolean;
  subtitleStyle: SubtitleStyle;
  logoIntroEnabled: boolean;
  brandName: string;
  brandBadge: string;
  musicMood: MusicMood;
}

export interface PlatformSeoPackage {
  platform: 'tiktok' | 'fb_short' | 'fb_long' | 'yt_short' | 'yt_long';
  platformLabel: string;
  title: string;
  description: string;
  tags: string; // STRICTLY comma-separated
  hashtags: string; // STRICTLY space-separated with NO commas
  chapters?: string;
}

export interface ViralMetadataReport {
  categoryBn: string;
  categoryEn: string;
  reasonBn: string;
  packages: PlatformSeoPackage[];
}
