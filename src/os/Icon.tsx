import { useEffect, useState } from 'react';
import { FluentAppIcon } from './FluentAppIcon';
import {
  GLASISPECT_MATERIALS,
  GlasispectIconStyle,
  GlasispectMaterialId,
  loadGlassium6BetaConfig,
} from './glasispectMaterialEngine';
import {
  FolderOpen,
  Globe,
  SquareTerminal,
  Settings,
  FileText,
  Folder,
  File,
  Image as ImageIcon,
  Search,
  Wifi,
  Bluetooth,
  Sun,
  Moon,
  Volume2,
  VolumeX,
  Battery,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  X,
  Minus,
  Maximize2,
  Minimize2,
  Power,
  User,
  Pin,
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Lock,
  Unlock,
  Home,
  Download,
  HardDrive,
  Monitor,
  Palette,
  Info,
  Save,
  Plus,
  Trash2,
  RefreshCw,
  Maximize,
  CornerDownLeft,
  Gamepad2,
  Upload,
  Sparkles,
  Zap,
  AlignCenter,
  AlignLeft,
  Layers,
  Keyboard,
  Store,
  PenTool,
  Grid3x3,
  GitBranch,
  Star,
  Rocket,
  LayoutGrid,
  Check,
  Activity,
  Calendar,
  Music,
  Clock,
  Sliders,
  Cpu,
  ListTodo,
  Radio,
  Eye,
  EyeOff,
  Apple,
  Layout,
  Smartphone,
  Play,
  Pause,
  Shield,
  Compass,
  Flame,
  Terminal,
  Gauge,
  SlidersHorizontal,
  ExternalLink,
  MessageSquare,
  Send,
  HelpCircle,
  Hash,
  Binary,
  SkipForward,
  SkipBack,
  Repeat,
  Shuffle,
  Mic2,
  Volume1,
  ShieldCheck,
  Server,
  ListMusic,
  Disc,
  CloudSun,
  CloudRain,
  Cloud,
  Wind,
  Droplets,
  Thermometer,
  Timer,
  Bell,
  Bot,
  AlarmClock,
  Navigation,
  Flashlight,
  Camera,
  Hand,
  Calculator,
  BookOpen,
  List,
  History,
  XCircle,
  BatteryCharging,
  Mic,
  Square,
  AppWindow,
  CheckCircle2,
  RotateCcw,
  MousePointer,
  Tv,
  Film,
  Video,
  Clapperboard,
  Key,
  Code2,
  CloudFog,
  Snowflake,
  CloudLightning,
  CloudDrizzle,
  CloudSnow,
  MapPin,
  Map as MapIcon,
  Umbrella,
  AlertCircle,
} from 'lucide-react';

const map = {
  entertainment: Tv,
  Tv,
  Film,
  Video,
  Clapperboard,
  Key,
  Code2,
  CloudFog,
  Snowflake,
  CloudLightning,
  CloudDrizzle,
  CloudSnow,
  MapPin,
  Map: MapIcon,
  Umbrella,
  AlertCircle,
  CloudSun,
  CloudRain,
  Cloud,
  Wind,
  Droplets,
  Thermometer,
  Timer,
  Bell,
  Bot,
  AlarmClock,
  Navigation,
  Flashlight,
  Camera,
  Hand,
  Calculator,
  BookOpen,
  List,
  History,
  XCircle,
  BatteryCharging,
  Mic,
  Square,
  AppWindow,
  CheckCircle2,
  RotateCcw,
  MousePointer,
  FolderOpen,
  Globe,
  SquareTerminal,
  Settings,
  FileText,
  Folder,
  File,
  ImageIcon,
  Search,
  Wifi,
  Bluetooth,
  Sun,
  Moon,
  Volume2,
  VolumeX,
  Battery,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  X,
  Minus,
  Maximize2,
  Minimize2,
  Power,
  User,
  Pin,
  ArrowLeft,
  ArrowRight,
  RotateCw,
  Lock,
  Unlock,
  Home,
  Download,
  HardDrive,
  Monitor,
  Palette,
  Info,
  Save,
  Plus,
  Trash2,
  RefreshCw,
  Maximize,
  CornerDownLeft,
  Gamepad2,
  Upload,
  Sparkles,
  Zap,
  AlignCenter,
  AlignLeft,
  Layers,
  Keyboard,
  Store,
  PenTool,
  Grid3x3,
  GitBranch,
  Star,
  Rocket,
  LayoutGrid,
  Check,
  Activity,
  Calendar,
  Music,
  Clock,
  Sliders,
  Cpu,
  ListTodo,
  Radio,
  Eye,
  EyeOff,
  Apple,
  Layout,
  Smartphone,
  Play,
  Pause,
  Shield,
  Compass,
  Flame,
  Terminal,
  Gauge,
  SlidersHorizontal,
  ExternalLink,
  MessageSquare,
  Send,
  HelpCircle,
  Hash,
  Binary,
  SkipForward,
  SkipBack,
  Repeat,
  Shuffle,
  Mic2,
  Volume1,
  ShieldCheck,
  Server,
  ListMusic,
  Disc,
};

export type IconName = keyof typeof map;

const FLUENT_APP_IDS = new Set([
  'browser',
  'chat',
  'entertainment',
  'synth',
  'notepad',
  'glassnote',
  'terminal',
  'explorer',
  'calculator',
  'settings',
  'game',
  'retrocade',
  'paint',
  'studio',
  'glassexcel',
  'glassppt',
  'taskmanager',
  'sysmon',
  'sysinfo',
  'appstore',
  'ai',
  'weather',
  'calendar',
  'clock',
  'recycle',
  'glassblox',
  'garageband',
  'sonicstudio',
  'tsxrunner',
  'pomodoro',
  'unitconverter',
  'colorpicker',
  'passgen',
  'qrcode',
  'jsonformat',
  'regex',
  'markdown',
  'kanban',
  'habit',
  'expense',
  'bmi',
  'worldclock',
  'morse',
  'base64',
  'diff',
  'wordcount',
  'flashcards',
  'whiteboard',
  'drumpad',
  'tuner',
  'minesweeper',
  'tictactoe',
  'memory',
  'typing',
  'sudoku',
  'periodic',
  'dictionary',
]);

function FluentStyledAppIcon({
  appId,
  size,
  className = '',
  onClick,
  forceIconStyle,
  forceMaterialId,
}: {
  appId: string;
  size: number;
  className?: string;
  onClick?: () => void;
  forceIconStyle?: string;
  forceMaterialId?: string;
}) {
  const [betaCfg, setBetaCfg] = useState(() => loadGlassium6BetaConfig());

  useEffect(() => {
    const onChange = () => setBetaCfg(loadGlassium6BetaConfig());
    window.addEventListener('glassium6-beta-config-changed', onChange);
    return () => window.removeEventListener('glassium6-beta-config-changed', onChange);
  }, []);

  const iconStyle = (forceIconStyle || betaCfg.iconStyle || 'classic') as GlasispectIconStyle;
  const matId = (forceMaterialId || betaCfg.activeMaterial || 'sapphire') as GlasispectMaterialId;

  if (iconStyle === 'crystal') {
    return (
      <span
        onClick={onClick}
        className={`relative inline-flex items-center justify-center rounded-xl overflow-hidden shrink-0 ${className}`}
        style={{
          width: size,
          height: size,
          filter: 'drop-shadow(0 4px 10px rgba(56, 189, 248, 0.35))',
        }}
      >
        <FluentAppIcon appId={appId} size={size} />
        <span
          className="pointer-events-none absolute inset-0 rounded-xl border border-white/50"
          style={{
            background:
              'linear-gradient(135deg, rgba(255,255,255,0.38) 0%, rgba(125,211,252,0.12) 45%, rgba(192,132,252,0.22) 100%)',
            mixBlendMode: 'screen',
          }}
        />
      </span>
    );
  }

  if (iconStyle === 'material') {
    const mat = GLASISPECT_MATERIALS[matId] || GLASISPECT_MATERIALS.sapphire;
    const [r1, g1, b1] = mat.rgb;
    const [r2, g2, b2] = mat.secondaryRgb;
    return (
      <span
        onClick={onClick}
        className={`relative inline-flex items-center justify-center rounded-xl overflow-hidden shrink-0 ${className}`}
        style={{
          width: size,
          height: size,
          filter: `drop-shadow(0 4px 10px rgba(${r1}, ${g1}, ${b1}, 0.45))`,
        }}
      >
        <FluentAppIcon appId={appId} size={size} />
        <span
          className="pointer-events-none absolute inset-0 rounded-xl"
          style={{
            border: `1.5px solid rgba(${r2}, ${g2}, ${b2}, 0.65)`,
            background: `linear-gradient(135deg, rgba(${r2}, ${g2}, ${b2}, 0.34) 0%, rgba(${r1}, ${g1}, ${b1}, 0.16) 100%)`,
            mixBlendMode: 'overlay',
          }}
        />
      </span>
    );
  }

  return (
    <span onClick={onClick} className={`inline-flex items-center justify-center shrink-0 ${className}`}>
      <FluentAppIcon appId={appId} size={size} />
    </span>
  );
}

export function Icon({
  name,
  className,
  size = 16,
  onClick,
  strokeWidth = 1.65,
  fluent = true,
  forceIconStyle,
  forceMaterialId,
}: {
  name: string;
  className?: string;
  size?: number;
  onClick?: () => void;
  strokeWidth?: number;
  fluent?: boolean;
  forceIconStyle?: string;
  forceMaterialId?: string;
}) {
  const lower = (name || '').toLowerCase();
  if (fluent !== false && FLUENT_APP_IDS.has(lower)) {
    return (
      <FluentStyledAppIcon
        appId={lower}
        size={size}
        className={className}
        onClick={onClick}
        forceIconStyle={forceIconStyle}
        forceMaterialId={forceMaterialId}
      />
    );
  }
  const C = (map as Record<string, typeof FolderOpen>)[name] ?? File;
  return <C className={className} size={size} strokeWidth={strokeWidth} onClick={onClick} />;
}
