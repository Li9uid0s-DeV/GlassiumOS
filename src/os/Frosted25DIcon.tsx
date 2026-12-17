import React, { useId } from 'react';
import { FluentIconType } from './FluentAppIcon';
import { GlasispectMaterialId } from './glasispectMaterialEngine';
import { UIStyle } from './types';

interface Frosted25DIconProps {
  name: string;
  fluentType: FluentIconType;
  size: number;
  uiStyle?: UIStyle | string;
  activeMaterial?: GlasispectMaterialId;
  className?: string;
  onClick?: () => void;
}

interface PaletteStops {
  /** Vibrant back-layer gradient (3 stops) */
  b1: string;
  b2: string;
  b3: string;
  /** Secondary cross-tone gradient for multi-hue inner glow & foreground accents */
  s1: string;
  s2: string;
  /** Tinted frosted glass front surface gradient (replaces cheap flat white/gray glass) */
  g1: string;
  g1Op: number;
  g2: string;
  g2Op: number;
  g3: string;
  g3Op: number;
  /** Delicate color-matched optical edge sheen (replaces cheap white outline!) */
  edge1: string;
  edge1Op: number;
  edge2: string;
  edge2Op: number;
  /** Tinted soft floor ambient shadow color */
  shadowHex: string;
}

interface IconRenderCtx {
  backGrad: string;
  subGrad: string;
  glassGrad: string;
  edgeGrad: string;
  uid: string;
}

interface Varied25DSpec {
  palette: PaletteStops;
  blurStd?: number;
  /** Sharp vibrant back geometry peeking cleanly OUTSIDE the frosted glass */
  backSharp: (ctx: IconRenderCtx) => React.ReactNode;
  /** Rich multi-tone color geometry softly Gaussian-blurred BEHIND the frosted glass */
  backGlow?: (ctx: IconRenderCtx) => React.ReactNode;
  /** Unique sculpted front frosted glass silhouette */
  frontGlass: React.ReactNode;
  /** Foreground gradient details, accents, or overlapping 2.5D elements */
  frontDetail: (ctx: IconRenderCtx) => React.ReactNode;
}

const FOLDER_FRONT_PATH =
  'M9.2 11.2 H19 C20.9 11.2 22.1 12.6 23.2 14.1 C24.1 15.2 25.2 15.8 26.7 15.8 H37.8 C40.7 15.8 43 18.1 43 21 V34.8 C43 38.2 40.2 41 36.8 41 H11.2 C7.8 41 5 38.2 5 34.8 V15.4 C5 13.1 6.9 11.2 9.2 11.2 Z';

const GAMEPAD_FRONT_PATH =
  'M14.2 16.5 H33.8 C38.6 16.5 42.4 20.4 42.8 25.3 L43.4 32.8 C43.7 36.4 40.8 39.4 37.3 39.4 C34.8 39.4 32.6 38 31.5 35.8 L30.1 33 C29.5 31.8 28.3 31 26.9 31 H21.1 C19.7 31 18.5 31.8 17.9 33 L16.5 35.8 C15.4 38 13.2 39.4 10.7 39.4 C7.2 39.4 4.3 36.4 4.6 32.8 L5.2 25.3 C5.6 20.4 9.4 16.5 14.2 16.5 Z';

const CLOUD_FRONT_PATH =
  'M13.8 39 H34.4 C39 39 42.6 35.4 42.6 30.8 C42.6 26.6 39.5 23.2 35.4 22.7 C33.9 17.2 28.9 13.3 23 13.3 C16.1 13.3 10.5 18.8 10.3 25.7 C7.1 26.7 4.8 29.6 4.8 33 C4.8 36.5 8.8 39 13.8 39 Z';

const PALETTE_FRONT_PATH =
  'M24.5 9 C14.5 9 6.5 16.6 6.5 26 C6.5 34.8 13.5 41.2 22.5 41.2 C25.8 41.2 28.4 39.4 28.4 36.7 C28.4 35.2 27.6 33.9 27.6 32.8 C27.6 31.1 29 29.9 30.8 29.9 H34.2 C39 29.9 42.6 26.3 42.6 21.6 C42.6 14.3 34.6 9 24.5 9 Z';

const STAR4_FRONT_PATH =
  'M22.5 8.2 C23.3 8.2 24 8.8 24.3 9.7 L27.6 19.6 L37.5 22.9 C39.1 23.4 39.1 25.6 37.5 26.1 L27.6 29.4 L24.3 39.3 C23.8 40.9 21.6 40.9 21.1 39.3 L17.8 29.4 L7.9 26.1 C6.3 25.6 6.3 23.4 7.9 22.9 L17.8 19.6 L21.1 9.7 C21.4 8.8 21.9 8.2 22.5 8.2 Z';

const HEX_FRONT_PATH =
  'M21.2 9.4 C22.9 8.4 25.1 8.4 26.8 9.4 L37.8 15.8 C39.5 16.8 40.6 18.6 40.6 20.6 V31.4 C40.6 33.4 39.5 35.2 37.8 36.2 L26.8 42.6 C25.1 43.6 22.9 43.6 21.2 42.6 L10.2 36.2 C8.5 35.2 7.4 33.4 7.4 31.4 V20.6 C7.4 18.6 8.5 16.8 10.2 15.8 Z';

const SHIELD_FRONT_PATH =
  'M24 8.8 L38.5 13.8 C39.6 14.2 40.4 15.2 40.4 16.4 V24.5 C40.4 33.2 33.9 39.2 25.2 42.2 C24.4 42.5 23.6 42.5 22.8 42.2 C14.1 39.2 7.6 33.2 7.6 24.5 V16.4 C7.6 15.2 8.4 14.2 9.5 13.8 Z';

function getVaried25DSpec(type: FluentIconType): Varied25DSpec {
  switch (type) {
    // 1. EXPLORER — Sapphire & Electric-Cyan Curved Folder with Iridescent Frost & Tinted Accent Bar
    case 'explorer':
      return {
        palette: {
          b1: '#22D3EE',
          b2: '#2563EB',
          b3: '#4F46E5',
          s1: '#7DD3FC',
          s2: '#818CF8',
          g1: '#BAE6FD',
          g1Op: 0.42,
          g2: '#3B82F6',
          g2Op: 0.16,
          g3: '#C7D2FE',
          g3Op: 0.36,
          edge1: '#BAE6FD',
          edge1Op: 0.56,
          edge2: '#6366F1',
          edge2Op: 0.22,
          shadowHex: '#1D4ED8',
        },
        blurStd: 3.4,
        backSharp: ({ backGrad }) => (
          <rect x="13" y="11.4" width="24.2" height="23.5" rx="4" fill={backGrad} />
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <rect x="10.5" y="15.8" width="26.5" height="19.5" rx="4.5" fill={backGrad} />
            <circle cx="33" cy="21" r="8" fill={subGrad} opacity="0.7" />
          </>
        ),
        frontGlass: <path d={FOLDER_FRONT_PATH} />,
        frontDetail: ({ subGrad }) => (
          <>
            <rect x="17.5" y="30.6" width="13" height="3.2" rx="1.6" fill={subGrad} />
            <rect x="10.5" y="15.5" width="7.5" height="2" rx="1" fill="#E0F2FE" opacity="0.55" />
          </>
        ),
      };

    // 2. BROWSER — Sculpted Ocean-Violet Glass Globe + Tilted Frosted Orbit Ring + Coral/Ice Compass Needle
    case 'browser':
      return {
        palette: {
          b1: '#06B6D4',
          b2: '#2563EB',
          b3: '#7C3AED',
          s1: '#FB7185',
          s2: '#F59E0B',
          g1: '#A5F3FC',
          g1Op: 0.38,
          g2: '#38BDF8',
          g2Op: 0.14,
          g3: '#C4B5FD',
          g3Op: 0.34,
          edge1: '#67E8F9',
          edge1Op: 0.52,
          edge2: '#818CF8',
          edge2Op: 0.20,
          shadowHex: '#0284C7',
        },
        blurStd: 3.6,
        backSharp: ({ backGrad }) => (
          <>
            <circle cx="29.5" cy="18" r="11.5" fill={backGrad} />
            <ellipse
              cx="24"
              cy="24.5"
              rx="19.5"
              ry="7.4"
              transform="rotate(-28 24 24.5)"
              stroke={backGrad}
              strokeWidth="3.2"
              fill="none"
            />
          </>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="23.5" cy="24.5" r="12.5" fill={backGrad} />
            <circle cx="17" cy="30" r="6.5" fill={subGrad} opacity="0.52" />
          </>
        ),
        frontGlass: <circle cx="22.5" cy="25.5" r="15.5" />,
        frontDetail: ({ subGrad }) => (
          <>
            <path d="M28.2 19.8 L24.8 27.6 L21.4 24.2 Z" fill={subGrad} />
            <path d="M16.8 31.2 L20.2 23.4 L23.6 26.8 Z" fill="#E0F2FE" opacity="0.92" />
            <circle cx="22.5" cy="25.5" r="1.8" fill="#FFFFFF" />
          </>
        ),
      };

    // 3. SETTINGS — Sculpted 8-Tooth Indigo-Magenta Precision Gear + Overlapping Frosted Circular Iris Dial
    case 'settings':
      return {
        palette: {
          b1: '#A78BFA',
          b2: '#6366F1',
          b3: '#EC4899',
          s1: '#38BDF8',
          s2: '#C084FC',
          g1: '#DDD6FE',
          g1Op: 0.42,
          g2: '#6366F1',
          g2Op: 0.16,
          g3: '#FBCFE8',
          g3Op: 0.34,
          edge1: '#C4B5FD',
          edge1Op: 0.54,
          edge2: '#EC4899',
          edge2Op: 0.22,
          shadowHex: '#4F46E5',
        },
        blurStd: 3.3,
        backSharp: ({ backGrad }) => (
          <g transform="translate(27.5 20.5)" fill={backGrad}>
            <circle cx="0" cy="0" r="11" />
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
              <rect
                key={deg}
                x="-2.8"
                y="-14.6"
                width="5.6"
                height="5.6"
                rx="1.8"
                transform={`rotate(${deg})`}
              />
            ))}
          </g>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="24" cy="25.5" r="11.5" fill={backGrad} />
            <circle cx="17" cy="29" r="6.5" fill={subGrad} opacity="0.65" />
          </>
        ),
        frontGlass: <circle cx="21.5" cy="26.5" r="14.5" />,
        frontDetail: ({ subGrad }) => (
          <>
            <circle cx="21.5" cy="26.5" r="6.8" stroke={subGrad} strokeWidth="2.8" fill="none" />
            <circle cx="21.5" cy="26.5" r="2.7" fill="#EEF2FF" />
          </>
        ),
      };

    // 4. NOTEPAD — Angled Sunset-Amber Back Page + Folded-Corner Frosted Sheet + Floating Gradient Stylus
    case 'notepad':
      return {
        palette: {
          b1: '#FDE047',
          b2: '#F97316',
          b3: '#E11D48',
          s1: '#FB923C',
          s2: '#F43F5E',
          g1: '#FEF3C7',
          g1Op: 0.46,
          g2: '#FB923C',
          g2Op: 0.16,
          g3: '#FECDD3',
          g3Op: 0.36,
          edge1: '#FDE68A',
          edge1Op: 0.56,
          edge2: '#F43F5E',
          edge2Op: 0.22,
          shadowHex: '#EA580C',
        },
        blurStd: 3.2,
        backSharp: ({ backGrad }) => (
          <rect
            x="16"
            y="6.8"
            width="23.5"
            height="29.5"
            rx="6"
            transform="rotate(9 27.5 21.5)"
            fill={backGrad}
          />
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <rect x="12" y="13.5" width="21.5" height="22" rx="5" fill={backGrad} />
            <circle cx="27" cy="31" r="7" fill={subGrad} opacity="0.65" />
          </>
        ),
        frontGlass: (
          <path d="M13 10.5 H27.2 L35.5 18.8 V35.2 C35.5 38.7 32.7 41.5 29.2 41.5 H13 C9.5 41.5 6.7 38.7 6.7 35.2 V16.8 C6.7 13.3 9.5 10.5 13 10.5 Z" />
        ),
        frontDetail: ({ subGrad }) => (
          <>
            {/* Folded corner flap */}
            <path d="M27.2 10.5 V16.2 C27.2 17.6 28.4 18.8 29.8 18.8 H35.5 Z" fill="#FDE68A" opacity="0.65" />
            <rect x="12.2" y="21.5" width="14.5" height="2.6" rx="1.3" fill={subGrad} />
            <rect x="12.2" y="27" width="16.5" height="2.4" rx="1.2" fill="#FFF7ED" opacity="0.82" />
            <rect x="12.2" y="32.2" width="10.5" height="2.4" rx="1.2" fill="#FFF7ED" opacity="0.65" />
            {/* Floating 2.5D angled stylus pen */}
            <path
              d="M36.5 23.5 L40.5 27.5 L31.2 36.8 L26.4 37.6 L27.2 32.8 Z"
              fill={subGrad}
            />
          </>
        ),
      };

    // 5. TERMINAL — Smoked Deep-Obsidian Emerald Glass Console (distinct dark-glass mood!) + Neon Mint >_
    case 'terminal':
      return {
        palette: {
          b1: '#34D399',
          b2: '#10B981',
          b3: '#06B6D4',
          s1: '#6EE7B7',
          s2: '#22D3EE',
          g1: '#0F172A',
          g1Op: 0.72,
          g2: '#064E3B',
          g2Op: 0.48,
          g3: '#1E293B',
          g3Op: 0.76,
          edge1: '#6EE7B7',
          edge1Op: 0.48,
          edge2: '#06B6D4',
          edge2Op: 0.22,
          shadowHex: '#059669',
        },
        blurStd: 3.8,
        backSharp: ({ backGrad }) => (
          <rect x="14" y="7.5" width="27.5" height="23.5" rx="7" fill={backGrad} />
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="17" cy="24" r="10" fill={backGrad} opacity="0.72" />
            <circle cx="32" cy="31" r="8.5" fill={subGrad} opacity="0.58" />
          </>
        ),
        frontGlass: <rect x="5.5" y="12.5" width="35" height="28" rx="8.5" />,
        frontDetail: ({ subGrad }) => (
          <>
            <circle cx="11.5" cy="17.5" r="1.4" fill="#FB7185" />
            <circle cx="15.8" cy="17.5" r="1.4" fill="#FBBF24" />
            <circle cx="20.1" cy="17.5" r="1.4" fill="#34D399" />
            <path
              d="M12.8 24.4 L18.2 28.4 L12.8 32.4"
              stroke={subGrad}
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <rect x="21" y="30.8" width="9.8" height="2.8" rx="1.4" fill={subGrad} />
          </>
        ),
      };

    // 6. CALCULATOR — Tall Split Dual-Tone Aqua/Cobalt Glass + Coral-Amber Accent Equals Pillar
    case 'calculator':
      return {
        palette: {
          b1: '#38BDF8',
          b2: '#0284C7',
          b3: '#4F46E5',
          s1: '#FB923C',
          s2: '#F43F5E',
          g1: '#BAE6FD',
          g1Op: 0.42,
          g2: '#0EA5E9',
          g2Op: 0.16,
          g3: '#C7D2FE',
          g3Op: 0.38,
          edge1: '#7DD3FC',
          edge1Op: 0.54,
          edge2: '#6366F1',
          edge2Op: 0.20,
          shadowHex: '#0284C7',
        },
        blurStd: 3.1,
        backSharp: ({ backGrad }) => (
          <rect x="13" y="6.2" width="23.5" height="19" rx="6" fill={backGrad} />
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <rect x="12" y="14" width="22" height="17" rx="5" fill={backGrad} />
            <circle cx="31" cy="34" r="6.5" fill={subGrad} opacity="0.55" />
          </>
        ),
        frontGlass: <rect x="9.5" y="10.5" width="29" height="31" rx="8" />,
        frontDetail: ({ subGrad }) => (
          <>
            {/* Dark tinted LCD header strip */}
            <rect x="13.2" y="14.2" width="21.6" height="6.2" rx="2.6" fill="#0F172A" opacity="0.42" />
            <rect x="24.5" y="16.2" width="7.8" height="2.2" rx="1.1" fill="#7DD3FC" />
            {/* Left keypad dots */}
            <circle cx="16.2" cy="25.8" r="2.1" fill="#E0F2FE" />
            <circle cx="22.8" cy="25.8" r="2.1" fill="#E0F2FE" />
            <circle cx="16.2" cy="32.4" r="2.1" fill="#E0F2FE" />
            <circle cx="22.8" cy="32.4" r="2.1" fill="#E0F2FE" />
            {/* Vibrant coral-orange vertical = accent pill */}
            <rect x="27.8" y="23.6" width="6.6" height="11.2" rx="3.3" fill={subGrad} />
          </>
        ),
      };

    // 7. SYNTH / MUSIC / GARAGEBAND / SONICSTUDIO — Sliding Iridescent Vinyl Record + Frosted Rose-Violet Sleeve + Musical Note
    case 'synth':
    case 'garageband':
    case 'sonicstudio':
      return {
        palette: {
          b1: '#F43F5E',
          b2: '#A855F7',
          b3: '#3B82F6',
          s1: '#FDE047',
          s2: '#F472B6',
          g1: '#FBCFE8',
          g1Op: 0.44,
          g2: '#C084FC',
          g2Op: 0.20,
          g3: '#DDD6FE',
          g3Op: 0.38,
          edge1: '#F9A8D4',
          edge1Op: 0.54,
          edge2: '#8B5CF6',
          edge2Op: 0.22,
          shadowHex: '#A855F7',
        },
        blurStd: 3.3,
        backSharp: ({ backGrad, subGrad }) => (
          <>
            <circle cx="31.5" cy="24.5" r="12.2" fill={backGrad} />
            <circle cx="31.5" cy="24.5" r="8.2" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="1" fill="none" />
            <circle cx="31.5" cy="24.5" r="4" fill={subGrad} />
          </>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="24" cy="24.5" r="11.5" fill={backGrad} />
            <circle cx="14" cy="30" r="7" fill={subGrad} opacity="0.52" />
          </>
        ),
        frontGlass: <rect x="5.5" y="10.5" width="26.5" height="29.5" rx="7.5" />,
        frontDetail: ({ subGrad }) => (
          <g fill={subGrad}>
            <path d="M16.5 29.2 V19.8 L25.5 17.5 V26.8" stroke={subGrad} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <circle cx="14.5" cy="29.5" r="2.7" />
            <circle cx="23.5" cy="27.2" r="2.7" />
          </g>
        ),
      };

    // 8. ENTERTAINMENT / CINEMA — Ruby-Coral Widescreen Prism + Smoked-Rose Glass + Luminous Play Jewel
    case 'entertainment':
      return {
        palette: {
          b1: '#FB7185',
          b2: '#E11D48',
          b3: '#9333EA',
          s1: '#FDE047',
          s2: '#FB7185',
          g1: '#FECDD3',
          g1Op: 0.40,
          g2: '#E11D48',
          g2Op: 0.18,
          g3: '#E9D5FF',
          g3Op: 0.34,
          edge1: '#FDA4AF',
          edge1Op: 0.54,
          edge2: '#9333EA',
          edge2Op: 0.22,
          shadowHex: '#E11D48',
        },
        blurStd: 3.5,
        backSharp: ({ backGrad }) => (
          <rect
            x="11"
            y="8.2"
            width="28"
            height="21.5"
            rx="7"
            transform="rotate(-7 25 19)"
            fill={backGrad}
          />
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <rect x="11" y="15.5" width="25" height="19" rx="5.5" fill={backGrad} />
            <circle cx="31" cy="20" r="7.5" fill={subGrad} opacity="0.58" />
          </>
        ),
        frontGlass: <rect x="5.5" y="13.5" width="36.5" height="26" rx="8.5" />,
        frontDetail: ({ subGrad }) => (
          <path
            d="M19.8 20.6 C19.8 19.3 21.2 18.6 22.3 19.2 L31.2 25.1 C32.2 25.8 32.2 27.2 31.2 27.9 L22.3 33.8 C21.2 34.4 19.8 33.7 19.8 32.4 Z"
            fill={subGrad}
          />
        ),
      };

    // 9. GAME — True Contoured Ergonomic Gamepad Silhouette + Multicolor Action Buttons
    case 'game':
      return {
        palette: {
          b1: '#A855F7',
          b2: '#6366F1',
          b3: '#06B6D4',
          s1: '#34D399',
          s2: '#F472B6',
          g1: '#E9D5FF',
          g1Op: 0.42,
          g2: '#7C3AED',
          g2Op: 0.18,
          g3: '#A5F3FC',
          g3Op: 0.36,
          edge1: '#D8B4FE',
          edge1Op: 0.54,
          edge2: '#06B6D4',
          edge2Op: 0.22,
          shadowHex: '#7C3AED',
        },
        blurStd: 3.4,
        backSharp: ({ backGrad }) => (
          <>
            <rect x="14.5" y="8.5" width="19" height="14" rx="6" fill={backGrad} />
            <circle cx="24" cy="14" r="6" fill={backGrad} />
          </>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="16" cy="26" r="9.5" fill={backGrad} />
            <circle cx="32" cy="26" r="9.5" fill={subGrad} opacity="0.65" />
          </>
        ),
        frontGlass: <path d={GAMEPAD_FRONT_PATH} />,
        frontDetail: () => (
          <>
            {/* Crisp left D-pad */}
            <rect x="11" y="24.2" width="7.8" height="2.6" rx="1.3" fill="#F5F3FF" />
            <rect x="13.6" y="21.6" width="2.6" height="7.8" rx="1.3" fill="#F5F3FF" />
            {/* Vibrant multi-color face buttons */}
            <circle cx="32" cy="22.2" r="1.9" fill="#34D399" />
            <circle cx="35.6" cy="25.6" r="1.9" fill="#FB7185" />
            <circle cx="28.4" cy="25.6" r="1.9" fill="#38BDF8" />
            <circle cx="32" cy="29" r="1.9" fill="#FBBF24" />
          </>
        ),
      };

    // 10. GLASSBLOX — Dual Interlocking Tilted Translucent Prisms with Genuine Open Cutout
    case 'glassblox':
      return {
        palette: {
          b1: '#38BDF8',
          b2: '#3B82F6',
          b3: '#8B5CF6',
          s1: '#2DD4BF',
          s2: '#818CF8',
          g1: '#BAE6FD',
          g1Op: 0.44,
          g2: '#2563EB',
          g2Op: 0.16,
          g3: '#DDD6FE',
          g3Op: 0.38,
          edge1: '#7DD3FC',
          edge1Op: 0.56,
          edge2: '#8B5CF6',
          edge2Op: 0.24,
          shadowHex: '#2563EB',
        },
        blurStd: 3.2,
        backSharp: ({ backGrad }) => (
          <rect
            x="17"
            y="7.8"
            width="23.5"
            height="23.5"
            rx="6.2"
            transform="rotate(15 28.7 19.5)"
            fill={backGrad}
          />
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <rect
              x="12.5"
              y="14"
              width="21"
              height="21"
              rx="5"
              transform="rotate(-11 23 24.5)"
              fill={backGrad}
            />
            <circle cx="28" cy="20" r="7.5" fill={subGrad} opacity="0.65" />
          </>
        ),
        frontGlass: (
          <rect
            x="9.2"
            y="12.2"
            width="26.5"
            height="26.5"
            rx="6.8"
            transform="rotate(-11 22.5 25.5)"
          />
        ),
        frontDetail: ({ subGrad }) => (
          <rect
            x="17.8"
            y="20.8"
            width="9.4"
            height="9.4"
            rx="2.6"
            transform="rotate(-11 22.5 25.5)"
            fill={subGrad}
          />
        ),
      };

    // 11. WEATHER — Radiant Amber-Coral Sun + Multi-Lobe Icy-Blue Frosted Cloud + Translucent Gradient Droplets
    case 'weather':
    case 'cloud':
      return {
        palette: {
          b1: '#FDE047',
          b2: '#F59E0B',
          b3: '#FB7185',
          s1: '#38BDF8',
          s2: '#0284C7',
          g1: '#E0F2FE',
          g1Op: 0.52,
          g2: '#7DD3FC',
          g2Op: 0.20,
          g3: '#BAE6FD',
          g3Op: 0.44,
          edge1: '#BAE6FD',
          edge1Op: 0.58,
          edge2: '#38BDF8',
          edge2Op: 0.22,
          shadowHex: '#0EA5E9',
        },
        blurStd: 3.6,
        backSharp: ({ backGrad }) => <circle cx="32.2" cy="16.2" r="10.4" fill={backGrad} />,
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="30" cy="21" r="11" fill={backGrad} />
            <circle cx="15" cy="31" r="8.5" fill={subGrad} opacity="0.48" />
          </>
        ),
        frontGlass: <path d={CLOUD_FRONT_PATH} />,
        frontDetail: ({ subGrad }) => (
          <g fill={subGrad}>
            <path d="M18.2 33.8 C18.2 33.8 15.8 37.2 15.8 39 C15.8 40.3 16.9 41.4 18.2 41.4 C19.5 41.4 20.6 40.3 20.6 39 C20.6 37.2 18.2 33.8 18.2 33.8 Z" />
            <path d="M27.4 35.2 C27.4 35.2 25.4 38 25.4 39.5 C25.4 40.6 26.3 41.5 27.4 41.5 C28.5 41.5 29.4 40.6 29.4 39.5 C29.4 38 27.4 35.2 27.4 35.2 Z" opacity="0.85" />
          </g>
        ),
      };

    // 12. CALENDAR — Coral-Crimson Ribbon Header + Twin Binder Rings + Warm-Rose Frosted Page + Gradient Highlight Tile
    case 'calendar':
      return {
        palette: {
          b1: '#FB7185',
          b2: '#F43F5E',
          b3: '#F97316',
          s1: '#FBBF24',
          s2: '#F43F5E',
          g1: '#FFE4E6',
          g1Op: 0.46,
          g2: '#FB7185',
          g2Op: 0.16,
          g3: '#FEF3C7',
          g3Op: 0.36,
          edge1: '#FDA4AF',
          edge1Op: 0.56,
          edge2: '#F97316',
          edge2Op: 0.22,
          shadowHex: '#E11D48',
        },
        blurStd: 3.1,
        backSharp: ({ backGrad }) => (
          <>
            <rect x="9.5" y="8" width="29" height="14" rx="6" fill={backGrad} />
            <rect x="15.5" y="4.8" width="3.6" height="7" rx="1.8" fill={backGrad} />
            <rect x="28.9" y="4.8" width="3.6" height="7" rx="1.8" fill={backGrad} />
          </>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <rect x="11.5" y="14.5" width="25" height="15" rx="4.5" fill={backGrad} />
            <circle cx="30" cy="33" r="7" fill={subGrad} opacity="0.58" />
          </>
        ),
        frontGlass: <rect x="7" y="13.2" width="34" height="27.8" rx="8" />,
        frontDetail: ({ subGrad }) => (
          <>
            <circle cx="15.2" cy="23.2" r="2" fill="#FFF1F2" opacity="0.9" />
            <circle cx="21.2" cy="23.2" r="2" fill="#FFF1F2" opacity="0.9" />
            <circle cx="27.2" cy="23.2" r="2" fill="#FFF1F2" opacity="0.9" />
            <circle cx="33.2" cy="23.2" r="2" fill="#FFF1F2" opacity="0.9" />
            <circle cx="15.2" cy="30.5" r="2" fill="#FFF1F2" opacity="0.82" />
            <circle cx="21.2" cy="30.5" r="2" fill="#FFF1F2" opacity="0.82" />
            {/* Highlighted active date block */}
            <rect x="25.2" y="27.8" width="10.2" height="5.6" rx="2.8" fill={subGrad} />
          </>
        ),
      };

    // 13. CLOCK — Precision Circular Chronometer + Translucent Sweep Wedge + Vibrant Coral Second Hand
    case 'clock':
      return {
        palette: {
          b1: '#38BDF8',
          b2: '#4F46E5',
          b3: '#9333EA',
          s1: '#FB7185',
          s2: '#F59E0B',
          g1: '#DBEAFE',
          g1Op: 0.46,
          g2: '#6366F1',
          g2Op: 0.16,
          g3: '#E0E7FF',
          g3Op: 0.40,
          edge1: '#93C5FD',
          edge1Op: 0.56,
          edge2: '#818CF8',
          edge2Op: 0.22,
          shadowHex: '#4F46E5',
        },
        blurStd: 3.3,
        backSharp: ({ backGrad }) => (
          <>
            <circle cx="29.5" cy="18" r="12" fill={backGrad} />
            <rect x="20.5" y="5" width="7" height="3.2" rx="1.6" fill={backGrad} />
          </>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="23.5" cy="25" r="12.5" fill={backGrad} />
            <circle cx="29" cy="29" r="6" fill={subGrad} opacity="0.48" />
          </>
        ),
        frontGlass: <circle cx="22.5" cy="25.5" r="15.8" />,
        frontDetail: ({ subGrad }) => (
          <>
            {/* Subtle gradient radar sweep sector */}
            <path d="M22.5 25.5 L22.5 14.5 A11 11 0 0 1 32 31 Z" fill="#38BDF8" opacity="0.24" />
            <path d="M22.5 17.2 V25.5 L28.2 28.6" stroke="#F8FAFC" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            <path d="M22.5 25.5 L16.2 29.2" stroke={subGrad} strokeWidth="1.9" strokeLinecap="round" />
            <circle cx="22.5" cy="25.5" r="2.2" fill={subGrad} />
          </>
        ),
      };

    // 14. AI / SPARKLES — Sculpted Holographic 4-Point Prismatic Star + Floating Orbiting Spark (ZERO Box!)
    case 'ai':
    case 'sparkles':
      return {
        palette: {
          b1: '#06B6D4',
          b2: '#8B5CF6',
          b3: '#EC4899',
          s1: '#FDE047',
          s2: '#38BDF8',
          g1: '#A5F3FC',
          g1Op: 0.44,
          g2: '#A855F7',
          g2Op: 0.22,
          g3: '#FBCFE8',
          g3Op: 0.42,
          edge1: '#67E8F9',
          edge1Op: 0.56,
          edge2: '#F472B6',
          edge2Op: 0.26,
          shadowHex: '#8B5CF6',
        },
        blurStd: 3.4,
        backSharp: ({ backGrad, subGrad }) => (
          <>
            <g transform="translate(5.5 -3.5) scale(0.84)">
              <path d={STAR4_FRONT_PATH} fill={backGrad} />
            </g>
            {/* Orbiting mini diamond star top-right */}
            <path
              d="M36.5 7.5 L38 11.2 L41.7 12.7 L38 14.2 L36.5 17.9 L35 14.2 L31.3 12.7 L35 11.2 Z"
              fill={subGrad}
            />
          </>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="22.5" cy="24.5" r="11.5" fill={backGrad} />
            <circle cx="27" cy="20" r="6" fill={subGrad} opacity="0.72" />
          </>
        ),
        frontGlass: <path d={STAR4_FRONT_PATH} />,
        frontDetail: ({ subGrad }) => (
          <circle cx="22.5" cy="24.5" r="3.4" fill={subGrad} opacity="0.95" />
        ),
      };

    // 15. APP STORE — Tapered Boutique Shopping Tote + Arched Gradient Handle + Glowing Ribbon "A"
    case 'appstore':
      return {
        palette: {
          b1: '#22D3EE',
          b2: '#2563EB',
          b3: '#6366F1',
          s1: '#67E8F9',
          s2: '#C084FC',
          g1: '#BAE6FD',
          g1Op: 0.44,
          g2: '#3B82F6',
          g2Op: 0.16,
          g3: '#DDD6FE',
          g3Op: 0.36,
          edge1: '#7DD3FC',
          edge1Op: 0.56,
          edge2: '#818CF8',
          edge2Op: 0.22,
          shadowHex: '#2563EB',
        },
        blurStd: 3.2,
        backSharp: ({ backGrad }) => (
          <>
            <path
              d="M17.2 17 V12.5 C17.2 8.7 20.2 5.8 24 5.8 C27.8 5.8 30.8 8.7 30.8 12.5 V17"
              stroke={backGrad}
              strokeWidth="4.2"
              strokeLinecap="round"
              fill="none"
            />
            <rect x="13" y="13.5" width="22" height="22" rx="6" fill={backGrad} />
          </>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <rect x="12.5" y="18" width="23" height="19" rx="5" fill={backGrad} />
            <circle cx="24" cy="24" r="8" fill={subGrad} opacity="0.58" />
          </>
        ),
        frontGlass: (
          <path d="M11 14.5 H37 C39.3 14.5 41.1 16.5 40.9 18.8 L39.2 35.6 C38.9 38.7 36.3 41 33.2 41 H14.8 C11.7 41 9.1 38.7 8.8 35.6 L7.1 18.8 C6.9 16.5 8.7 14.5 11 14.5 Z" />
        ),
        frontDetail: ({ subGrad }) => (
          <path
            d="M18.2 33 L24 21.2 L29.8 33 M20.5 29.2 H27.5"
            stroke={subGrad}
            strokeWidth="2.8"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        ),
      };

    // 16. PALETTE / SPECT STUDIO — True Organic Kidney-Shaped Artist Palette + Rainbow Dabs + Angled Brush
    case 'palette':
      return {
        palette: {
          b1: '#F472B6',
          b2: '#A855F7',
          b3: '#38BDF8',
          s1: '#FBBF24',
          s2: '#F43F5E',
          g1: '#FCE7F3',
          g1Op: 0.46,
          g2: '#C084FC',
          g2Op: 0.18,
          g3: '#BAE6FD',
          g3Op: 0.40,
          edge1: '#F9A8D4',
          edge1Op: 0.56,
          edge2: '#38BDF8',
          edge2Op: 0.22,
          shadowHex: '#9333EA',
        },
        blurStd: 3.5,
        backSharp: ({ backGrad, subGrad }) => (
          <>
            {/* Diagonal paintbrush peeking behind upper-right */}
            <path
              d="M39.5 6.8 L42.5 9.8 L30 22.3 L27 19.3 Z"
              fill={subGrad}
            />
            <circle cx="29" cy="18" r="10.5" fill={backGrad} />
          </>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="20" cy="24" r="11" fill={backGrad} />
            <circle cx="31" cy="21" r="8" fill={subGrad} opacity="0.58" />
          </>
        ),
        frontGlass: <path d={PALETTE_FRONT_PATH} />,
        frontDetail: () => (
          <>
            {/* Vibrant multicolored paint dabs */}
            <circle cx="15.5" cy="20.5" r="2.8" fill="#FB7185" />
            <circle cx="22.8" cy="16.2" r="2.8" fill="#FBBF24" />
            <circle cx="30.5" cy="18.2" r="2.8" fill="#34D399" />
            <circle cx="14.8" cy="28.8" r="2.8" fill="#38BDF8" />
            <circle cx="21.5" cy="34" r="2.4" fill="#A78BFA" />
          </>
        ),
      };

    // 17. PENTOOL / GLASSIUM STUDIO — Sculpted Faceted Pen Nib Silhouette + Glowing Vector Anchor
    case 'pentool':
      return {
        palette: {
          b1: '#C084FC',
          b2: '#6366F1',
          b3: '#06B6D4',
          s1: '#38BDF8',
          s2: '#F472B6',
          g1: '#E0E7FF',
          g1Op: 0.44,
          g2: '#6366F1',
          g2Op: 0.18,
          g3: '#A5F3FC',
          g3Op: 0.38,
          edge1: '#C4B5FD',
          edge1Op: 0.56,
          edge2: '#06B6D4',
          edge2Op: 0.24,
          shadowHex: '#6366F1',
        },
        blurStd: 3.3,
        backSharp: ({ backGrad }) => (
          <path
            d="M27.5 6.5 L40 21.5 L31.5 34.5 H19.5 L15 21.5 Z"
            fill={backGrad}
          />
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="22.5" cy="24" r="11" fill={backGrad} />
            <circle cx="26" cy="31" r="7" fill={subGrad} opacity="0.62" />
          </>
        ),
        frontGlass: (
          <path d="M22.5 8.5 L35.8 24.5 L29.2 38.5 C28.6 39.8 27.3 40.6 25.9 40.6 H19.1 C17.7 40.6 16.4 39.8 15.8 38.5 L9.2 24.5 Z" />
        ),
        frontDetail: ({ subGrad }) => (
          <>
            <path d="M22.5 8.5 V23.5" stroke="#E0F2FE" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="22.5" cy="25.2" r="3.4" fill={subGrad} />
            <rect x="16.5" y="34.2" width="12" height="2.6" rx="1.3" fill="#E0F2FE" opacity="0.88" />
          </>
        ),
      };

    // 18. SYSMON / TASKMANAGER — Circular Dark-Glass Telemetry Speedometer Gauge + Neon Pulse Ribbon
    case 'sysmon':
    case 'taskmanager':
      return {
        palette: {
          b1: '#2DD4BF',
          b2: '#10B981',
          b3: '#F59E0B',
          s1: '#34D399',
          s2: '#38BDF8',
          g1: '#0F172A',
          g1Op: 0.68,
          g2: '#065F46',
          g2Op: 0.42,
          g3: '#1E293B',
          g3Op: 0.72,
          edge1: '#5EEAD4',
          edge1Op: 0.50,
          edge2: '#38BDF8',
          edge2Op: 0.22,
          shadowHex: '#0D9488',
        },
        blurStd: 3.6,
        backSharp: ({ backGrad }) => (
          <path
            d="M11.5 32.5 A15.5 15.5 0 1 1 36.5 32.5"
            stroke={backGrad}
            strokeWidth="5.2"
            strokeLinecap="round"
            fill="none"
          />
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="19" cy="23" r="9.5" fill={backGrad} opacity="0.72" />
            <circle cx="30" cy="28" r="8" fill={subGrad} opacity="0.62" />
          </>
        ),
        frontGlass: <circle cx="24" cy="26" r="14.5" />,
        frontDetail: ({ subGrad }) => (
          <>
            <path
              d="M14 27.5 H18.5 L21.2 20.5 L25 32 L28.2 25.5 H34"
              stroke={subGrad}
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              fill="none"
            />
            <circle cx="34" cy="25.5" r="2" fill="#6EE7B7" />
          </>
        ),
      };

    // 19. RECYCLE BIN — Playful Tilted Floating Teal-Emerald Lid + Tapered Mint-Frosted Translucent Bin
    case 'recycle':
      return {
        palette: {
          b1: '#5EEAD4',
          b2: '#14B8A6',
          b3: '#0284C7',
          s1: '#99F6E4',
          s2: '#38BDF8',
          g1: '#CCFBF1',
          g1Op: 0.46,
          g2: '#14B8A6',
          g2Op: 0.16,
          g3: '#BAE6FD',
          g3Op: 0.38,
          edge1: '#99F6E4',
          edge1Op: 0.56,
          edge2: '#0EA5E9',
          edge2Op: 0.22,
          shadowHex: '#0D9488',
        },
        blurStd: 3.1,
        backSharp: ({ backGrad }) => (
          <g transform="rotate(-11 24 12)">
            <rect x="18" y="5.8" width="12" height="3.6" rx="1.8" fill={backGrad} />
            <rect x="9.5" y="9" width="29" height="5" rx="2.5" fill={backGrad} />
          </g>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <rect x="13" y="17.5" width="22" height="19" rx="5" fill={backGrad} />
            <circle cx="24" cy="31" r="8" fill={subGrad} opacity="0.58" />
          </>
        ),
        frontGlass: (
          <path d="M10.2 15 H37.8 C39.4 15 40.6 16.4 40.4 18 L38 35.8 C37.6 38.8 35.1 41 32.1 41 H15.9 C12.9 41 10.4 38.8 10 35.8 L7.6 18 C7.4 16.4 8.6 15 10.2 15 Z" />
        ),
        frontDetail: ({ subGrad }) => (
          <g fill={subGrad}>
            <rect x="17.4" y="21.5" width="2.8" height="12.5" rx="1.4" />
            <rect x="22.6" y="21.5" width="2.8" height="12.5" rx="1.4" />
            <rect x="27.8" y="21.5" width="2.8" height="12.5" rx="1.4" />
          </g>
        ),
      };

    // 20. GLASSEXCEL — Layered Emerald Ledger + Floating 3-Bar Rising Gradient Chart
    case 'glassexcel':
      return {
        palette: {
          b1: '#86EFAC',
          b2: '#16A34A',
          b3: '#0D9488',
          s1: '#A3E635',
          s2: '#10B981',
          g1: '#DCFCE7',
          g1Op: 0.46,
          g2: '#22C55E',
          g2Op: 0.16,
          g3: '#CCFBF1',
          g3Op: 0.38,
          edge1: '#86EFAC',
          edge1Op: 0.56,
          edge2: '#0D9488',
          edge2Op: 0.22,
          shadowHex: '#15803D',
        },
        blurStd: 3.1,
        backSharp: ({ backGrad }) => (
          <rect x="16.5" y="7" width="24.5" height="27.5" rx="6.5" fill={backGrad} />
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <rect x="12" y="15" width="22.5" height="20" rx="5" fill={backGrad} />
            <circle cx="28" cy="21" r="7" fill={subGrad} opacity="0.62" />
          </>
        ),
        frontGlass: <rect x="6.5" y="11.5" width="32" height="29.5" rx="8" />,
        frontDetail: ({ subGrad }) => (
          <>
            <rect x="13.2" y="27.5" width="4.4" height="7.5" rx="2" fill="#BBF7D0" />
            <rect x="20.2" y="22.5" width="4.4" height="12.5" rx="2" fill={subGrad} />
            <rect x="27.2" y="17.5" width="4.4" height="17.5" rx="2" fill={subGrad} />
          </>
        ),
      };

    // 21. GLASSPPT — Warm Coral-Gold Presentation Slide + Pop-Out 2.5D Pie Wedge
    case 'glassppt':
      return {
        palette: {
          b1: '#FDE047',
          b2: '#F97316',
          b3: '#E11D48',
          s1: '#FB923C',
          s2: '#F43F5E',
          g1: '#FFEDD5',
          g1Op: 0.46,
          g2: '#F97316',
          g2Op: 0.16,
          g3: '#FFE4E6',
          g3Op: 0.36,
          edge1: '#FDBA74',
          edge1Op: 0.56,
          edge2: '#E11D48',
          edge2Op: 0.22,
          shadowHex: '#EA580C',
        },
        blurStd: 3.2,
        backSharp: ({ backGrad }) => (
          <rect x="14.5" y="7.5" width="26.5" height="24.5" rx="7" fill={backGrad} />
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <rect x="11.5" y="15.5" width="24" height="19.5" rx="5" fill={backGrad} />
            <circle cx="28" cy="22" r="7" fill={subGrad} opacity="0.6" />
          </>
        ),
        frontGlass: <rect x="5.5" y="12" width="34.5" height="28.5" rx="8.5" />,
        frontDetail: ({ subGrad }) => (
          <>
            <path d="M21.8 19.8 A7.2 7.2 0 1 0 29 27 H21.8 Z" fill="#FFF7ED" opacity="0.92" />
            {/* Floating popped-out gradient wedge */}
            <path d="M24.6 17.2 V24 H31.4 A6.8 6.8 0 0 0 24.6 17.2 Z" fill={subGrad} />
          </>
        ),
      };

    // 22. GLASSNOTE — Amethyst Spiral Notebook with Multicolor Protruding Index Tabs
    case 'glassnote':
      return {
        palette: {
          b1: '#E879F9',
          b2: '#9333EA',
          b3: '#4F46E5',
          s1: '#38BDF8',
          s2: '#F472B6',
          g1: '#F3E8FF',
          g1Op: 0.46,
          g2: '#A855F7',
          g2Op: 0.18,
          g3: '#E0E7FF',
          g3Op: 0.38,
          edge1: '#D8B4FE',
          edge1Op: 0.56,
          edge2: '#6366F1',
          edge2Op: 0.22,
          shadowHex: '#7E22CE',
        },
        blurStd: 3.1,
        backSharp: ({ backGrad }) => (
          <>
            <rect x="14" y="7" width="23" height="29" rx="6" fill={backGrad} />
            {/* Protruding colorful index tabs on right edge */}
            <rect x="35" y="12.5" width="6.2" height="5.2" rx="2.2" fill="#38BDF8" />
            <rect x="35" y="19.5" width="6.2" height="5.2" rx="2.2" fill="#FBBF24" />
            <rect x="35" y="26.5" width="6.2" height="5.2" rx="2.2" fill="#FB7185" />
          </>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <rect x="12" y="14" width="21" height="21" rx="5" fill={backGrad} />
            <circle cx="26" cy="29" r="7" fill={subGrad} opacity="0.55" />
          </>
        ),
        frontGlass: <rect x="7" y="10.5" width="29" height="31" rx="7.5" />,
        frontDetail: ({ subGrad }) => (
          <>
            <rect x="13" y="18.8" width="16.5" height="2.8" rx="1.4" fill={subGrad} />
            <rect x="13" y="24.8" width="14" height="2.6" rx="1.3" fill="#FAF5FF" opacity="0.88" />
            <rect x="13" y="30.6" width="10" height="2.6" rx="1.3" fill="#FAF5FF" opacity="0.72" />
          </>
        ),
      };

    // 23. TSX RUNNER — Distinct Hexagonal Prism Code Core (breaks rectangle monotony!)
    case 'tsxrunner':
      return {
        palette: {
          b1: '#22D3EE',
          b2: '#2563EB',
          b3: '#7C3AED',
          s1: '#67E8F9',
          s2: '#A78BFA',
          g1: '#CFFAFE',
          g1Op: 0.42,
          g2: '#0284C7',
          g2Op: 0.18,
          g3: '#DDD6FE',
          g3Op: 0.36,
          edge1: '#67E8F9',
          edge1Op: 0.56,
          edge2: '#7C3AED',
          edge2Op: 0.24,
          shadowHex: '#0284C7',
        },
        blurStd: 3.3,
        backSharp: ({ backGrad }) => (
          <g transform="translate(5 -4.2) scale(0.92)">
            <path d={HEX_FRONT_PATH} fill={backGrad} />
          </g>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="24" cy="26" r="11.5" fill={backGrad} />
            <circle cx="29" cy="20" r="6.5" fill={subGrad} opacity="0.65" />
          </>
        ),
        frontGlass: <path d={HEX_FRONT_PATH} />,
        frontDetail: ({ subGrad }) => (
          <path
            d="M18.2 21.8 L13.8 26 L18.2 30.2 M29.8 21.8 L34.2 26 L29.8 30.2 M25.4 20.4 L22.6 31.6"
            stroke={subGrad}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        ),
      };

    // 24. ZAP / FLAME — Pure Sculpted Overlapping Dual Lightning Bolt (ZERO Box!)
    case 'zap':
    case 'flame':
      return {
        palette: {
          b1: '#FDE047',
          b2: '#F59E0B',
          b3: '#F43F5E',
          s1: '#FEF08A',
          s2: '#FB923C',
          g1: '#FEF9C3',
          g1Op: 0.48,
          g2: '#F59E0B',
          g2Op: 0.22,
          g3: '#FECDD3',
          g3Op: 0.40,
          edge1: '#FDE047',
          edge1Op: 0.58,
          edge2: '#FB7185',
          edge2Op: 0.24,
          shadowHex: '#EA580C',
        },
        blurStd: 3.0,
        backSharp: ({ backGrad }) => (
          <path
            d="M30.5 6.5 L15.5 24.5 H25 L22 41 L37.5 22.5 H28 Z"
            fill={backGrad}
          />
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="23" cy="24" r="11" fill={backGrad} />
            <circle cx="25" cy="18" r="6" fill={subGrad} opacity="0.7" />
          </>
        ),
        frontGlass: <path d="M25.5 8.5 L10.5 26.5 H20 L17 42.5 L32.5 24.5 H23 Z" />,
        frontDetail: ({ subGrad }) => (
          <circle cx="21.5" cy="25.5" r="2.5" fill={subGrad} />
        ),
      };

    // 25. GRID3X3 / 2048 — Staggered 4-Tile Gradient Mosaic (Two Vibrant Back Tiles + Two Frosted Front Tiles)
    case 'grid3x3':
      return {
        palette: {
          b1: '#FBBF24',
          b2: '#F97316',
          b3: '#EC4899',
          s1: '#38BDF8',
          s2: '#A855F7',
          g1: '#FEF3C7',
          g1Op: 0.48,
          g2: '#FB923C',
          g2Op: 0.20,
          g3: '#FBCFE8',
          g3Op: 0.42,
          edge1: '#FDE68A',
          edge1Op: 0.56,
          edge2: '#EC4899',
          edge2Op: 0.24,
          shadowHex: '#EA580C',
        },
        blurStd: 2.8,
        backSharp: ({ backGrad, subGrad }) => (
          <>
            <rect x="24.5" y="7.5" width="16.5" height="16.5" rx="5.2" fill={backGrad} />
            <rect x="7" y="24.5" width="16.5" height="16.5" rx="5.2" fill={subGrad} />
          </>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="23" cy="21" r="10" fill={backGrad} />
            <circle cx="25" cy="28" r="9.5" fill={subGrad} opacity="0.65" />
          </>
        ),
        frontGlass: (
          <>
            <rect x="8.5" y="9" width="16.5" height="16.5" rx="5.2" />
            <rect x="23" y="23.5" width="16.5" height="16.5" rx="5.2" />
          </>
        ),
        frontDetail: ({ subGrad }) => (
          <>
            <circle cx="16.75" cy="17.25" r="3" fill="#FFFBEB" opacity="0.92" />
            <circle cx="31.25" cy="31.75" r="3" fill={subGrad} />
          </>
        ),
      };

    // 26. SEARCH — True Magnifying Glass with Angled Gradient Handle (NOT a generic circle box!)
    case 'search':
      return {
        palette: {
          b1: '#38BDF8',
          b2: '#2563EB',
          b3: '#8B5CF6',
          s1: '#67E8F9',
          s2: '#818CF8',
          g1: '#E0F2FE',
          g1Op: 0.44,
          g2: '#38BDF8',
          g2Op: 0.16,
          g3: '#DDD6FE',
          g3Op: 0.36,
          edge1: '#7DD3FC',
          edge1Op: 0.56,
          edge2: '#818CF8',
          edge2Op: 0.22,
          shadowHex: '#0284C7',
        },
        blurStd: 3.1,
        backSharp: ({ backGrad }) => (
          <>
            <path d="M29.5 29.5 L40.5 40.5" stroke={backGrad} strokeWidth="6.2" strokeLinecap="round" />
            <circle cx="25.5" cy="18.5" r="10.5" fill={backGrad} />
          </>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="21" cy="21" r="10.5" fill={backGrad} />
            <circle cx="17" cy="25" r="6" fill={subGrad} opacity="0.6" />
          </>
        ),
        frontGlass: <circle cx="21" cy="21" r="13.2" />,
        frontDetail: () => (
          <path d="M14.5 16.5 A7.8 7.8 0 0 1 23 13.4" stroke="#E0F2FE" strokeWidth="2.4" strokeLinecap="round" fill="none" />
        ),
      };

    // 27. SHIELD / LOCK / UNLOCK — Sculpted Geometric Crest Shield (NOT a rectangle!)
    case 'shield':
    case 'lock':
    case 'unlock':
      return {
        palette: {
          b1: '#34D399',
          b2: '#0EA5E9',
          b3: '#4F46E5',
          s1: '#6EE7B7',
          s2: '#38BDF8',
          g1: '#CCFBF1',
          g1Op: 0.44,
          g2: '#0EA5E9',
          g2Op: 0.18,
          g3: '#DBEAFE',
          g3Op: 0.38,
          edge1: '#6EE7B7',
          edge1Op: 0.56,
          edge2: '#6366F1',
          edge2Op: 0.24,
          shadowHex: '#0284C7',
        },
        blurStd: 3.3,
        backSharp: ({ backGrad }) => (
          <g transform="translate(3.2 -3.2) scale(0.95)">
            <path d={SHIELD_FRONT_PATH} fill={backGrad} />
          </g>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="24" cy="25" r="11.5" fill={backGrad} />
            <circle cx="28" cy="19" r="6.5" fill={subGrad} opacity="0.62" />
          </>
        ),
        frontGlass: <path d={SHIELD_FRONT_PATH} />,
        frontDetail: ({ subGrad }) => (
          <path
            d="M17.8 25.5 L22.2 29.8 L30.5 21.2"
            stroke={subGrad}
            strokeWidth="2.9"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        ),
      };

    // 28. MOON — Sculpted Glowing Crescent Moon + Orbiting Golden Star (NO Box!)
    case 'moon':
      return {
        palette: {
          b1: '#818CF8',
          b2: '#6366F1',
          b3: '#312E81',
          s1: '#FDE047',
          s2: '#F59E0B',
          g1: '#E0E7FF',
          g1Op: 0.46,
          g2: '#6366F1',
          g2Op: 0.22,
          g3: '#C7D2FE',
          g3Op: 0.40,
          edge1: '#A5B4FC',
          edge1Op: 0.56,
          edge2: '#4F46E5',
          edge2Op: 0.24,
          shadowHex: '#4338CA',
        },
        blurStd: 3.2,
        backSharp: ({ backGrad, subGrad }) => (
          <>
            <circle cx="27" cy="22" r="12" fill={backGrad} />
            <path d="M35 8.5 L36.4 12 L39.9 13.4 L36.4 14.8 L35 18.3 L33.6 14.8 L30.1 13.4 L33.6 12 Z" fill={subGrad} />
          </>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="22" cy="25" r="11" fill={backGrad} />
            <circle cx="30" cy="18" r="6" fill={subGrad} opacity="0.52" />
          </>
        ),
        frontGlass: (
          <path d="M27.8 11.2 C18.8 10.6 10.8 17.5 10.5 26.6 C10.2 35.4 17.4 42.4 26.2 42.2 C32.6 42 38 38 40.3 32.3 C37.8 33.4 35 33.8 32 33.2 C25.2 31.8 20.6 25.4 21.8 18.6 C22.4 15.4 24.6 12.8 27.8 11.2 Z" />
        ),
        frontDetail: () => <circle cx="17.5" cy="28.5" r="2.2" fill="#E0E7FF" opacity="0.82" />,
      };

    // 29. SUN — Radiant Multi-Ray Golden Solar Disc + Warm Amber Frosted Halo
    case 'sun':
      return {
        palette: {
          b1: '#FEF08A',
          b2: '#F59E0B',
          b3: '#EA580C',
          s1: '#FDE047',
          s2: '#FB7185',
          g1: '#FEF9C3',
          g1Op: 0.48,
          g2: '#F59E0B',
          g2Op: 0.20,
          g3: '#FFEDD5',
          g3Op: 0.42,
          edge1: '#FDE68A',
          edge1Op: 0.58,
          edge2: '#F97316',
          edge2Op: 0.24,
          shadowHex: '#D97706',
        },
        blurStd: 3.3,
        backSharp: ({ backGrad }) => (
          <g transform="translate(26 22)" fill={backGrad}>
            {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
              <rect key={deg} x="-2.2" y="-17.5" width="4.4" height="6.2" rx="2.2" transform={`rotate(${deg})`} />
            ))}
            <circle cx="0" cy="0" r="11" />
          </g>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="22.5" cy="25" r="11" fill={backGrad} />
            <circle cx="26" cy="21" r="6" fill={subGrad} opacity="0.65" />
          </>
        ),
        frontGlass: <circle cx="22.5" cy="25" r="12.5" />,
        frontDetail: ({ subGrad }) => <circle cx="22.5" cy="25" r="5.2" fill={subGrad} />,
      };

    // 30. BELL — True Sculpted Notification Bell + Glowing Amber Clapper Dot
    case 'bell':
      return {
        palette: {
          b1: '#FDE047',
          b2: '#F59E0B',
          b3: '#EA580C',
          s1: '#FB7185',
          s2: '#F97316',
          g1: '#FEF3C7',
          g1Op: 0.48,
          g2: '#F59E0B',
          g2Op: 0.18,
          g3: '#FFEDD5',
          g3Op: 0.40,
          edge1: '#FDE68A',
          edge1Op: 0.56,
          edge2: '#EA580C',
          edge2Op: 0.22,
          shadowHex: '#D97706',
        },
        blurStd: 3.1,
        backSharp: ({ backGrad, subGrad }) => (
          <>
            <circle cx="24" cy="38.2" r="4.2" fill={subGrad} />
            <circle cx="29.5" cy="17.5" r="9.5" fill={backGrad} />
          </>
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="24" cy="24" r="11" fill={backGrad} />
            <circle cx="28" cy="18" r="6" fill={subGrad} opacity="0.6" />
          </>
        ),
        frontGlass: (
          <path d="M24 9.5 C17.5 9.5 13 14.4 13 21.2 V28.4 L9.5 32.8 C8.7 33.8 9.4 35.3 10.7 35.3 H37.3 C38.6 35.3 39.3 33.8 38.5 32.8 L35 28.4 V21.2 C35 14.4 30.5 9.5 24 9.5 Z" />
        ),
        frontDetail: ({ subGrad }) => <circle cx="33" cy="14" r="3.4" fill={subGrad} />,
      };

    // 31. IMAGE / CAMERA — Dual-Frame Gradient Gallery Polaroid + Mountain Sunset Emblem
    case 'image':
    case 'camera':
      return {
        palette: {
          b1: '#38BDF8',
          b2: '#8B5CF6',
          b3: '#EC4899',
          s1: '#FDE047',
          s2: '#FB7185',
          g1: '#E0F2FE',
          g1Op: 0.44,
          g2: '#8B5CF6',
          g2Op: 0.16,
          g3: '#FCE7F3',
          g3Op: 0.36,
          edge1: '#BAE6FD',
          edge1Op: 0.54,
          edge2: '#EC4899',
          edge2Op: 0.22,
          shadowHex: '#7C3AED',
        },
        blurStd: 3.3,
        backSharp: ({ backGrad }) => (
          <rect
            x="14"
            y="7.8"
            width="27"
            height="23.5"
            rx="7"
            transform="rotate(8 27.5 19.5)"
            fill={backGrad}
          />
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <rect x="11" y="16" width="24" height="19" rx="5" fill={backGrad} />
            <circle cx="17" cy="21" r="6" fill={subGrad} opacity="0.65" />
          </>
        ),
        frontGlass: <rect x="6" y="13" width="34.5" height="27.5" rx="8.5" />,
        frontDetail: ({ subGrad }) => (
          <>
            <circle cx="15.5" cy="21" r="2.6" fill={subGrad} />
            <path d="M11 35 L18.5 26.2 L24.5 32 L29.2 27.5 L35.5 35 Z" fill="#F8FAFC" opacity="0.9" />
          </>
        ),
      };

    // 32. POWER / XCIRCLE — Crimson-Rose Frosted Orb with Glowing Power Arc
    case 'power':
    case 'xcircle':
      return {
        palette: {
          b1: '#FB7185',
          b2: '#F43F5E',
          b3: '#9F1239',
          s1: '#FDE047',
          s2: '#FB7185',
          g1: '#FFE4E6',
          g1Op: 0.42,
          g2: '#F43F5E',
          g2Op: 0.20,
          g3: '#FECDD3',
          g3Op: 0.36,
          edge1: '#FDA4AF',
          edge1Op: 0.56,
          edge2: '#E11D48',
          edge2Op: 0.24,
          shadowHex: '#BE123C',
        },
        blurStd: 3.3,
        backSharp: ({ backGrad }) => <circle cx="29" cy="18.5" r="11" fill={backGrad} />,
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="22.5" cy="25.5" r="11.5" fill={backGrad} />
            <circle cx="26" cy="20" r="6" fill={subGrad} opacity="0.52" />
          </>
        ),
        frontGlass: <circle cx="22.5" cy="25.5" r="15.5" />,
        frontDetail: ({ subGrad }) => (
          <>
            <path d="M17.8 21.4 A6.8 6.8 0 1 0 27.2 21.4" stroke="#FFF1F2" strokeWidth="2.7" strokeLinecap="round" fill="none" />
            <path d="M22.5 17.2 V24.4" stroke={subGrad} strokeWidth="2.7" strokeLinecap="round" />
          </>
        ),
      };

    // 33. CHECK — Emerald-Mint Frosted Orb + Glowing Lime Check
    case 'check':
      return {
        palette: {
          b1: '#4ADE80',
          b2: '#10B981',
          b3: '#0D9488',
          s1: '#BEF264',
          s2: '#34D399',
          g1: '#DCFCE7',
          g1Op: 0.44,
          g2: '#10B981',
          g2Op: 0.18,
          g3: '#CCFBF1',
          g3Op: 0.38,
          edge1: '#86EFAC',
          edge1Op: 0.56,
          edge2: '#0D9488',
          edge2Op: 0.22,
          shadowHex: '#059669',
        },
        blurStd: 3.3,
        backSharp: ({ backGrad }) => <circle cx="29" cy="18.5" r="11" fill={backGrad} />,
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="22.5" cy="25.5" r="11.5" fill={backGrad} />
            <circle cx="27" cy="20" r="6" fill={subGrad} opacity="0.6" />
          </>
        ),
        frontGlass: <circle cx="22.5" cy="25.5" r="15.5" />,
        frontDetail: ({ subGrad }) => (
          <path d="M16.5 25.8 L20.8 30.2 L29 21" stroke={subGrad} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        ),
      };

    // 34. USER — Sculpted Indigo-Cyan Portrait Badge
    case 'user':
      return {
        palette: {
          b1: '#38BDF8',
          b2: '#6366F1',
          b3: '#A855F7',
          s1: '#7DD3FC',
          s2: '#C4B5FD',
          g1: '#E0F2FE',
          g1Op: 0.44,
          g2: '#6366F1',
          g2Op: 0.16,
          g3: '#EDE9FE',
          g3Op: 0.38,
          edge1: '#93C5FD',
          edge1Op: 0.54,
          edge2: '#A855F7',
          edge2Op: 0.22,
          shadowHex: '#4F46E5',
        },
        blurStd: 3.3,
        backSharp: ({ backGrad }) => <circle cx="29" cy="18" r="11" fill={backGrad} />,
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="22.5" cy="25.5" r="11.5" fill={backGrad} />
            <circle cx="27" cy="21" r="6" fill={subGrad} opacity="0.58" />
          </>
        ),
        frontGlass: <circle cx="22.5" cy="25.5" r="15.5" />,
        frontDetail: ({ subGrad }) => (
          <>
            <circle cx="22.5" cy="21" r="4" fill={subGrad} />
            <path d="M14.8 33 C14.8 29.2 18.2 26.8 22.5 26.8 C26.8 26.8 30.2 29.2 30.2 33" stroke="#EFF6FF" strokeWidth="2.8" strokeLinecap="round" fill="none" />
          </>
        ),
      };

    // 35. WIFI / BLUETOOTH / VOLUME / MIC — Sculpted Acoustic Wave Fan
    case 'wifi':
    case 'bluetooth':
    case 'volume':
    case 'volumex':
    case 'mic':
      return {
        palette: {
          b1: '#22D3EE',
          b2: '#0EA5E9',
          b3: '#6366F1',
          s1: '#67E8F9',
          s2: '#A78BFA',
          g1: '#CFFAFE',
          g1Op: 0.44,
          g2: '#0EA5E9',
          g2Op: 0.16,
          g3: '#E0E7FF',
          g3Op: 0.36,
          edge1: '#67E8F9',
          edge1Op: 0.54,
          edge2: '#6366F1',
          edge2Op: 0.22,
          shadowHex: '#0284C7',
        },
        blurStd: 3.2,
        backSharp: ({ backGrad }) => (
          <path d="M10.5 18.5 C18 11.5 30 11.5 37.5 18.5" stroke={backGrad} strokeWidth="5.2" strokeLinecap="round" fill="none" />
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="24" cy="26" r="11" fill={backGrad} />
            <circle cx="29" cy="22" r="6" fill={subGrad} opacity="0.6" />
          </>
        ),
        frontGlass: <path d="M24 16 C15.2 16 8.5 22.8 8.5 30.5 C8.5 36.6 15.2 41 24 41 C32.8 41 39.5 36.6 39.5 30.5 C39.5 22.8 32.8 16 24 16 Z" />,
        frontDetail: ({ subGrad }) => (
          <g fill="none" stroke={subGrad} strokeWidth="2.6" strokeLinecap="round">
            <path d="M17.5 28.2 C21 25 27 25 30.5 28.2" />
            <circle cx="24" cy="33.4" r="2.2" fill={subGrad} stroke="none" />
          </g>
        ),
      };

    // 36. PLAY / PAUSE / SEND — Vibrant Indigo-Cyan Floating Media Capsule
    case 'play':
    case 'pause':
    case 'send':
      return {
        palette: {
          b1: '#38BDF8',
          b2: '#6366F1',
          b3: '#EC4899',
          s1: '#67E8F9',
          s2: '#F472B6',
          g1: '#E0E7FF',
          g1Op: 0.44,
          g2: '#6366F1',
          g2Op: 0.18,
          g3: '#FCE7F3',
          g3Op: 0.36,
          edge1: '#A5B4FC',
          edge1Op: 0.54,
          edge2: '#EC4899',
          edge2Op: 0.22,
          shadowHex: '#4F46E5',
        },
        blurStd: 3.3,
        backSharp: ({ backGrad }) => <circle cx="29.5" cy="18.5" r="11" fill={backGrad} />,
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="22.5" cy="25.5" r="11.5" fill={backGrad} />
            <circle cx="27" cy="21" r="6" fill={subGrad} opacity="0.6" />
          </>
        ),
        frontGlass: <circle cx="22.5" cy="25.5" r="15.5" />,
        frontDetail: ({ subGrad }) =>
          type === 'pause' ? (
            <g fill={subGrad}>
              <rect x="17.8" y="19.5" width="3.4" height="12" rx="1.7" />
              <rect x="23.8" y="19.5" width="3.4" height="12" rx="1.7" />
            </g>
          ) : (
            <path
              d="M19.2 19.8 C19.2 18.7 20.4 18 21.4 18.6 L29.2 24.3 C30 24.9 30 26.1 29.2 26.7 L21.4 32.4 C20.4 33 19.2 32.3 19.2 31.2 Z"
              fill={subGrad}
            />
          ),
      };

    // Default fallback for any remaining system icons: Iridescent Diamond Prism
    default:
      return {
        palette: {
          b1: '#38BDF8',
          b2: '#6366F1',
          b3: '#EC4899',
          s1: '#67E8F9',
          s2: '#F472B6',
          g1: '#E0F2FE',
          g1Op: 0.44,
          g2: '#6366F1',
          g2Op: 0.16,
          g3: '#FCE7F3',
          g3Op: 0.36,
          edge1: '#93C5FD',
          edge1Op: 0.54,
          edge2: '#EC4899',
          edge2Op: 0.22,
          shadowHex: '#4F46E5',
        },
        blurStd: 3.3,
        backSharp: ({ backGrad }) => (
          <rect
            x="16.5"
            y="8"
            width="23"
            height="23"
            rx="6.5"
            transform="rotate(14 28 19.5)"
            fill={backGrad}
          />
        ),
        backGlow: ({ backGrad, subGrad }) => (
          <>
            <circle cx="22.5" cy="25" r="11" fill={backGrad} />
            <circle cx="28" cy="20" r="6" fill={subGrad} opacity="0.6" />
          </>
        ),
        frontGlass: <rect x="7" y="11.5" width="32" height="29.5" rx="9" />,
        frontDetail: ({ subGrad }) => (
          <rect x="17" y="29.5" width="12" height="3.2" rx="1.6" fill={subGrad} />
        ),
      };
  }
}

/**
 * Commercial-Grade Flat 2.5D Gradient Frosted Glass Icon Renderer for GlassiumOS 6.
 * Features bespoke silhouettes, rich multi-stop color gradients, dual-tone frosted diffusion,
 * and delicate color-tinted optical edge sheen (zero stark white outlines, zero repetitive boxes).
 */
export const Frosted25DIcon: React.FC<Frosted25DIconProps> = ({
  fluentType,
  size,
  className = '',
  onClick,
}) => {
  const uid = useId().replace(/:/g, '');
  const spec = getVaried25DSpec(fluentType);
  const { palette } = spec;

  const backGradId = `f25bg-${uid}`;
  const subGradId = `f25sg-${uid}`;
  const glassGradId = `f25gg-${uid}`;
  const glassVeilId = `f25gv-${uid}`;
  const edgeGradId = `f25eg-${uid}`;
  const clipId = `f25cp-${uid}`;
  const outsideMaskId = `f25om-${uid}`;
  const blurId = `f25bl-${uid}`;
  const floorBlurId = `f25fl-${uid}`;
  const blurStd = spec.blurStd ?? 3.3;

  const ctx: IconRenderCtx = {
    backGrad: `url(#${backGradId})`,
    subGrad: `url(#${subGradId})`,
    glassGrad: `url(#${glassGradId})`,
    edgeGrad: `url(#${edgeGradId})`,
    uid,
  };

  return (
    <span
      onClick={onClick}
      className={`relative inline-flex items-center justify-center shrink-0 select-none transition-transform duration-150 ease-out hover:-translate-y-0.5 hover:scale-[1.06] active:scale-[0.96] ${className}`}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-full overflow-visible"
      >
        <defs>
          {/* Rich 3-stop vibrant back gradient */}
          <linearGradient id={backGradId} x1="6%" y1="4%" x2="94%" y2="96%">
            <stop offset="0%" stopColor={palette.b1} />
            <stop offset="50%" stopColor={palette.b2} />
            <stop offset="100%" stopColor={palette.b3} />
          </linearGradient>

          {/* Harmonized 2-stop gradient for cross-tone glow & foreground details */}
          <linearGradient id={subGradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.s1} />
            <stop offset="100%" stopColor={palette.s2} />
          </linearGradient>

          {/* Tinted multi-stop frosted glass surface gradient (no dull flat white-gray!) */}
          <linearGradient id={glassGradId} x1="6%" y1="4%" x2="94%" y2="96%">
            <stop offset="0%" stopColor={palette.g1} stopOpacity={palette.g1Op} />
            <stop offset="48%" stopColor={palette.g2} stopOpacity={palette.g2Op} />
            <stop offset="100%" stopColor={palette.g3} stopOpacity={palette.g3Op} />
          </linearGradient>

          {/* Soft atmospheric frosted glaze layered over the blurred inner color */}
          <linearGradient id={glassVeilId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={palette.g1} stopOpacity="0.28" />
            <stop offset="52%" stopColor={palette.g2} stopOpacity="0.08" />
            <stop offset="100%" stopColor={palette.g3} stopOpacity="0.26" />
          </linearGradient>

          {/* Delicate color-tinted directional glass sheen (0.85px hairline — ZERO stark white outline!) */}
          <linearGradient id={edgeGradId} x1="8%" y1="4%" x2="92%" y2="96%">
            <stop offset="0%" stopColor={palette.edge1} stopOpacity={palette.edge1Op} />
            <stop offset="46%" stopColor={palette.edge2} stopOpacity={palette.edge2Op * 0.65} />
            <stop offset="100%" stopColor={palette.edge1} stopOpacity={palette.edge1Op * 0.62} />
          </linearGradient>

          {/* Gaussian diffusion filter for multi-tone color glow seen behind the frosted glass */}
          <filter
            id={blurId}
            x="-45%"
            y="-45%"
            width="190%"
            height="190%"
            colorInterpolationFilters="sRGB"
          >
            <feGaussianBlur stdDeviation={blurStd} />
          </filter>

          {/* Soft color-tinted floating floor shadow */}
          <filter id={floorBlurId} x="-40%" y="-90%" width="180%" height="280%">
            <feGaussianBlur stdDeviation="2.1" />
          </filter>

          {/* Exact front frosted glass clip silhouette */}
          <clipPath id={clipId}>{spec.frontGlass}</clipPath>

          {/* Knockout mask: keeps back layer razor-sharp strictly OUTSIDE the frosted glass */}
          <mask id={outsideMaskId} maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48">
            <rect x="0" y="0" width="48" height="48" fill="#FFFFFF" />
            <g fill="#000000">{spec.frontGlass}</g>
          </mask>
        </defs>

        {/* 0. Soft color-tinted ambient floor shadow */}
        <ellipse
          cx="24"
          cy="44.2"
          rx="13.5"
          ry="1.8"
          fill={palette.shadowHex}
          fillOpacity="0.34"
          filter={`url(#${floorBlurId})`}
        />

        {/* 1. SHARP vibrant gradient back layer peeking cleanly OUTSIDE the frosted glass */}
        <g mask={`url(#${outsideMaskId})`}>{spec.backSharp(ctx)}</g>

        {/* 2. TINTED GRADIENT FROSTED GLASS FRONT LAYER */}
        <g style={{ filter: 'drop-shadow(0 3px 6px rgba(2, 6, 23, 0.24))' }}>
          {/* 2a. Tinted multi-stop frosted glass base */}
          <g fill={ctx.glassGrad}>{spec.frontGlass}</g>

          {/* 2b. Dual-tone Gaussian-blurred gradient bloom shining smoothly through the frosted glass */}
          <g clipPath={`url(#${clipId})`}>
            <g filter={`url(#${blurId})`} opacity="0.94">
              {(spec.backGlow ?? spec.backSharp)(ctx)}
            </g>
            {/* Silky tinted frost glaze unifying the inner gradient bloom */}
            <g fill={`url(#${glassVeilId})`}>{spec.frontGlass}</g>
          </g>

          {/* 2c. Ultra-delicate 0.85px color-tinted directional sheen (no harsh white rim) */}
          <g
            fill="none"
            stroke={ctx.edgeGrad}
            strokeWidth="0.85"
            strokeLinejoin="round"
            strokeLinecap="round"
          >
            {spec.frontGlass}
          </g>
        </g>

        {/* 3. Rich gradient foreground accents & floating 2.5D details */}
        <g>{spec.frontDetail(ctx)}</g>
      </svg>
    </span>
  );
};
