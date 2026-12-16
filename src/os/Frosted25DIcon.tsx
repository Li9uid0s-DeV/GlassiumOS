import React from 'react';
import { FluentAppIcon, FluentIconType } from './FluentAppIcon';
import { GLASISPECT_MATERIALS, GlasispectMaterialId } from './glasispectMaterialEngine';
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

/**
 * Curated translucent inner glow hues per app category so each 2.5D frosted glass block
 * scatters subtle signature light inside its etched milk-glass slab while keeping the
 * background wallpaper gracefully visible through the frosted plate.
 */
const ICON_FROST_TINT: Partial<Record<FluentIconType, [number, number, number]>> = {
  browser: [56, 189, 248],
  ai: [168, 85, 247],
  settings: [148, 163, 184],
  explorer: [251, 191, 36],
  notepad: [96, 165, 250],
  terminal: [52, 211, 153],
  calculator: [45, 212, 191],
  synth: [244, 114, 182],
  entertainment: [251, 113, 133],
  pentool: [249, 115, 22],
  palette: [249, 115, 22],
  sonicstudio: [192, 132, 252],
  garageband: [244, 114, 182],
  weather: [56, 189, 248],
  calendar: [99, 102, 241],
  clock: [129, 140, 248],
  game: [139, 92, 246],
  glassblox: [59, 130, 246],
  taskmanager: [34, 211, 238],
  sysmon: [34, 211, 238],
  appstore: [59, 130, 246],
  glassexcel: [34, 197, 94],
  glassppt: [249, 115, 22],
  glassnote: [168, 85, 247],
  tsxrunner: [56, 189, 248],
  camera: [148, 163, 184],
  image: [244, 114, 182],
  recycle: [148, 163, 184],
};

/**
 * Built-from-scratch 2.5D Frosted Glass Icon Architecture for GlassiumOS 6.
 * Features:
 * - Oblique 2.5D extruded glass slab thickness & beveled bottom lip
 * - Directional studio key-light + soft ambient cast shadow
 * - Semi-transparent etched milk-frost body letting background light & wallpaper glow through
 * - Fine micro-frost scatter grain + top-left chamfered glass specular rim
 * - Mode-responsive optical edge kiss (Prism RGB in Glass 2, Active Material hue in Material 2)
 * - Elevated inner 2.5D glyph floating cleanly inside the frosted optical plate
 */
export const Frosted25DIcon: React.FC<Frosted25DIconProps> = ({
  name,
  fluentType,
  size,
  uiStyle = 'glasispect2-glass',
  activeMaterial = 'ruby',
  className = '',
  onClick,
}) => {
  const [tr, tg, tb] = ICON_FROST_TINT[fluentType] ?? [125, 211, 252];
  const radius = Math.max(6, Math.round(size * 0.27));
  const extrudeY = Math.max(2, Math.round(size * 0.085));
  const innerGlyphSize = Math.max(12, Math.round(size * 0.64));

  const isGlass2 = uiStyle === 'glasispect2-glass';
  const isMaterial2 = uiStyle === 'glasispect2-material';
  const mat = GLASISPECT_MATERIALS[activeMaterial] || GLASISPECT_MATERIALS.ruby;
  const [mr, mg, mb] = mat.secondaryRgb;

  const outerBoxShadow = isGlass2
    ? [
        `0 ${extrudeY}px 0 rgba(186, 230, 253, 0.30)`,
        `0 ${extrudeY + 5}px ${Math.round(size * 0.42)}px rgba(2, 6, 23, 0.48)`,
        `-1.25px 0 0 rgba(56, 189, 248, 0.48)`,
        `1.25px 0 0 rgba(244, 114, 182, 0.40)`,
        `inset 0 1.4px 0.8px rgba(255, 255, 255, 0.82)`,
        `inset 0 -1.5px 1.5px rgba(${tr}, ${tg}, ${tb}, 0.28)`,
        `inset 1px 0 0.8px rgba(255, 255, 255, 0.38)`,
      ].join(', ')
    : isMaterial2
    ? [
        `0 ${extrudeY}px 0 rgba(${mat.rgb[0]}, ${mat.rgb[1]}, ${mat.rgb[2]}, 0.50)`,
        `0 ${extrudeY + 5}px ${Math.round(size * 0.44)}px rgba(0, 0, 0, 0.56)`,
        `inset 0 1.4px 0.8px rgba(255, 255, 255, 0.70)`,
        `inset 0 -1.5px 1.5px rgba(${mr}, ${mg}, ${mb}, 0.40)`,
        `inset 1px 0 0.8px rgba(${mr}, ${mg}, ${mb}, 0.30)`,
      ].join(', ')
    : [
        `0 ${extrudeY}px 0 rgba(203, 213, 225, 0.26)`,
        `0 ${extrudeY + 5}px ${Math.round(size * 0.38)}px rgba(2, 6, 23, 0.45)`,
        `inset 0 1.4px 0.8px rgba(255, 255, 255, 0.76)`,
        `inset 0 -1.3px 1.1px rgba(${tr}, ${tg}, ${tb}, 0.24)`,
        `inset 1px 0 0.8px rgba(255, 255, 255, 0.28)`,
      ].join(', ');

  const plateBackground = isMaterial2
    ? `
      radial-gradient(ellipse 90% 65% at 22% 14%, rgba(255, 255, 255, 0.46) 0%, rgba(255, 255, 255, 0.09) 54%, transparent 78%),
      radial-gradient(circle at 82% 88%, rgba(${mr}, ${mg}, ${mb}, 0.28) 0%, transparent 65%),
      linear-gradient(148deg, rgba(255, 255, 255, 0.28) 0%, rgba(${tr}, ${tg}, ${tb}, 0.14) 52%, rgba(${mat.rgb[0]}, ${mat.rgb[1]}, ${mat.rgb[2]}, 0.24) 100%)
    `
    : `
      radial-gradient(ellipse 92% 66% at 22% 14%, rgba(255, 255, 255, 0.54) 0%, rgba(255, 255, 255, 0.11) 54%, transparent 78%),
      radial-gradient(circle at 80% 86%, rgba(${tr}, ${tg}, ${tb}, 0.28) 0%, transparent 64%),
      linear-gradient(148deg, rgba(255, 255, 255, 0.32) 0%, rgba(241, 245, 249, 0.14) 48%, rgba(${tr}, ${tg}, ${tb}, 0.17) 100%)
    `;

  const borderColor = isMaterial2
    ? `rgba(${mr}, ${mg}, ${mb}, 0.46)`
    : isGlass2
    ? 'rgba(255, 255, 255, 0.54)'
    : 'rgba(255, 255, 255, 0.44)';

  return (
    <span
      onClick={onClick}
      className={`group/f25d relative inline-flex items-center justify-center shrink-0 select-none transition-transform duration-200 ease-out hover:-translate-y-[1.5px] active:translate-y-[0.5px] ${className}`}
      style={{
        width: size,
        height: size,
        paddingBottom: Math.max(1, Math.floor(extrudeY * 0.5)),
      }}
    >
      {/* 2.5D Translucent Frosted Glass Slab */}
      <span
        className="relative flex h-full w-full items-center justify-center overflow-hidden"
        style={{
          borderRadius: radius,
          backgroundImage: plateBackground,
          backdropFilter: 'blur(12px) saturate(165%) brightness(1.06)',
          WebkitBackdropFilter: 'blur(12px) saturate(165%) brightness(1.06)',
          border: `1px solid ${borderColor}`,
          boxShadow: outerBoxShadow,
        }}
      >
        {/* Subtle Etched Frost Micro-Grain Texture */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.22]"
          style={{
            backgroundImage:
              'radial-gradient(rgba(255,255,255,0.65) 0.55px, transparent 0.55px), radial-gradient(rgba(15,23,42,0.28) 0.55px, transparent 0.55px)',
            backgroundSize: '4px 4px',
            backgroundPosition: '0 0, 2px 2px',
            mixBlendMode: 'overlay',
          }}
        />

        {/* Top-Left Angled Studio Specular Bevel Sheen */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            borderRadius: radius,
            background:
              'linear-gradient(132deg, rgba(255,255,255,0.52) 0%, rgba(255,255,255,0.12) 26%, transparent 48%, rgba(255,255,255,0.08) 88%, rgba(255,255,255,0.24) 100%)',
          }}
        />

        {/* Elevated 2.5D Inner Emblem with Floating Depth Cast Shadow */}
        <span
          className="relative z-[2] flex items-center justify-center transition-transform duration-200 group-hover/f25d:scale-[1.06]"
          style={{
            transform: 'translateY(-0.5px)',
            filter: `drop-shadow(0 ${Math.max(2, Math.round(size * 0.06))}px ${Math.max(
              3,
              Math.round(size * 0.11)
            )}px rgba(2, 6, 23, 0.45)) drop-shadow(0 0 6px rgba(${tr}, ${tg}, ${tb}, 0.28))`,
          }}
        >
          <FluentAppIcon name={name} size={innerGlyphSize} />
        </span>

        {/* Bottom Inner Glass Refraction Edge Rim */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-[14%] bottom-[1px] h-[1.5px] rounded-full opacity-75"
          style={{
            background: isGlass2
              ? 'linear-gradient(90deg, rgba(56,189,248,0.85), rgba(255,255,255,0.92), rgba(244,114,182,0.85))'
              : isMaterial2
              ? `linear-gradient(90deg, transparent, rgba(${mr},${mg},${mb},0.92), transparent)`
              : 'linear-gradient(90deg, transparent, rgba(255,255,255,0.88), transparent)',
          }}
        />
      </span>
    </span>
  );
};
