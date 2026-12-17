import { useEffect, useRef, useState } from 'react';
import {
  GLASS2_CFG_EVENT,
  Glasispect2GlassSettings,
  loadGlasispect2GlassSettings,
} from './LiquidGlassWaveEngine';

export function GlassFilters() {
  const glass2LightRef = useRef<SVGFEPointLightElement>(null);
  const [glassCfg, setGlassCfg] = useState<Glasispect2GlassSettings>(() =>
    loadGlasispect2GlassSettings()
  );

  useEffect(() => {
    const handleCfgChange = () => {
      setGlassCfg(loadGlasispect2GlassSettings());
    };
    window.addEventListener(GLASS2_CFG_EVENT, handleCfgChange);
    return () => {
      window.removeEventListener(GLASS2_CFG_EVENT, handleCfgChange);
    };
  }, []);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      if (glass2LightRef.current) {
        glass2LightRef.current.setAttribute('x', String(e.clientX));
        glass2LightRef.current.setAttribute('y', String(e.clientY));
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
    };
  }, []);

  const fVal = Number(glassCfg.noiseFrequency.toFixed(3));
  const freqStr = `${fVal} ${fVal}`;

  return (
    <svg
      width="0"
      height="0"
      style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }}
      aria-hidden="true"
    >
      <defs>
        {/* Unified Liquid Glass Distortion Filter (#glass-distortion) */}
        <filter id="glass-distortion" x="0%" y="0%" width="100%" height="100%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency={freqStr}
            numOctaves={glassCfg.noiseOctaves}
            seed={glassCfg.noiseSeed}
            result="noise"
          />
          <feGaussianBlur
            in="noise"
            stdDeviation={glassCfg.noiseSmoothness}
            result="blurred"
          />
          <feDisplacementMap
            in="SourceGraphic"
            in2="blurred"
            scale={glassCfg.distortionScale}
            xChannelSelector="R"
            yChannelSelector="G"
          />
        </filter>

        {/* Secondary Specular Caustics Refraction Filter */}
        <filter id="glasispect2-lens-refract" x="-15%" y="-15%" width="130%" height="130%" colorInterpolationFilters="sRGB">
          <feTurbulence
            type="fractalNoise"
            baseFrequency={freqStr}
            numOctaves={glassCfg.noiseOctaves}
            seed={glassCfg.noiseSeed}
            result="lensNoise"
          />
          <feGaussianBlur in="lensNoise" stdDeviation={glassCfg.noiseSmoothness} result="smoothLens" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="smoothLens"
            scale={Math.round(glassCfg.distortionScale * 0.45)}
            xChannelSelector="R"
            yChannelSelector="G"
            result="refracted"
          />
          <feSpecularLighting
            in="smoothLens"
            surfaceScale="4.2"
            specularConstant="1.15"
            specularExponent="32"
            lightingColor="#e0f2fe"
            result="causticLight"
          >
            <fePointLight ref={glass2LightRef} x="360" y="220" z="110" />
          </feSpecularLighting>
          <feComposite in="refracted" in2="causticLight" operator="arithmetic" k1="0" k2="1" k3="0.28" k4="0" />
        </filter>

        {/* Glasispect UI 2: Material — Gemstone Internal Total Reflection (TIR) & Facet Refraction Filter */}
        <filter id="gem-refraction" x="-12%" y="-12%" width="124%" height="124%" colorInterpolationFilters="sRGB">
          <feTurbulence
            type="turbulence"
            baseFrequency="0.018 0.026"
            numOctaves={3}
            seed={42}
            result="gemNoise"
          />
          <feGaussianBlur in="gemNoise" stdDeviation="1.1" result="gemSmooth" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="gemSmooth"
            scale={36}
            xChannelSelector="R"
            yChannelSelector="B"
            result="gemTir"
          />
          <feSpecularLighting
            in="gemSmooth"
            surfaceScale="6.5"
            specularConstant="1.45"
            specularExponent="48"
            lightingColor="#ffffff"
            result="gemSpark"
          >
            <fePointLight x="420" y="260" z="140" />
          </feSpecularLighting>
          <feComposite in="gemTir" in2="gemSpark" operator="arithmetic" k1="0" k2="1" k3="0.24" k4="0" />
        </filter>

        {/* 2.5D Frosted Glass Icon Fine Micro-Scatter Texture Filter */}
        <filter id="frosted-25d-grain" x="0%" y="0%" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} stitchTiles="stitch" result="grain" />
          <feColorMatrix
            type="matrix"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 0.09 0"
            in="grain"
            result="softGrain"
          />
          <feComposite in="softGrain" in2="SourceGraphic" operator="in" />
        </filter>

        {/* Alias for liquid glass window lenses */}
        <filter id="liquid-glass-lens" x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.014" numOctaves={2} result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale={0} xChannelSelector="R" yChannelSelector="G" result="displaced" />
          <feSpecularLighting in="displaced" surfaceScale="2" specularConstant="0.75" specularExponent="22" lightingColor="#ffffff" result="specLight">
            <fePointLight x="240" y="160" z="80" />
          </feSpecularLighting>
          <feComposite in="displaced" in2="specLight" operator="arithmetic" k1="0" k2="1" k3="0.22" k4="0" />
        </filter>

        {/* Taskbar & Dock Refraction Filter */}
        <filter id="frosted-dock" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.012 0.018" numOctaves={2} result="noise" />
          <feGaussianBlur in="noise" stdDeviation="1.5" result="blurred" />
          <feDisplacementMap in="SourceGraphic" in2="blurred" scale="0" xChannelSelector="R" yChannelSelector="G" />
        </filter>

        {/* Start Menu & Dialog Liquid Filter */}
        <filter id="frosted-menu" x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.01 0.015" numOctaves={2} result="noise" />
          <feGaussianBlur in="noise" stdDeviation="1.5" result="blurred" />
          <feDisplacementMap in="SourceGraphic" in2="blurred" scale="10" xChannelSelector="R" yChannelSelector="G" />
        </filter>

        {/* Legacy compatibility alias */}
        <filter id="frosted" x="0%" y="0%" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.01" numOctaves={2} result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="6" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  );
}
