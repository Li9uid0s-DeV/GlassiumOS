import React, { useEffect } from 'react';
import { OSProvider } from './os/OSContext';
import { Desktop } from './os/Desktop';
import { GlassFilters } from './os/GlassFilters';
import { wakeupBackendOnStartup } from './os/backendConfig';

interface RootErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  RootErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): RootErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected runtime error',
    };
  }

  handleResetAndReload = () => {
    try {
      localStorage.clear();
    } catch {
      // ignore
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      let isJa = true;
      try {
        const rawLang = localStorage.getItem('glassium-os-lang-v2');
        if (rawLang) {
          const parsed = rawLang.startsWith('"') ? JSON.parse(rawLang) : rawLang;
          if (parsed === 'en') isJa = false;
        }
      } catch {
        // default ja
      }
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#030712] p-6 text-white select-none">
          <div className="max-w-md bg-white/[0.04] p-8 text-center backdrop-blur-2xl">
            <div className="text-xs font-mono uppercase tracking-widest text-cyan-400 mb-2">
              GlassiumOS 5 u5 · GlasispectUI Recovery
            </div>
            <h1 className="text-xl font-bold text-white mb-2">
              {isJa ? 'システム表示を復元しています' : 'Restoring System Display'}
            </h1>
            <p className="text-xs text-white/60 mb-5 leading-relaxed">
              {isJa
                ? '保存されていた古い設定データとの不整合が検出されました。下のボタンを押すと設定キャッシュを初期化して起動します。'
                : 'An incompatibility with older saved settings was detected. Click the button below to reset the settings cache and restart.'}
            </p>
            <div className="mb-5 bg-black/40 p-2.5 font-mono text-[11px] text-rose-300 text-left break-all">
              {this.state.errorMessage}
            </div>
            <button
              onClick={this.handleResetAndReload}
              className="px-5 py-2.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition"
            >
              {isJa ? 'キャッシュを初期化して再起動' : 'Reset Cache & Restart'}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function App() {
  useEffect(() => {
    void wakeupBackendOnStartup();
  }, []);

  return (
    <RootErrorBoundary>
      <OSProvider>
        <GlassFilters />
        <div className="h-screen w-screen overflow-hidden">
          <Desktop />
        </div>
      </OSProvider>
    </RootErrorBoundary>
  );
}

export default App;

