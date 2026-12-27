import { Component, ErrorInfo, ReactNode, useEffect, useState } from 'react';
import { OSProvider, useOS } from './os/OSContext';
import { Desktop } from './os/Desktop';
import { GlassFilters } from './os/GlassFilters';
import { BootSplash3D } from './os/BootSplash3D';
import { LiquidGlassWaveOverlay } from './os/LiquidGlassWaveEngine';

interface RootBoundaryState {
  hasError: boolean;
  message: string;
}

class RootErrorBoundary extends Component<{ children: ReactNode }, RootBoundaryState> {
  state: RootBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): RootBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected runtime error.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[GlassiumOS RootErrorBoundary]', error, info);
  }

  render() {
    if (this.state.hasError) {
      const isJa =
        typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('ja');
      return (
        <div className="fixed inset-0 flex items-center justify-center bg-slate-950 p-6 text-white">
          <div className="w-full max-w-md rounded-2xl border border-white/15 bg-white/[0.06] p-6 shadow-2xl space-y-4">
            <div className="space-y-1">
              <div className="text-base font-bold">
                {isJa ? 'GlassiumOS 6 セーフリカバリー' : 'GlassiumOS 6 Safe Recovery'}
              </div>
              <p className="text-xs text-white/65 leading-relaxed">
                {isJa
                  ? '通信や描画中に予期しないエラーが発生しましたが、システムは保護されています。下のボタンから安全に再起動できます。'
                  : 'An unexpected error occurred during rendering or network I/O. The OS is protected and can safely reload.'}
              </p>
            </div>
            <div className="rounded-xl bg-black/50 border border-white/10 p-3 font-mono text-[11px] text-rose-300 break-words max-h-28 overflow-y-auto">
              {this.state.message}
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, message: '' })}
                className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold transition cursor-pointer"
              >
                {isJa ? 'このまま復帰' : 'Try Recover'}
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="px-4 py-2 rounded-xl bg-cyan-400 hover:bg-cyan-300 text-slate-950 text-xs font-bold transition cursor-pointer"
              >
                {isJa ? 'OSを再読み込み' : 'Reload OS'}
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const BOOT_PLAYED_SESSION_KEY = 'glassium_os6_boot_played_v1';

function AppShell() {
  const { liteMode, setLiteMode, devicePerformance, language } = useOS();
  const [showBootSplash, setShowBootSplash] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(BOOT_PLAYED_SESSION_KEY) !== 'true';
    } catch {
      return true;
    }
  });

  useEffect(() => {
    const handleReplayBoot = () => setShowBootSplash(true);
    window.addEventListener('glassium-replay-boot-3d', handleReplayBoot);
    return () => window.removeEventListener('glassium-replay-boot-3d', handleReplayBoot);
  }, []);

  return (
    <>
      {!liteMode && <GlassFilters />}
      <Desktop />
      <LiquidGlassWaveOverlay />
      {showBootSplash && (
        <BootSplash3D
          liteMode={liteMode}
          recommendLite={devicePerformance.recommendLite}
          language={language}
          onSelectLiteMode={(nextLite) => setLiteMode(nextLite)}
          onComplete={() => {
            try {
              sessionStorage.setItem(BOOT_PLAYED_SESSION_KEY, 'true');
            } catch {
              // ignore storage errors
            }
            setShowBootSplash(false);
          }}
        />
      )}
    </>
  );
}

export function App() {
  return (
    <RootErrorBoundary>
      <OSProvider>
        <AppShell />
      </OSProvider>
    </RootErrorBoundary>
  );
}

export default App;
