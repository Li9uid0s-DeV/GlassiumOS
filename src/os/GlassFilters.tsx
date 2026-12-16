import { useEffect, useRef } from 'react';

export function GlassFilters() {
  const lightRef = useRef<SVGFEPointLightElement>(null);
  const glass2LightRef = useRef<SVGFEPointLightElement>(null);

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const x = String(e.clientX);
      const y = String(e.clientY);
      if (lightRef.current) {
        lightRef.current.setAttribute('x', x);
        lightRef.current.setAttribute('y', y);
      }
      if (glass2LightRef.current) {
        glass2LightRef.current.setAttribute('x', x);
        glass2LightRef.current.setAttribute('y', y);
      }
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
    };
  }, []);

  return (
    <svg style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden', pointerEvents: 'none' }} aria-hidden="true">
      <defs>
        {/* Dynamic SVG Liquid Glass Specular & Refraction Filter */}
        <filter id="glass-distortion" x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.016" numOctaves={2} result="noise" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="noise"
            scale={0}
            xChannelSelector="R"
            yChannelSelector="G"
            result="displaced"
          />
          <feSpecularLighting
            in="displaced"
            surfaceScale="2.5"
            specularConstant="0.9"
            specularExponent="20"
            lightingColor="#ffffff"
            result="specLight"
          >
            <fePointLight ref={lightRef} x="300" y="300" z="90" />
          </feSpecularLighting>
          <feComposite in="displaced" in2="specLight" operator="arithmetic" k1="0" k2="1" k3="0.2" k4="0" />
        </filter>

        {/* Glasispect UI 2: Glass Strong Curved-Lens Optical Refraction & Specular Caustics Filter */}
        <filter id="glasispect2-lens-refract" x="-15%" y="-15%" width="130%" height="130%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.0072 0.0095" numOctaves={2} seed={7} result="lensNoise" />
          <feGaussianBlur in="lensNoise" stdDeviation="2.8" result="smoothLens" />
          <feDisplacementMap
            in="SourceGraphic"
            in2="smoothLens"
            scale={16}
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
