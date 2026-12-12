import React from 'react';
import { AppId } from './types';

interface FluentAppIconProps {
  appId: AppId | string;
  size?: number;
  className?: string;
}

export function resolveFluentIconType(): boolean {
  return true;
}

export const FluentAppIcon: React.FC<FluentAppIconProps> = ({ appId, size = 24, className = '' }) => {
  const id = (appId || '').toString().toLowerCase();

  // Bespoke GlassiumOS SVG icon: 2 translucent glass plates + vibrant gradient core + glossy light highlight
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 select-none ${className}`}
    >
      <defs>
        <linearGradient id={`grad-bg-${id}`} x1="8" y1="8" x2="56" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={getGradientColors(id)[0]} />
          <stop offset="50%" stopColor={getGradientColors(id)[1]} />
          <stop offset="100%" stopColor={getGradientColors(id)[2]} />
        </linearGradient>
        <linearGradient id="glass-plate" x1="12" y1="12" x2="52" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="white" stopOpacity="0.45" />
          <stop offset="50%" stopColor="white" stopOpacity="0.12" />
          <stop offset="100%" stopColor="white" stopOpacity="0.04" />
        </linearGradient>
        <linearGradient id="specular-highlight" x1="12" y1="10" x2="52" y2="28" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="white" stopOpacity="0.85" />
          <stop offset="100%" stopColor="white" stopOpacity="0.0" />
        </linearGradient>
        <filter id="glass-shadow" x="-4" y="-4" width="72" height="72" filterUnits="userSpaceOnUse">
          <feDropShadow dx="0" dy="6" stdDeviation="6" floodColor="#000000" floodOpacity="0.38" />
        </filter>
      </defs>

      {/* Back Glass Plate */}
      <rect
        x="6"
        y="10"
        width="48"
        height="48"
        rx="14"
        fill={`url(#grad-bg-${id})`}
        fillOpacity="0.35"
        filter="url(#glass-shadow)"
      />

      {/* Main Glass Card with Translucent Gradient */}
      <rect
        x="8"
        y="8"
        width="48"
        height="48"
        rx="12"
        fill={`url(#grad-bg-${id})`}
        stroke="rgba(255, 255, 255, 0.45)"
        strokeWidth="1.5"
        filter="url(#glass-shadow)"
      />

      {/* Inner Gloss Plate */}
      <rect
        x="10"
        y="10"
        width="44"
        height="44"
        rx="10"
        fill="url(#glass-plate)"
      />

      {/* Top Specular Sheen */}
      <path
        d="M12 14C12 11.7909 13.7909 10 16 10H48C50.2091 10 52 11.7909 52 14V28C38 24 26 24 12 28V14Z"
        fill="url(#specular-highlight)"
      />

      {/* Unique Glyph for App */}
      {renderAppGlyph(id)}
    </svg>
  );
};

function getGradientColors(id: string): [string, string, string] {
  switch (id) {
    case 'browser':
      return ['#38bdf8', '#0284c7', '#0369a1'];
    case 'chat':
    case 'entertainment':
      return ['#c084fc', '#9333ea', '#6b21a8'];
    case 'synth':
      return ['#ec4899', '#db2777', '#9d174d'];
    case 'notepad':
    case 'glassnote':
      return ['#fbbf24', '#f59e0b', '#b45309'];
    case 'terminal':
      return ['#34d399', '#059669', '#047857'];
    case 'explorer':
      return ['#60a5fa', '#3b82f6', '#1d4ed8'];
    case 'calculator':
      return ['#fb7185', '#e11d48', '#9f1239'];
    case 'settings':
      return ['#94a3b8', '#64748b', '#334155'];
    case 'game':
    case 'retrocade':
      return ['#f43f5e', '#8b5cf6', '#3b82f6'];
    case 'paint':
      return ['#a78bfa', '#f43f5e', '#38bdf8'];
    case 'studio':
    case 'glassexcel':
    case 'glassppt':
      return ['#38bdf8', '#818cf8', '#c084fc'];
    case 'taskmanager':
    case 'sysmon':
      return ['#2dd4bf', '#0284c7', '#1e1b4b'];
    case 'appstore':
      return ['#fb923c', '#ea580c', '#c2410c'];
    case 'ai':
      return ['#a855f7', '#ec4899', '#38bdf8'];
    case 'weather':
      return ['#38bdf8', '#818cf8', '#6366f1'];
    case 'calendar':
      return ['#f87171', '#dc2626', '#991b1b'];
    case 'clock':
      return ['#34d399', '#10b981', '#047857'];
    case 'glassblox':
      return ['#6366f1', '#06b6d4', '#10b981'];
    case 'recycle':
      return ['#64748b', '#475569', '#0f766e'];
    case 'garageband':
    case 'sonicstudio':
      return ['#fb923c', '#ea580c', '#c2410c'];
    default:
      return ['#06b6d4', '#3b82f6', '#8b5cf6'];
  }
}

function renderAppGlyph(id: string) {
  switch (id) {
    case 'browser':
      return (
        <g stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <circle cx="32" cy="32" r="14" />
          <path d="M18 32H46" />
          <path d="M32 18C26 24 26 40 32 46" />
          <path d="M32 18C38 24 38 40 32 46" />
        </g>
      );
    case 'chat':
    case 'entertainment':
      return (
        <g stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M18 22H46V40H26L18 46V22Z" />
          <circle cx="25" cy="31" r="1.5" fill="white" />
          <circle cx="32" cy="31" r="1.5" fill="white" />
          <circle cx="39" cy="31" r="1.5" fill="white" />
        </g>
      );
    case 'synth':
      return (
        <g fill="white">
          <circle cx="23" cy="41" r="5" />
          <circle cx="41" cy="37" r="5" />
          <path d="M28 41V23L46 19V37" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </g>
      );
    case 'notepad':
    case 'glassnote':
      return (
        <g stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <rect x="20" y="16" width="24" height="32" rx="3" />
          <path d="M26 24H38" />
          <path d="M26 30H38" />
          <path d="M26 36H34" />
        </g>
      );
    case 'terminal':
      return (
        <g stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <polyline points="22,22 30,30 22,38" />
          <line x1="34" y1="38" x2="42" y2="38" />
        </g>
      );
    case 'explorer':
      return (
        <path d="M18 22H28L32 26H46V42H18V22Z" fill="white" fillOpacity="0.9" stroke="white" strokeWidth="1.5" strokeLinejoin="round" />
      );
    case 'calculator':
      return (
        <g fill="white">
          <rect x="20" y="18" width="24" height="28" rx="4" fill="white" fillOpacity="0.25" stroke="white" strokeWidth="2" />
          <rect x="24" y="22" width="16" height="6" rx="1.5" />
          <circle cx="27" cy="34" r="1.5" />
          <circle cx="32" cy="34" r="1.5" />
          <circle cx="37" cy="34" r="1.5" />
          <circle cx="27" cy="40" r="1.5" />
          <circle cx="32" cy="40" r="1.5" />
          <circle cx="37" cy="40" r="1.5" />
        </g>
      );
    case 'settings':
      return (
        <g stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <circle cx="32" cy="32" r="5" />
          <path d="M32 20V23M32 41V44M20 32H23M41 32H44M23.5 23.5L25.6 25.6M38.4 38.4L40.5 40.5M23.5 40.5L25.6 38.4M38.4 25.6L40.5 23.5" />
        </g>
      );
    case 'game':
    case 'retrocade':
      return (
        <g stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <rect x="16" y="22" width="32" height="20" rx="8" />
          <path d="M24 32H28M26 30V34" />
          <circle cx="38" cy="30" r="1.5" fill="white" />
          <circle cx="42" cy="34" r="1.5" fill="white" />
        </g>
      );
    case 'paint':
      return (
        <g stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M22 42C22 42 20 32 28 26C36 20 42 26 42 26C42 26 44 34 38 40C32 46 22 42 22 42Z" />
          <circle cx="30" cy="33" r="2" fill="white" />
        </g>
      );
    case 'ai':
      return (
        <g fill="white">
          <path d="M32 18L35 27L44 30L35 33L32 42L29 33L20 30L29 27L32 18Z" />
          <circle cx="42" cy="20" r="2" />
          <circle cx="22" cy="42" r="2.5" />
        </g>
      );
    case 'weather':
      return (
        <g stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <circle cx="26" cy="26" r="6" fill="white" fillOpacity="0.4" />
          <path d="M22 40H40C43.3137 40 46 37.3137 46 34C46 31.0263 43.8344 28.5398 41 28.0772C40.3547 23.5186 36.4862 20 31.8 20C27.6713 20 24.1685 22.8631 23.2384 26.8202C20.8931 27.327 19 29.4144 19 32C19 36.4183 22.5817 40 27 40H22Z" fill="white" fillOpacity="0.25" />
        </g>
      );
    case 'calendar':
      return (
        <g stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <rect x="18" y="20" width="28" height="28" rx="5" />
          <path d="M18 28H46" />
          <path d="M26 16V22" />
          <path d="M38 16V22" />
          <circle cx="26" cy="35" r="1.5" fill="white" />
          <circle cx="32" cy="35" r="1.5" fill="white" />
          <circle cx="38" cy="35" r="1.5" fill="white" />
        </g>
      );
    case 'clock':
      return (
        <g stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <circle cx="32" cy="32" r="14" />
          <path d="M32 22V32H40" />
        </g>
      );
    case 'taskmanager':
    case 'sysmon':
      return (
        <g stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M18 42L26 30L34 36L46 20" />
        </g>
      );
    case 'appstore':
      return (
        <g stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M22 26H42L46 44H18L22 26Z" />
          <path d="M26 26V20C26 16.6863 28.6863 14 32 14C35.3137 14 38 16.6863 38 20V26" />
        </g>
      );
    case 'glassblox':
      return (
        <g transform="rotate(-12 32 32)" stroke="white" strokeWidth="2.5" strokeLinejoin="round" fill="white" fillOpacity="0.2">
          <rect x="19" y="19" width="26" height="26" rx="4" />
          <rect x="28" y="28" width="8" height="8" rx="1.5" fill="none" strokeWidth="2.2" />
        </g>
      );
    case 'recycle':
      return (
        <g stroke="white" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M21 24H43" />
          <path d="M27 24V20H37V24" />
          <path d="M24 24L26 44H38L40 24" />
          <path d="M30 30V39M34 30V39" />
        </g>
      );
    case 'garageband':
    case 'sonicstudio':
      return (
        <g stroke="white" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <path d="M20 36V28M26 40V24M32 43V21M38 39V25M44 35V29" />
        </g>
      );
    default:
      return (
        <rect x="22" y="22" width="20" height="20" rx="4" fill="white" fillOpacity="0.8" />
      );
  }
}
