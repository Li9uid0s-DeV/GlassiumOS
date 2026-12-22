import React, { useState, useEffect, useRef, useMemo } from 'react';
import QRCode from 'qrcode';
import { useOS } from '../OSContext';
import { requestAIChat } from '../aiClient';

export interface ExtraAppMeta {
  id: string;
  name: string;
  nameJa: string;
  icon: string;
  category: 'utilities' | 'games';
  parentApp: string;
  description: string;
}

export const EXTRA_APPS_LIST: ExtraAppMeta[] = [
  { id: 'paint', name: 'Spect Studio', nameJa: 'Spect Studio', icon: 'paint', category: 'utilities', parentApp: 'paint', description: 'GlasispectUI キャンバス描画・カラーピッカー・QRコード作成を統合した制作ツール。' },
  { id: 'colorpicker', name: 'Color Mixer', nameJa: 'カラーピッカー', icon: 'Palette', category: 'utilities', parentApp: 'paint', description: 'RGB数値調整とHEXカラーコード出力。' },
  { id: 'qrcode', name: 'QR Generator', nameJa: 'QRコード作成', icon: 'Grid3x3', category: 'utilities', parentApp: 'paint', description: 'URLやテキストからQRマトリクスを生成。' },
  { id: 'pomodoro', name: 'Pomodoro Timer', nameJa: 'ポモドーロタイマー', icon: 'Clock', category: 'utilities', parentApp: 'clock', description: '25分集中と5分休憩のサイクルタイマー。' },
  { id: 'worldclock', name: 'World Clock', nameJa: '世界時計', icon: 'Globe', category: 'utilities', parentApp: 'clock', description: '主要都市の現在時刻を一覧表示。' },
  { id: 'unitconverter', name: 'Unit Converter', nameJa: '単位変換', icon: 'SlidersHorizontal', category: 'utilities', parentApp: 'calculator', description: '長さ・重さ・温度・データ容量の変換。' },
  { id: 'bmi', name: 'BMI & Health', nameJa: 'BMI・健康計算', icon: 'Activity', category: 'utilities', parentApp: 'calculator', description: '身長と体重からBMI指数と適正体重を算出。' },
  { id: 'expense', name: 'Expense Ledger', nameJa: '収支・家計簿', icon: 'Calculator', category: 'utilities', parentApp: 'calculator', description: '収入と支出の記録と残高集計。' },
  { id: 'kanban', name: 'Kanban Board', nameJa: 'カンバン管理', icon: 'LayoutGrid', category: 'utilities', parentApp: 'calendar', description: '未着手・進行中・完了の3段階タスク管理。' },
  { id: 'habit', name: 'Habit Tracker', nameJa: '習慣トラッカー', icon: 'CheckCircle2', category: 'utilities', parentApp: 'calendar', description: '曜日ごとの習慣達成チェック表。' },
  { id: 'whiteboard', name: 'Idea Notes', nameJa: 'アイデアメモ', icon: 'PenTool', category: 'utilities', parentApp: 'calendar', description: '短文メモの整理とAIによるタスク分解。' },
  { id: 'jsonformat', name: 'JSON Formatter', nameJa: 'JSON整形・検証', icon: 'Code2', category: 'utilities', parentApp: 'studio', description: 'JSONデータの整形・圧縮・構文チェック。' },
  { id: 'regex', name: 'Regex Tester', nameJa: '正規表現テスト', icon: 'Search', category: 'utilities', parentApp: 'studio', description: '正規表現パターンの一致確認とAIパターン生成。' },
  { id: 'base64', name: 'Base64 & URL', nameJa: 'Base64・URL変換', icon: 'Code2', category: 'utilities', parentApp: 'studio', description: 'Base64およびURLエンコード・デコード。' },
  { id: 'morse', name: 'Morse Code', nameJa: 'モールス信号変換', icon: 'Zap', category: 'utilities', parentApp: 'studio', description: '英数字テキストとモールス符号の相互変換。' },
  { id: 'passgen', name: 'Password Generator', nameJa: 'パスワード生成', icon: 'Key', category: 'utilities', parentApp: 'studio', description: '文字数と文字種を指定して安全なパスワードを生成。' },
  { id: 'markdown', name: 'Markdown View', nameJa: 'Markdown表示', icon: 'FileText', category: 'utilities', parentApp: 'notepad', description: 'Markdown記述とプレビューの並列表示。' },
  { id: 'wordcount', name: 'Text Counter', nameJa: '文字数カウント', icon: 'FileText', category: 'utilities', parentApp: 'notepad', description: '文字数・空白除外・単語数・行数の集計。' },
  { id: 'diff', name: 'Text Diff', nameJa: 'テキスト差分比較', icon: 'Layers', category: 'utilities', parentApp: 'notepad', description: '2つのテキストを行単位で比較。' },
  { id: 'drumpad', name: 'Drum Pad', nameJa: 'ドラムパッド', icon: 'Music', category: 'utilities', parentApp: 'synth', description: '9種類のシンセドラム音源パッド。' },
  { id: 'tuner', name: 'Tone Generator', nameJa: '周波数発振器', icon: 'Volume2', category: 'utilities', parentApp: 'synth', description: '80Hz〜1200Hzの基準音ジェネレーター。' },
  { id: 'minesweeper', name: 'Minesweeper', nameJa: 'マインスイーパー', icon: 'Gamepad2', category: 'games', parentApp: 'game', description: '地雷の位置を推理するグリッドパズル。' },
  { id: 'tictactoe', name: 'Tic-Tac-Toe', nameJa: '〇×ゲーム', icon: 'Grid3x3', category: 'games', parentApp: 'game', description: '3×3マスの対戦・AIゲーム。' },
  { id: 'memory', name: 'Memory Match', nameJa: '神経衰弱', icon: 'Sparkles', category: 'games', parentApp: 'game', description: '同じ絵柄のペアを揃える記憶ゲーム。' },
  { id: 'typing', name: 'Typing Practice', nameJa: 'タイピング練習', icon: 'SquareTerminal', category: 'games', parentApp: 'game', description: '入力速度(WPM)と正確性を測定。' },
  { id: 'sudoku', name: 'Mini Sudoku', nameJa: 'ナンプレ', icon: 'Grid3x3', category: 'games', parentApp: 'game', description: '4×4および数字ロジックパズル。' },
  { id: 'dictionary', name: 'Reference & Study', nameJa: '辞典・周期表・学習', icon: 'BookOpen', category: 'utilities', parentApp: 'dictionary', description: '用語辞典・元素周期表・学習カードを統合したリファレンス。' },
  { id: 'periodic', name: 'Periodic Table', nameJa: '元素周期表', icon: 'Sparkles', category: 'utilities', parentApp: 'dictionary', description: '主要元素の原子番号・原子量・分類一覧。' },
  { id: 'flashcards', name: 'Flashcards', nameJa: '学習カード', icon: 'BookOpen', category: 'utilities', parentApp: 'dictionary', description: '問題と解答を切り替える反復学習ツール。' },
  { id: 'sysinfo', name: 'System Info', nameJa: 'システム診断', icon: 'Cpu', category: 'utilities', parentApp: 'taskmanager', description: 'OS設定・画面解像度・CPUコア数などの環境情報。' },
];

/* ============================================================================
   INDIVIDUAL MINIMAL BORDERLESS TOOL VIEWS
   ============================================================================ */

const PAINT_AUTOSAVE_KEY = 'glassium_paint_canvas_autosave_v1';

export function PaintView() {
  const { language, triggerDynamicIsland } = useOS();
  const isJa = language === 'ja';
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [color, setColor] = useState('#06b6d4');
  const [size, setSize] = useState(4);
  const [tool, setTool] = useState<'brush' | 'eraser'>('brush');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const isDrawing = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  const showToast = (msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((curr) => (curr === msg ? null : curr));
    }, 2400);
  };

  const persistCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const dataUrl = canvas.toDataURL('image/png');
      localStorage.setItem(PAINT_AUTOSAVE_KEY, dataUrl);
    } catch {
      // Ignore storage quota errors
    }
  };

  // Initialize background and restore last auto-saved artwork
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    try {
      const saved = localStorage.getItem(PAINT_AUTOSAVE_KEY);
      if (saved && saved.startsWith('data:image/')) {
        const img = new Image();
        img.onload = () => {
          const targetCanvas = canvasRef.current;
          const targetCtx = targetCanvas?.getContext('2d');
          if (targetCanvas && targetCtx) {
            targetCtx.drawImage(img, 0, 0, targetCanvas.width, targetCanvas.height);
          }
        };
        img.src = saved;
      }
    } catch {
      // Ignore storage read errors
    }
  }, []);

  const getScaledPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const scaleX = canvas.width / rect.width;
    const scaleY = canvas.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pt = getScaledPoint(e);
    const ctx = canvas.getContext('2d');
    if (!ctx || !pt) return;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore pointer capture errors on synthetic events
    }
    isDrawing.current = true;
    lastPointRef.current = pt;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size;
    ctx.strokeStyle = tool === 'eraser' ? '#090d16' : color;
    ctx.fillStyle = tool === 'eraser' ? '#090d16' : color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, Math.max(1, size / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
  };

  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const pt = getScaledPoint(e);
    const ctx = canvas.getContext('2d');
    if (!ctx || !pt) return;
    const prev = lastPointRef.current || pt;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = size;
    ctx.strokeStyle = tool === 'eraser' ? '#090d16' : color;
    ctx.beginPath();
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPointRef.current = pt;
  };

  const stopDraw = (e?: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing.current) return;
    isDrawing.current = false;
    lastPointRef.current = null;
    if (e) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
    }
    persistCanvas();
  };

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    try {
      localStorage.removeItem(PAINT_AUTOSAVE_KEY);
    } catch {
      // Ignore
    }
    showToast(isJa ? 'キャンバスを消去しました' : 'Canvas cleared');
  };

  const downloadImage = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const filename = `glassium5-canvas-${Date.now()}.png`;
    const finalize = (blobUrl: string, shouldRevoke: boolean) => {
      const link = document.createElement('a');
      link.download = filename;
      link.href = blobUrl;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      if (shouldRevoke) {
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
      }
      const msg = isJa ? `PNG画像を保存しました (${filename})` : `Saved PNG (${filename})`;
      showToast(msg);
      triggerDynamicIsland(isJa ? 'お絵かき保存完了' : 'Canvas Saved', filename, 'Check');
    };

    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => {
        if (!blob) {
          finalize(canvas.toDataURL('image/png'), false);
          return;
        }
        const blobUrl = URL.createObjectURL(blob);
        finalize(blobUrl, true);
      }, 'image/png');
    } else {
      finalize(canvas.toDataURL('image/png'), false);
    }
  };

  const PALETTE = ['#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', '#f43f5e', '#f59e0b', '#10b981', '#ffffff'];

  return (
    <div className="flex h-full w-full flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/[0.08]">
        <div className="flex items-center gap-2">
          {PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => { setColor(c); setTool('brush'); }}
              className={`h-5 w-5 rounded-full transition cursor-pointer ${color === c && tool === 'brush' ? 'scale-125 ring-2 ring-white' : 'opacity-65 hover:opacity-100'}`}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-2 text-white/80">
            <span>{isJa ? `線幅 ${size}px` : `Size ${size}px`}</span>
            <input type="range" min={1} max={32} value={size} onChange={(e) => setSize(Number(e.target.value))} className="w-24 accent-cyan-400" />
          </label>
          <button
            type="button"
            onClick={() => setTool(tool === 'eraser' ? 'brush' : 'eraser')}
            className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${tool === 'eraser' ? 'bg-cyan-500/20 text-cyan-300 font-semibold border border-cyan-400/50' : 'text-white/75 hover:text-white bg-white/[0.06]'}`}
          >
            {isJa ? '消しゴム' : 'Eraser'}
          </button>
          <button
            type="button"
            onClick={clearCanvas}
            className="px-3 py-1.5 rounded-lg bg-white/[0.06] text-white/75 hover:text-white cursor-pointer"
          >
            {isJa ? '消去' : 'Clear'}
          </button>
          <button
            type="button"
            onClick={downloadImage}
            className="px-3.5 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-black font-semibold cursor-pointer"
          >
            {isJa ? 'PNG保存' : 'Save PNG'}
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-200 text-xs font-medium">
          {statusMessage}
        </div>
      )}

      <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden bg-black/30 rounded-xl p-1">
        <canvas
          ref={canvasRef}
          width={760}
          height={420}
          onPointerDown={startDraw}
          onPointerMove={moveDraw}
          onPointerUp={stopDraw}
          onPointerCancel={stopDraw}
          className="cursor-crosshair touch-none max-w-full max-h-full aspect-[760/420] rounded-lg border border-white/10"
        />
      </div>
      <div className="text-[11px] text-white/45 flex items-center justify-between">
        <span>{isJa ? '描画内容は自動で端末に保存されます' : 'Artwork is auto-saved locally'}</span>
        <span>760 × 420 px</span>
      </div>
    </div>
  );
}

export function ColorPickerView() {
  const { language } = useOS();
  const isJa = language === 'ja';
  const [r, setR] = useState(6);
  const [g, setG] = useState(182);
  const [b, setB] = useState(212);
  const [copied, setCopied] = useState(false);

  const hex = `#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase()}`;

  return (
    <div className="flex flex-col gap-6 py-2">
      <div className="flex items-center gap-6 pb-5 border-b border-white/[0.08]">
        <div className="h-24 w-24 shrink-0" style={{ backgroundColor: hex }} />
        <div className="space-y-1.5">
          <div className="text-2xl font-mono font-bold">{hex}</div>
          <div className="text-xs font-mono text-white/60">RGB({r}, {g}, {b})</div>
          <button
            onClick={() => { navigator.clipboard?.writeText(hex); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
            className="mt-1 px-4 py-1.5 bg-cyan-500 text-black text-xs font-semibold"
          >
            {copied ? (isJa ? 'コピー完了' : 'Copied') : (isJa ? 'HEXをコピー' : 'Copy HEX')}
          </button>
        </div>
      </div>

      <div className="space-y-5">
        {[
          { label: isJa ? '赤' : 'Red', val: r, set: setR, color: 'accent-rose-500' },
          { label: isJa ? '緑' : 'Green', val: g, set: setG, color: 'accent-emerald-500' },
          { label: isJa ? '青' : 'Blue', val: b, set: setB, color: 'accent-sky-500' },
        ].map((ch) => (
          <div key={ch.label} className="space-y-1.5">
            <div className="flex justify-between text-xs">
              <span className="text-white/70">{ch.label}</span>
              <span className="font-mono">{ch.val}</span>
            </div>
            <input type="range" min={0} max={255} value={ch.val} onChange={(e) => ch.set(Number(e.target.value))} className={`w-full ${ch.color}`} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function QRCodeView() {
  const { language, triggerDynamicIsland } = useOS();
  const isJa = language === 'ja';
  const [text, setText] = useState('https://glassium.os');
  const [eccLevel, setEccLevel] = useState<'L' | 'M' | 'Q' | 'H'>('M');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrError, setQrError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const trimmed = text.trim();
    if (!trimmed) {
      setQrDataUrl('');
      setQrError(null);
      return;
    }

    QRCode.toDataURL(trimmed, {
      width: 240,
      margin: 2,
      errorCorrectionLevel: eccLevel,
      color: {
        dark: '#020617',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (!cancelled) {
          setQrDataUrl(url);
          setQrError(null);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setQrDataUrl('');
          setQrError(
            err instanceof Error
              ? err.message
              : isJa
              ? 'QRコードを生成できませんでした（文字数が多すぎる可能性があります）。'
              : 'Failed to generate QR code (input may be too long).'
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [text, eccLevel, isJa]);

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const filename = `glassium-qr-${Date.now()}.png`;
    fetch(qrDataUrl)
      .then((r) => r.blob())
      .then((blob) => {
        const blobUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
        const msg = isJa ? `QRコードを保存しました (${filename})` : `Saved QR PNG (${filename})`;
        setSavedNotice(msg);
        window.setTimeout(() => setSavedNotice((curr) => (curr === msg ? null : curr)), 2400);
        triggerDynamicIsland(isJa ? 'QRコード保存完了' : 'QR Saved', filename, 'Check');
      })
      .catch(() => {
        const a = document.createElement('a');
        a.href = qrDataUrl;
        a.download = filename;
        a.click();
      });
  };

  return (
    <div className="flex flex-col items-center justify-center py-5 gap-5">
      <div className="w-full max-w-md space-y-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={isJa ? 'URL またはテキストを入力' : 'Enter URL or text'}
          className="w-full bg-white/[0.06] rounded-xl border border-white/15 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
        />
        <div className="flex items-center justify-between text-xs text-white/70">
          <span>{isJa ? '誤り訂正レベル' : 'Error Correction'}</span>
          <div className="flex items-center gap-1">
            {(['L', 'M', 'Q', 'H'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setEccLevel(lvl)}
                className={`px-2 py-0.5 rounded-md font-mono font-bold transition cursor-pointer ${
                  eccLevel === lvl
                    ? 'bg-cyan-500 text-slate-950'
                    : 'bg-white/10 text-white/75 hover:bg-white/15'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>
      </div>

      {qrError ? (
        <div className="px-4 py-3 rounded-xl bg-rose-500/15 border border-rose-400/35 text-rose-200 text-xs max-w-md text-center">
          {qrError}
        </div>
      ) : qrDataUrl ? (
        <div className="p-3 rounded-2xl bg-white shadow-xl">
          <img
            src={qrDataUrl}
            alt={isJa ? '生成されたQRコード' : 'Generated QR code'}
            className="w-56 h-56 block"
          />
        </div>
      ) : (
        <div className="w-56 h-56 rounded-2xl border border-dashed border-white/20 flex items-center justify-center text-xs text-white/50 text-center px-4">
          {isJa ? '文字またはURLを入力するとQRコードを生成します' : 'Enter text or URL to generate a scannable QR code'}
        </div>
      )}

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleDownloadQr}
          disabled={!qrDataUrl}
          className="px-4 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:opacity-40 text-slate-950 text-xs font-bold cursor-pointer"
        >
          {isJa ? 'PNG保存' : 'Download PNG'}
        </button>
      </div>

      {savedNotice && (
        <div className="text-xs text-emerald-300 font-medium">{savedNotice}</div>
      )}
      <div className="text-xs text-white/55 font-mono truncate max-w-md">{text.trim() || '—'}</div>
    </div>
  );
}

export function PomodoroView() {
  const { language } = useOS();
  const isJa = language === 'ja';
  const [mode, setMode] = useState<'work' | 'short' | 'long'>('work');
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const [sessions, setSessions] = useState(0);
  const [task, setTask] = useState(() => (language === 'ja' ? '現在の集中タスク' : 'Current Focus Task'));

  const durations = { work: 25 * 60, short: 5 * 60, long: 15 * 60 };

  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          setRunning(false);
          if (mode === 'work') setSessions((n) => n + 1);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [running, mode]);

  const switchMode = (m: 'work' | 'short' | 'long') => {
    setRunning(false);
    setMode(m);
    setSecondsLeft(durations[m]);
  };

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="flex flex-col items-center justify-center py-8 gap-6">
      <div className="flex gap-6 border-b border-white/10 pb-2">
        {[
          { id: 'work', label: isJa ? '集中 25分' : 'Focus 25m' },
          { id: 'short', label: isJa ? '小休憩 5分' : 'Short Break 5m' },
          { id: 'long', label: isJa ? '長休憩 15分' : 'Long Break 15m' },
        ].map((item) => (
          <button
            key={item.id}
            onClick={() => switchMode(item.id as 'work' | 'short' | 'long')}
            className={`pb-1 text-xs font-medium transition ${
              mode === item.id ? 'text-cyan-400 border-b-2 border-cyan-400 font-bold' : 'text-white/60 hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="text-7xl font-light font-mono tracking-tight text-cyan-400 tabular-nums">
        {mins}:{secs}
      </div>

      <input
        value={task}
        onChange={(e) => setTask(e.target.value)}
        className="bg-transparent border-b border-white/15 px-3 py-1.5 text-center text-sm text-white/90 outline-none focus:border-cyan-400 w-72"
      />

      <div className="flex gap-4">
        <button
          onClick={() => setRunning(!running)}
          className="px-6 py-2 bg-cyan-500 text-black font-semibold text-xs hover:brightness-110 transition"
        >
          {running ? (isJa ? '一時停止' : 'Pause') : (isJa ? '開始' : 'Start')}
        </button>
        <button
          onClick={() => { setRunning(false); setSecondsLeft(durations[mode]); }}
          className="px-4 py-2 text-white/70 hover:text-white text-xs transition"
        >
          {isJa ? 'リセット' : 'Reset'}
        </button>
      </div>

      <div className="text-xs text-white/50">{isJa ? '完了サイクル数:' : 'Completed sessions:'} <span className="text-cyan-400 font-mono font-bold">{sessions}</span></div>
    </div>
  );
}

export function UnitConverterView() {
  const { language } = useOS();
  const isJa = language === 'ja';
  const [cat, setCat] = useState<'length' | 'weight' | 'temp' | 'data'>('length');
  const [val, setVal] = useState('1');
  const num = parseFloat(val) || 0;

  const results = useMemo(() => {
    if (cat === 'length') {
      return [
        { label: isJa ? 'メートル' : 'Meters (m)', value: `${num.toFixed(4)} m` },
        { label: isJa ? 'キロメートル' : 'Kilometers (km)', value: `${(num / 1000).toFixed(6)} km` },
        { label: isJa ? 'センチメートル' : 'Centimeters (cm)', value: `${(num * 100).toFixed(2)} cm` },
        { label: isJa ? 'インチ' : 'Inches (in)', value: `${(num * 39.3701).toFixed(3)} in` },
        { label: isJa ? 'フィート' : 'Feet (ft)', value: `${(num * 3.28084).toFixed(3)} ft` },
      ];
    }
    if (cat === 'weight') {
      return [
        { label: isJa ? 'キログラム' : 'Kilograms (kg)', value: `${num.toFixed(3)} kg` },
        { label: isJa ? 'グラム' : 'Grams (g)', value: `${(num * 1000).toFixed(1)} g` },
        { label: isJa ? 'ポンド' : 'Pounds (lb)', value: `${(num * 2.20462).toFixed(3)} lb` },
        { label: isJa ? 'オンス' : 'Ounces (oz)', value: `${(num * 35.274).toFixed(2)} oz` },
      ];
    }
    if (cat === 'temp') {
      return [
        { label: isJa ? '摂氏' : 'Celsius', value: `${num.toFixed(2)} °C` },
        { label: isJa ? '華氏' : 'Fahrenheit', value: `${((num * 9) / 5 + 32).toFixed(2)} °F` },
        { label: isJa ? '絶対温度' : 'Kelvin', value: `${(num + 273.15).toFixed(2)} K` },
      ];
    }
    return [
      { label: isJa ? 'メガバイト' : 'Megabytes', value: `${num.toFixed(2)} MB` },
      { label: isJa ? 'キロバイト' : 'Kilobytes', value: `${(num * 1024).toFixed(0)} KB` },
      { label: isJa ? 'ギガバイト' : 'Gigabytes', value: `${(num / 1024).toFixed(4)} GB` },
      { label: isJa ? 'テラバイト' : 'Terabytes', value: `${(num / (1024 * 1024)).toFixed(6)} TB` },
    ];
  }, [cat, num, isJa]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex gap-5 border-b border-white/10 pb-2.5">
        {[
          { id: 'length', label: isJa ? '長さ' : 'Length' },
          { id: 'weight', label: isJa ? '重さ' : 'Weight' },
          { id: 'temp', label: isJa ? '温度' : 'Temperature' },
          { id: 'data', label: isJa ? 'データ容量' : 'Data' },
        ].map((c) => (
          <button
            key={c.id}
            onClick={() => setCat(c.id as typeof cat)}
            className={`text-xs pb-1 transition ${cat === c.id ? 'text-cyan-400 border-b-2 border-cyan-400 font-bold' : 'text-white/60 hover:text-white'}`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div>
        <label className="text-xs text-white/50 block mb-1">{isJa ? '基準値' : 'Base Value'}</label>
        <input
          type="number"
          value={val}
          onChange={(e) => setVal(e.target.value)}
          className="w-full bg-transparent border-b border-white/20 py-2 text-xl font-mono text-white outline-none focus:border-cyan-400"
        />
      </div>

      <div className="divide-y divide-white/[0.08]">
        {results.map((r) => (
          <div key={r.label} className="flex items-center justify-between py-3">
            <span className="text-xs text-white/70">{r.label}</span>
            <span className="text-sm font-mono font-bold text-cyan-400">{r.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function BmiView() {
  const { language } = useOS();
  const isJa = language === 'ja';
  const [height, setHeight] = useState(170);
  const [weight, setWeight] = useState(62);
  const hMeters = height / 100;
  const bmi = weight / (hMeters * hMeters);
  const ideal = 22 * hMeters * hMeters;

  return (
    <div className="flex flex-col gap-6 py-2">
      <div className="space-y-4">
        <div>
          <div className="flex justify-between text-xs mb-1"><span>{isJa ? '身長' : 'Height'}</span><span className="font-mono text-cyan-400">{height} cm</span></div>
          <input type="range" min={130} max={210} value={height} onChange={(e) => setHeight(Number(e.target.value))} className="w-full accent-cyan-400" />
        </div>
        <div>
          <div className="flex justify-between text-xs mb-1"><span>{isJa ? '体重' : 'Weight'}</span><span className="font-mono text-cyan-400">{weight} kg</span></div>
          <input type="range" min={35} max={140} value={weight} onChange={(e) => setWeight(Number(e.target.value))} className="w-full accent-cyan-400" />
        </div>
      </div>
      <div className="divide-y divide-white/[0.08] border-t border-white/[0.08]">
        <div className="flex items-center justify-between py-4">
          <div>
            <div className="text-xs text-white/60">{isJa ? 'BMI 指数' : 'BMI Index'}</div>
            <div className="text-[11px] text-white/40">{bmi < 18.5 ? (isJa ? '低体重' : 'Underweight') : bmi < 25 ? (isJa ? '普通体重' : 'Normal') : (isJa ? '肥満傾向' : 'Overweight')}</div>
          </div>
          <div className="text-2xl font-mono font-bold text-cyan-400">{bmi.toFixed(1)}</div>
        </div>
        <div className="flex items-center justify-between py-4">
          <div className="text-xs text-white/60">{isJa ? '標準体重' : 'Ideal Weight'}</div>
          <div className="text-2xl font-mono font-bold text-emerald-400">{ideal.toFixed(1)} kg</div>
        </div>
      </div>
    </div>
  );
}

export function ExpenseView() {
  const { language } = useOS();
  const isJa = language === 'ja';
  const [records, setRecords] = useState([
    { id: '1', title: language === 'ja' ? '昼食' : 'Lunch', amount: -1200 },
    { id: '2', title: language === 'ja' ? '書籍購入' : 'Books', amount: -3400 },
    { id: '3', title: language === 'ja' ? '売上入金' : 'Income', amount: 45000 },
  ]);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');

  const add = () => {
    const n = Number(amount);
    if (!title.trim() || !n) return;
    setRecords((prev) => [{ id: String(Date.now()), title: title.trim(), amount: n }, ...prev]);
    setTitle('');
    setAmount('');
  };

  const total = records.reduce((acc, r) => acc + r.amount, 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-baseline justify-between pb-3 border-b border-white/[0.08]">
        <span className="text-xs text-white/60">{isJa ? '収支合計' : 'Total Balance'}</span>
        <span className={`text-2xl font-mono font-bold ${total >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
          ¥{total.toLocaleString()}
        </span>
      </div>
      <div className="flex gap-3">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={isJa ? '項目名' : 'Item'} className="flex-1 bg-transparent border-b border-white/20 py-1.5 text-xs outline-none" />
        <input value={amount} onChange={(e) => setAmount(e.target.value)} type="number" placeholder={isJa ? '金額 (支出はマイナス)' : 'Amount (negative for expense)'} className="w-40 bg-transparent border-b border-white/20 py-1.5 text-xs outline-none" />
        <button onClick={add} className="px-4 py-1.5 bg-cyan-500 text-black text-xs font-semibold">{isJa ? '追加' : 'Add'}</button>
      </div>
      <div className="divide-y divide-white/[0.08]">
        {records.map((r) => (
          <div key={r.id} className="flex justify-between py-3 text-xs">
            <span>{r.title}</span>
            <span className={`font-mono font-bold ${r.amount >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
              {r.amount >= 0 ? `+¥${r.amount.toLocaleString()}` : `-¥${Math.abs(r.amount).toLocaleString()}`}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function KanbanView() {
  const { language } = useOS();
  const isJa = language === 'ja';
  const [items, setItems] = useState<{ id: string; text: string; col: 'todo' | 'doing' | 'done' }[]>([
    { id: '1', text: language === 'ja' ? 'UIレイアウト確認' : 'Review UI layout', col: 'todo' },
    { id: '2', text: language === 'ja' ? 'AI統合モジュール検証' : 'Verify AI integration module', col: 'doing' },
    { id: '3', text: language === 'ja' ? '表示言語の反映' : 'Apply language settings', col: 'done' },
  ]);
  const [newText, setNewText] = useState('');
  const [aiLoading, setAiLoading] = useState(false);

  const addCard = () => {
    if (!newText.trim()) return;
    setItems((prev) => [...prev, { id: String(Date.now()), text: newText.trim(), col: 'todo' }]);
    setNewText('');
  };

  const askAiBreakdown = async () => {
    if (!newText.trim() || aiLoading) return;
    setAiLoading(true);
    try {
      const res = await requestAIChat({
        message: isJa
          ? `目標「${newText}」を実行するための具体的な短いタスクを3つ、改行区切りで出力してください。余計な説明は省いてください。`
          : `Output 3 short actionable tasks to achieve the goal "${newText}", one per line without extra commentary.`,
      });
      const lines = res.reply
        .split('\n')
        .map((l) => l.replace(/^[・\-*\d.]+\s*/, '').trim())
        .filter((l) => l.length > 1)
        .slice(0, 3);
      if (lines.length > 0) {
        setItems((prev) => [
          ...prev,
          ...lines.map((t, i) => ({ id: `${Date.now()}-${i}`, text: t, col: 'todo' as const })),
        ]);
        setNewText('');
      }
    } finally {
      setAiLoading(false);
    }
  };

  const moveCard = (id: string, col: 'todo' | 'doing' | 'done') => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, col } : it)));
  };

  const cols: { key: 'todo' | 'doing' | 'done'; title: string }[] = [
    { key: 'todo', title: isJa ? '未着手' : 'To Do' },
    { key: 'doing', title: isJa ? '進行中' : 'In Progress' },
    { key: 'done', title: isJa ? '完了' : 'Done' },
  ];

  return (
    <div className="flex h-full w-full flex-col gap-5">
      <div className="flex gap-3 items-center pb-3 border-b border-white/[0.08]">
        <input
          value={newText}
          onChange={(e) => setNewText(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && addCard()}
          placeholder={isJa ? 'タスクまたは目標を入力...' : 'Enter a task or goal...'}
          className="flex-1 bg-transparent border-b border-white/20 py-1.5 text-xs outline-none focus:border-cyan-400"
        />
        <button onClick={addCard} className="px-4 py-1.5 bg-cyan-500 text-black text-xs font-semibold">{isJa ? '追加' : 'Add'}</button>
        <button onClick={askAiBreakdown} disabled={aiLoading} className="px-3 py-1.5 text-cyan-400 hover:text-cyan-300 text-xs font-medium">
          {aiLoading ? (isJa ? 'AI分解中...' : 'Splitting...') : (isJa ? 'AIでサブタスク分解' : 'Split with AI')}
        </button>
      </div>
      <div className="grid grid-cols-3 divide-x divide-white/[0.08] flex-1 min-h-0">
        {cols.map((c) => (
          <div key={c.key} className="px-4 flex flex-col gap-2 overflow-y-auto">
            <div className="text-xs font-bold text-cyan-400 pb-2 border-b border-white/[0.08]">{c.title}</div>
            <div className="divide-y divide-white/[0.06]">
              {items.filter((i) => i.col === c.key).map((card) => (
                <div key={card.id} className="py-3 text-xs space-y-2">
                  <div>{card.text}</div>
                  <div className="flex gap-3 text-[11px] text-white/50">
                    {c.key !== 'todo' && <button onClick={() => moveCard(card.id, 'todo')} className="hover:text-white">{isJa ? '未着手へ' : 'To Do'}</button>}
                    {c.key !== 'doing' && <button onClick={() => moveCard(card.id, 'doing')} className="hover:text-cyan-400">{isJa ? '進行中へ' : 'In Progress'}</button>}
                    {c.key !== 'done' && <button onClick={() => moveCard(card.id, 'done')} className="hover:text-emerald-400">{isJa ? '完了へ' : 'Done'}</button>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function HabitView() {
  const { language } = useOS();
  const isJa = language === 'ja';
  const days = isJa ? ['月', '火', '水', '木', '金', '土', '日'] : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const [habits, setHabits] = useState([
    { name: language === 'ja' ? '運動・ストレッチ' : 'Exercise & Stretch', checks: [true, true, false, true, true, false, false] },
    { name: language === 'ja' ? '技術学習 1時間' : '1h Study', checks: [true, true, true, true, false, true, false] },
    { name: language === 'ja' ? '読書' : 'Reading', checks: [false, true, true, false, true, true, true] },
    { name: language === 'ja' ? '水分補給 2L' : 'Drink 2L Water', checks: [true, true, true, true, true, true, false] },
  ]);

  const toggle = (hIdx: number, dIdx: number) => {
    setHabits((prev) =>
      prev.map((h, i) =>
        i === hIdx ? { ...h, checks: h.checks.map((c, j) => (j === dIdx ? !c : c)) } : h
      )
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <table className="w-full text-left text-xs border-collapse">
        <thead>
          <tr className="border-b border-white/10 text-white/60">
            <th className="py-2.5">{isJa ? '項目' : 'Habit'}</th>
            {days.map((d) => <th key={d} className="py-2.5 text-center">{d}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.08]">
          {habits.map((h, hIdx) => (
            <tr key={h.name}>
              <td className="py-3.5 font-medium">{h.name}</td>
              {h.checks.map((c, dIdx) => (
                <td key={dIdx} className="py-3.5 text-center">
                  <button
                    onClick={() => toggle(hIdx, dIdx)}
                    className={`w-6 h-6 transition ${c ? 'text-cyan-400 font-bold' : 'text-white/20 hover:text-white/50'}`}
                  >
                    {c ? '●' : '○'}
                  </button>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function WhiteboardView() {
  const { language } = useOS();
  const isJa = language === 'ja';
  const [notes, setNotes] = useState([
    { id: '1', text: language === 'ja' ? 'UIの余白と直線のバランスを調整する' : 'Refine UI spacing and alignment' },
    { id: '2', text: language === 'ja' ? 'キーボードショートカット一覧を整備する' : 'Organize keyboard shortcuts list' },
  ]);
  const [input, setInput] = useState('');

  const add = () => {
    if (!input.trim()) return;
    setNotes((prev) => [...prev, { id: String(Date.now()), text: input.trim() }]);
    setInput('');
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-3 pb-3 border-b border-white/[0.08]">
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder={isJa ? 'メモを入力...' : 'Enter a note...'} className="flex-1 bg-transparent border-b border-white/20 py-1.5 text-xs outline-none" />
        <button onClick={add} className="px-4 py-1.5 bg-cyan-500 text-black text-xs font-semibold">{isJa ? '追加' : 'Add'}</button>
      </div>
      <div className="divide-y divide-white/[0.08]">
        {notes.map((n) => (
          <div key={n.id} className="py-3.5 flex items-center justify-between gap-4">
            <span className="text-xs leading-relaxed">{n.text}</span>
            <button onClick={() => setNotes((prev) => prev.filter((x) => x.id !== n.id))} className="text-xs text-white/40 hover:text-rose-400">{isJa ? '削除' : 'Delete'}</button>
          </div>
        ))}
      </div>
    </div>
  );
}

export function JsonFormatView() {
  const { language } = useOS();
  const isJa = language === 'ja';
  const [input, setInput] = useState('{"os":"GlassiumOS","version":5.0,"edition":"Minimal"}');
  const [error, setError] = useState<string | null>(null);

  const format = (spaces: number) => {
    try {
      const parsed = JSON.parse(input);
      setInput(JSON.stringify(parsed, null, spaces));
      setError(null);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : (isJa ? '構文エラー' : 'Syntax error'));
    }
  };

  return (
    <div className="flex h-full w-full flex-col gap-3">
      <div className="flex items-center justify-between pb-2.5 border-b border-white/[0.08]">
        <div className="flex gap-4">
          <button onClick={() => format(2)} className="px-3.5 py-1 bg-cyan-500 text-black text-xs font-semibold">{isJa ? '整形 (2スペース)' : 'Format (2 spaces)'}</button>
          <button onClick={() => format(0)} className="px-3 py-1 text-white/70 hover:text-white text-xs">{isJa ? '1行化' : 'Minify'}</button>
        </div>
        {error ? <span className="text-xs text-rose-400">{error}</span> : <span className="text-xs text-emerald-400">{isJa ? '有効なJSON' : 'Valid JSON'}</span>}
      </div>
      <textarea
        value={input}
        onChange={(e) => setInput(e.target.value)}
        className="flex-1 w-full bg-transparent p-2 font-mono text-xs text-cyan-100 outline-none resize-none"
      />
    </div>
  );
}

export function RegexView() {
  const { language } = useOS();
  const isJa = language === 'ja';
  const [pattern, setPattern] = useState('\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}\\b');
  const [flags, setFlags] = useState('g');
  const [sample, setSample] = useState(() => (language === 'ja' ? '連絡先: info@glassium.os または dev@example.com' : 'Contact: info@glassium.os or dev@example.com'));

  const matches = useMemo(() => {
    try {
      const re = new RegExp(pattern, flags);
      return Array.from(sample.matchAll(re)).map((m) => m[0]);
    } catch {
      return [];
    }
  }, [pattern, flags, sample]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-3 pb-2 border-b border-white/[0.08]">
        <input
          value={pattern}
          onChange={(e) => setPattern(e.target.value)}
          placeholder={isJa ? '正規表現パターン' : 'Regex pattern'}
          className="flex-1 bg-transparent border-b border-white/20 py-1.5 font-mono text-xs text-cyan-300 outline-none"
        />
        <input
          value={flags}
          onChange={(e) => setFlags(e.target.value)}
          placeholder="g, i"
          className="w-16 bg-transparent border-b border-white/20 py-1.5 font-mono text-xs text-center outline-none"
        />
      </div>
      <textarea
        value={sample}
        onChange={(e) => setSample(e.target.value)}
        rows={4}
        className="w-full bg-transparent border-b border-white/[0.08] py-2 text-xs font-mono outline-none"
      />
      <div className="space-y-1">
        <div className="text-xs text-white/50">{isJa ? `一致結果 (${matches.length}件)` : `Matches (${matches.length})`}</div>
        <div className="divide-y divide-white/[0.06] font-mono text-xs text-cyan-400">
          {matches.map((m, i) => <div key={i} className="py-1.5">{m}</div>)}
        </div>
      </div>
    </div>
  );
}

export function Base64MorseView() {
  const { language } = useOS();
  const isJa = language === 'ja';
  const [raw, setRaw] = useState('GlassiumOS 6');
  const encodedB64 = useMemo(() => {
    try {
      return btoa(unescape(encodeURIComponent(raw)));
    } catch {
      return '';
    }
  }, [raw]);

  const MORSE: Record<string, string> = {
    A: '.-', B: '-...', C: '-.-.', D: '-..', E: '.', F: '..-.', G: '--.', H: '....',
    I: '..', J: '.---', K: '-.-', L: '.-..', M: '--', N: '-.', O: '---', P: '.--.',
    Q: '--.-', R: '.-.', S: '...', T: '-', U: '..-', V: '...-', W: '.--', X: '-..-',
    Y: '-.--', Z: '--..', '0': '-----', '1': '.----', '2': '..---', '3': '...--',
    '4': '....-', '5': '.....', '6': '-....', '7': '--...', '8': '---..', '9': '----.', ' ': '/',
  };
  const morse = raw.toUpperCase().split('').map((c) => MORSE[c] || '').join(' ');

  return (
    <div className="flex flex-col divide-y divide-white/[0.08]">
      <div className="pb-4">
        <div className="text-xs text-white/50 mb-1.5">{isJa ? '入力テキスト' : 'Input Text'}</div>
        <input value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full bg-transparent border-b border-white/20 py-1.5 text-xs font-mono outline-none" />
      </div>
      <div className="py-4">
        <div className="text-xs text-white/50 mb-1">Base64</div>
        <div className="font-mono text-xs text-cyan-400 break-all select-all">{encodedB64}</div>
      </div>
      <div className="py-4">
        <div className="text-xs text-white/50 mb-1">{isJa ? 'URL エンコード' : 'URL Encoded'}</div>
        <div className="font-mono text-xs text-emerald-400 break-all select-all">{encodeURIComponent(raw)}</div>
      </div>
      <div className="pt-4">
        <div className="text-xs text-white/50 mb-1">{isJa ? 'モールス符号' : 'Morse Code'}</div>
        <div className="font-mono text-sm tracking-widest text-amber-300 break-all">{morse || '-'}</div>
      </div>
    </div>
  );
}

export function PassGenView() {
  const { language } = useOS();
  const isJa = language === 'ja';
  const [length, setLength] = useState(16);
  const [useUpper, setUseUpper] = useState(true);
  const [useNumbers, setUseNumbers] = useState(true);
  const [useSymbols, setUseSymbols] = useState(true);
  const [copied, setCopied] = useState(false);

  const password = useMemo(() => {
    let chars = 'abcdefghijklmnopqrstuvwxyz';
    if (useUpper) chars += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    if (useNumbers) chars += '0123456789';
    if (useSymbols) chars += '!@#$%^&*()_+-=';
    let out = '';
    for (let i = 0; i < length; i++) {
      out += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return out;
  }, [length, useUpper, useNumbers, useSymbols]);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between pb-4 border-b border-white/[0.08]">
        <span className="font-mono text-base text-cyan-400 break-all select-all">{password}</span>
        <button
          onClick={() => { navigator.clipboard?.writeText(password); setCopied(true); setTimeout(() => setCopied(false), 1500); }}
          className="px-4 py-1.5 bg-cyan-500 text-black text-xs font-semibold shrink-0"
        >
          {copied ? (isJa ? 'コピー完了' : 'Copied') : (isJa ? 'コピー' : 'Copy')}
        </button>
      </div>
      <div className="divide-y divide-white/[0.08] text-xs">
        <div className="py-3">
          <div className="flex justify-between mb-1.5"><span>{isJa ? '文字数' : 'Length'}</span><span className="font-mono text-cyan-400">{length}</span></div>
          <input type="range" min={8} max={48} value={length} onChange={(e) => setLength(Number(e.target.value))} className="w-full accent-cyan-400" />
        </div>
        <label className="flex items-center justify-between py-3"><span>{isJa ? '大文字 A-Z' : 'Uppercase A-Z'}</span><input type="checkbox" checked={useUpper} onChange={(e) => setUseUpper(e.target.checked)} className="accent-cyan-400" /></label>
        <label className="flex items-center justify-between py-3"><span>{isJa ? '数字 0-9' : 'Numbers 0-9'}</span><input type="checkbox" checked={useNumbers} onChange={(e) => setUseNumbers(e.target.checked)} className="accent-cyan-400" /></label>
        <label className="flex items-center justify-between py-3"><span>{isJa ? '記号 !@#$' : 'Symbols !@#$'}</span><input type="checkbox" checked={useSymbols} onChange={(e) => setUseSymbols(e.target.checked)} className="accent-cyan-400" /></label>
      </div>
    </div>
  );
}

export function WordCountDiffView() {
  const { language } = useOS();
  const isJa = language === 'ja';
  const [text, setText] = useState(() => (language === 'ja' ? 'GlassiumOS 6 は、十分な余白とシンプルな直線で構成されたインターフェースです。' : 'GlassiumOS 6 features generous spacing and clean geometric lines.'));
  const [compareText, setCompareText] = useState(() => (language === 'ja' ? 'GlassiumOS 6 は、余白と直線のみを用いた明快なインターフェースです。' : 'GlassiumOS 6 offers crisp lines and minimal spacing.'));
  const [showDiff, setShowDiff] = useState(false);

  const chars = text.length;
  const noSpace = text.replace(/\s+/g, '').length;
  const words = text.trim() ? text.trim().split(/\s+/).length : 0;
  const lines = text ? text.split('\n').length : 0;

  return (
    <div className="flex h-full w-full flex-col gap-4">
      <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
        <div className="flex gap-6 text-xs">
          <span>{isJa ? '文字数:' : 'Chars:'} <strong className="font-mono text-cyan-400">{chars}</strong></span>
          <span>{isJa ? '空白除外:' : 'No spaces:'} <strong className="font-mono text-cyan-400">{noSpace}</strong></span>
          <span>{isJa ? '単語数:' : 'Words:'} <strong className="font-mono text-cyan-400">{words}</strong></span>
          <span>{isJa ? '行数:' : 'Lines:'} <strong className="font-mono text-cyan-400">{lines}</strong></span>
        </div>
        <button onClick={() => setShowDiff(!showDiff)} className="text-xs text-cyan-400 hover:underline">
          {showDiff ? (isJa ? '文字数解析へ戻る' : 'Back to Counter') : (isJa ? 'テキスト差分比較を表示' : 'Compare Text Diff')}
        </button>
      </div>

      {!showDiff ? (
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={isJa ? '解析するテキストを入力...' : 'Enter text to analyze...'}
          className="flex-1 bg-transparent py-2 text-xs leading-relaxed outline-none resize-none"
        />
      ) : (
        <div className="flex-1 flex flex-col gap-4 overflow-y-auto">
          <div className="grid grid-cols-2 gap-4 border-b border-white/[0.08] pb-3">
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} className="bg-transparent text-xs font-mono outline-none" placeholder={isJa ? '元のテキスト' : 'Original text'} />
            <textarea value={compareText} onChange={(e) => setCompareText(e.target.value)} rows={4} className="bg-transparent text-xs font-mono outline-none" placeholder={isJa ? '比較するテキスト' : 'Comparison text'} />
          </div>
          <div className="divide-y divide-white/[0.06] font-mono text-xs">
            {Array.from({ length: Math.max(text.split('\n').length, compareText.split('\n').length) }).map((_, i) => {
              const l = text.split('\n')[i] ?? '';
              const r = compareText.split('\n')[i] ?? '';
              return (
                <div key={i} className={`py-1.5 ${l === r ? 'text-white/50' : 'text-cyan-400'}`}>
                  {l === r ? `  ${l}` : `- ${l}  →  + ${r}`}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function DrumPadTunerView() {
  const { language } = useOS();
  const isJa = language === 'ja';
  const [freq, setFreq] = useState(440);
  const [wave, setWave] = useState<OscillatorType>('sine');
  const [playing, setPlaying] = useState(false);
  const oscRef = useRef<OscillatorNode | null>(null);

  const pads = [
    { name: 'Kick', freq: 65, type: 'sine' as OscillatorType },
    { name: 'Snare', freq: 220, type: 'triangle' as OscillatorType },
    { name: 'Hi-Hat', freq: 880, type: 'square' as OscillatorType },
    { name: 'Clap', freq: 320, type: 'sawtooth' as OscillatorType },
    { name: 'Low Tom', freq: 110, type: 'sine' as OscillatorType },
    { name: 'Mid Tom', freq: 165, type: 'sine' as OscillatorType },
    { name: 'Rim', freq: 520, type: 'triangle' as OscillatorType },
    { name: 'Bell', freq: 587, type: 'square' as OscillatorType },
    { name: 'Sub', freq: 48, type: 'sine' as OscillatorType },
  ];

  const triggerPad = (f: number, t: OscillatorType) => {
    try {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = t;
      osc.frequency.setValueAtTime(f, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(20, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.35, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.19);
    } catch {
      // ignore
    }
  };

  const toggleTone = () => {
    if (playing) {
      oscRef.current?.stop();
      oscRef.current = null;
      setPlaying(false);
    } else {
      const ctx = new AudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.value = freq;
      gain.gain.value = 0.15;
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      oscRef.current = osc;
      setPlaying(true);
    }
  };

  useEffect(() => {
    if (oscRef.current) {
      oscRef.current.frequency.value = freq;
      oscRef.current.type = wave;
    }
  }, [freq, wave]);

  useEffect(() => () => { oscRef.current?.stop(); }, []);

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-8 py-4 divide-y md:divide-y-0 md:divide-x divide-white/[0.08]">
      <div className="space-y-3">
        <div className="text-xs font-bold text-cyan-400">{isJa ? '808 ドラムパッド' : '808 Drum Pad'}</div>
        <div className="grid grid-cols-3 gap-2">
          {pads.map((p) => (
            <button
              key={p.name}
              onClick={() => triggerPad(p.freq, p.type)}
              className="h-20 bg-white/[0.04] hover:bg-cyan-500/20 active:scale-95 transition flex flex-col items-center justify-center"
            >
              <span className="text-xs font-semibold">{p.name}</span>
              <span className="text-[10px] font-mono text-white/40">{p.freq}Hz</span>
            </button>
          ))}
        </div>
      </div>

      <div className="md:pl-8 flex flex-col justify-center gap-5">
        <div className="text-xs font-bold text-cyan-400">{isJa ? '周波数ジェネレーター' : 'Tone Generator'}</div>
        <div className="text-4xl font-mono font-bold">{freq} Hz</div>
        <input type="range" min={80} max={1200} value={freq} onChange={(e) => setFreq(Number(e.target.value))} className="w-full accent-cyan-400" />
        <div className="flex gap-3">
          {(['sine', 'square', 'triangle', 'sawtooth'] as OscillatorType[]).map((w) => (
            <button key={w} onClick={() => setWave(w)} className={`text-xs pb-1 ${wave === w ? 'text-cyan-400 border-b-2 border-cyan-400 font-bold' : 'text-white/50'}`}>{w}</button>
          ))}
        </div>
        <button onClick={toggleTone} className={`w-fit px-5 py-2 text-xs font-semibold ${playing ? 'bg-rose-500 text-white' : 'bg-cyan-500 text-black'}`}>
          {playing ? (isJa ? '発振停止' : 'Stop Tone') : (isJa ? '発振開始' : 'Start Tone')}
        </button>
      </div>
    </div>
  );
}

export function PuzzleGamesView({ initialGame = 'minesweeper' }: { initialGame?: string }) {
  const { language } = useOS();
  const isJa = language === 'ja';
  const [tab, setTab] = useState<'minesweeper' | 'tictactoe' | 'memory' | 'typing' | 'sudoku'>(
    (['minesweeper', 'tictactoe', 'memory', 'typing', 'sudoku'].includes(initialGame) ? initialGame : 'minesweeper') as 'minesweeper'
  );

  // Minesweeper state
  const SIZE = 8;
  const MINES = 8;
  const createBoard = () => {
    const b = Array.from({ length: SIZE * SIZE }, () => ({ mine: false, open: false, count: 0 }));
    let placed = 0;
    while (placed < MINES) {
      const idx = Math.floor(Math.random() * b.length);
      if (!b[idx].mine) { b[idx].mine = true; placed++; }
    }
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        let count = 0;
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = r + dr, nc = c + dc;
            if (nr >= 0 && nr < SIZE && nc >= 0 && nc < SIZE && b[nr * SIZE + nc].mine) count++;
          }
        }
        b[r * SIZE + c].count = count;
      }
    }
    return b;
  };
  const [board, setBoard] = useState(createBoard);
  const [mineOver, setMineOver] = useState(false);

  // TicTacToe state
  const [ttt, setTtt] = useState<(string | null)[]>(Array(9).fill(null));
  const [xTurn, setXTurn] = useState(true);
  const tttWinner = useMemo(() => {
    const lines = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
    for (const [a, b, c] of lines) if (ttt[a] && ttt[a] === ttt[b] && ttt[a] === ttt[c]) return ttt[a];
    return null;
  }, [ttt]);

  // Memory state
  const symbols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
  const [deck, setDeck] = useState(() => [...symbols, ...symbols].sort(() => Math.random() - 0.5));
  const [openCards, setOpenCards] = useState<number[]>([]);
  const [matched, setMatched] = useState<number[]>([]);

  // Typing state
  const phrases = [
    'const os = new GlassiumOS({ version: 5.0 });',
    'Clean typography and generous whitespace.',
    'async function executeAICommand(input: string) {}',
  ];
  const [pIdx, setPIdx] = useState(0);
  const [typed, setTyped] = useState('');
  const [startTime, setStartTime] = useState<number | null>(null);

  // Sudoku state
  const solution = [[1,2,3,4],[3,4,1,2],[2,1,4,3],[4,3,2,1]];
  const [sudoku, setSudoku] = useState([[1,0,3,0],[0,4,0,2],[2,0,4,0],[0,3,0,1]]);

  return (
    <div className="flex h-full w-full flex-col gap-5">
      <div className="flex gap-6 border-b border-white/[0.08] pb-2.5">
        {[
          { id: 'minesweeper', label: isJa ? 'マインスイーパー' : 'Minesweeper' },
          { id: 'tictactoe', label: isJa ? '〇×ゲーム' : 'Tic-Tac-Toe' },
          { id: 'memory', label: isJa ? '神経衰弱' : 'Memory' },
          { id: 'typing', label: isJa ? 'タイピング練習' : 'Typing' },
          { id: 'sudoku', label: isJa ? 'ナンプレ' : 'Sudoku' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`text-xs pb-1 transition ${tab === t.id ? 'text-cyan-400 border-b-2 border-cyan-400 font-bold' : 'text-white/60 hover:text-white'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1 flex flex-col items-center justify-center">
        {tab === 'minesweeper' && (
          <div className="flex flex-col items-center gap-4">
            <div className="flex items-center justify-between w-64 text-xs">
              <span>{mineOver ? (isJa ? 'ゲームオーバー' : 'Game Over') : (isJa ? '地雷を避けてマスを開く' : 'Uncover safe tiles')}</span>
              <button onClick={() => { setBoard(createBoard()); setMineOver(false); }} className="text-cyan-400 font-semibold">{isJa ? 'リセット' : 'Reset'}</button>
            </div>
            <div className="grid grid-cols-8 gap-1">
              {board.map((cell, i) => (
                <button
                  key={i}
                  onClick={() => {
                    if (mineOver || cell.open) return;
                    const next = board.map((c) => ({ ...c }));
                    next[i].open = true;
                    if (next[i].mine) setMineOver(true);
                    setBoard(next);
                  }}
                  className={`w-8 h-8 text-xs font-mono font-bold flex items-center justify-center ${
                    cell.open ? (cell.mine ? 'bg-rose-500 text-white' : 'bg-white/15 text-cyan-300') : 'bg-white/[0.05] hover:bg-white/10'
                  }`}
                >
                  {cell.open ? (cell.mine ? '×' : cell.count || '') : ''}
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === 'tictactoe' && (
          <div className="flex flex-col items-center gap-4">
            <div className="text-xs font-semibold text-cyan-400">{tttWinner ? (isJa ? `勝者: ${tttWinner}` : `Winner: ${tttWinner}`) : (isJa ? `手番: ${xTurn ? 'X' : 'O'}` : `Turn: ${xTurn ? 'X' : 'O'}`)}</div>
            <div className="grid grid-cols-3 gap-1.5">
              {ttt.map((v, i) => (
                <button
                  key={i}
                  onClick={() => {
                    if (ttt[i] || tttWinner) return;
                    const next = [...ttt];
                    next[i] = xTurn ? 'X' : 'O';
                    setTtt(next);
                    setXTurn(!xTurn);
                  }}
                  className="w-16 h-16 bg-white/[0.05] hover:bg-white/10 text-xl font-mono font-bold text-cyan-300"
                >
                  {v}
                </button>
              ))}
            </div>
            <button onClick={() => { setTtt(Array(9).fill(null)); setXTurn(true); }} className="text-xs text-white/60 hover:text-white">{isJa ? 'リセット' : 'Reset'}</button>
          </div>
        )}

        {tab === 'memory' && (
          <div className="flex flex-col items-center gap-4">
            <div className="flex justify-between w-56 text-xs">
              <span>{isJa ? `達成ペア: ${matched.length / 2} / 8` : `Pairs: ${matched.length / 2} / 8`}</span>
              <button onClick={() => { setDeck([...symbols, ...symbols].sort(() => Math.random() - 0.5)); setMatched([]); setOpenCards([]); }} className="text-cyan-400">{isJa ? 'シャッフル' : 'Shuffle'}</button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {deck.map((s, i) => {
                const shown = openCards.includes(i) || matched.includes(i);
                return (
                  <button
                    key={i}
                    onClick={() => {
                      if (openCards.length === 2 || openCards.includes(i) || matched.includes(i)) return;
                      const next = [...openCards, i];
                      setOpenCards(next);
                      if (next.length === 2) {
                        if (deck[next[0]] === deck[next[1]]) {
                          setMatched((m) => [...m, next[0], next[1]]);
                          setOpenCards([]);
                        } else {
                          setTimeout(() => setOpenCards([]), 600);
                        }
                      }
                    }}
                    className={`w-13 h-13 font-mono font-bold text-sm ${shown ? 'bg-cyan-500/20 text-cyan-300' : 'bg-white/[0.05] hover:bg-white/10'}`}
                  >
                    {shown ? s : '?'}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'typing' && (
          <div className="flex flex-col items-center gap-5 w-full max-w-lg">
            <div className="text-xs text-white/60">
              {isJa ? '速度:' : 'Speed:'} <span className="font-mono font-bold text-cyan-400">{startTime ? Math.round(typed.length / 5 / Math.max(0.05, (Date.now() - startTime) / 60000)) : 0} WPM</span>
            </div>
            <div className="w-full py-3 border-b border-white/10 font-mono text-sm">
              {phrases[pIdx].split('').map((c, i) => (
                <span key={i} className={i >= typed.length ? 'text-white/40' : typed[i] === c ? 'text-cyan-400' : 'text-rose-400 underline'}>{c}</span>
              ))}
            </div>
            <input
              value={typed}
              onChange={(e) => {
                const val = e.target.value;
                if (!startTime && val.length === 1) setStartTime(Date.now());
                setTyped(val);
                if (val === phrases[pIdx]) {
                  setTimeout(() => { setPIdx((pIdx + 1) % phrases.length); setTyped(''); setStartTime(null); }, 400);
                }
              }}
              placeholder={isJa ? '上のテキストを入力...' : 'Type the text above...'}
              className="w-full bg-transparent border-b border-white/20 py-2 font-mono text-sm outline-none focus:border-cyan-400"
            />
          </div>
        )}

        {tab === 'sudoku' && (
          <div className="flex flex-col items-center gap-4">
            <div className="text-xs text-cyan-400">
              {JSON.stringify(sudoku) === JSON.stringify(solution) ? (isJa ? '正解です' : 'Solved') : (isJa ? '各行・各列に1〜4を重複なく配置' : 'Fill each row & column with 1–4')}
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {sudoku.flatMap((row, r) =>
                row.map((val, c) => (
                  <button
                    key={`${r}-${c}`}
                    onClick={() => setSudoku((prev) => prev.map((rw, ri) => rw.map((v, ci) => (ri === r && ci === c ? (v % 4) + 1 : v))))}
                    className="w-14 h-14 bg-white/[0.05] hover:bg-white/10 text-lg font-mono font-bold text-cyan-300"
                  >
                    {val || ''}
                  </button>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function StudyReferenceHubApp({ initialTab = 'dictionary' }: { initialTab?: string }) {
  const { language } = useOS();
  const isJa = language === 'ja';
  const [tab, setTab] = useState<'dictionary' | 'periodic' | 'flashcards'>(
    (['dictionary', 'periodic', 'flashcards'].includes(initialTab) ? initialTab : 'dictionary') as 'dictionary'
  );
  const [q, setQ] = useState('');
  const [aiResult, setAiResult] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const entries = [
    { term: 'API', desc: isJa ? 'ソフトウェア間で機能やデータを共有するためのインターフェース仕様。' : 'Interface specification for sharing features and data between software.' },
    { term: 'HTTP 405', desc: isJa ? '対象URLで許可されていないHTTPメソッドが送信された際の応答コード。' : 'Method Not Allowed response status for disallowed HTTP methods.' },
    { term: 'TypeScript', desc: isJa ? 'JavaScriptに静的型付けを加えたプログラミング言語。' : 'Statically typed superset of JavaScript.' },
    { term: 'WebGL', desc: isJa ? 'ブラウザ上でGPUを用いて2D/3Dグラフィックスを描画する標準仕様。' : 'Web standard API for rendering GPU-accelerated 2D/3D graphics.' },
    { term: 'GlassiumOS 6', desc: isJa ? 'マルチシェル対応・Glasispect UI 2 搭載のデスクトップWeb OS環境。' : 'Desktop Web OS with multi-shell support and Glasispect UI 2.' },
  ];

  const handleAiLookup = async () => {
    if (!q.trim() || aiLoading) return;
    setAiLoading(true);
    try {
      const res = await requestAIChat(isJa ? `「${q.trim()}」の意味と概要を簡潔に解説してください。` : `Explain the meaning and overview of "${q.trim()}" concisely.`);
      setAiResult(res.reply);
    } catch {
      setAiResult(isJa ? '解説を取得できませんでした。' : 'Failed to fetch explanation.');
    } finally {
      setAiLoading(false);
    }
  };

  const elements = [
    { num: 1, sym: 'H', name: isJa ? '水素' : 'Hydrogen', mass: '1.008', cat: isJa ? '非金属' : 'Nonmetal' },
    { num: 2, sym: 'He', name: isJa ? 'ヘリウム' : 'Helium', mass: '4.0026', cat: isJa ? '貴ガス' : 'Noble Gas' },
    { num: 6, sym: 'C', name: isJa ? '炭素' : 'Carbon', mass: '12.011', cat: isJa ? '非金属' : 'Nonmetal' },
    { num: 7, sym: 'N', name: isJa ? '窒素' : 'Nitrogen', mass: '14.007', cat: isJa ? '非金属' : 'Nonmetal' },
    { num: 8, sym: 'O', name: isJa ? '酸素' : 'Oxygen', mass: '15.999', cat: isJa ? '非金属' : 'Nonmetal' },
    { num: 14, sym: 'Si', name: isJa ? 'ケイ素' : 'Silicon', mass: '28.085', cat: isJa ? '半金属' : 'Metalloid' },
    { num: 26, sym: 'Fe', name: isJa ? '鉄' : 'Iron', mass: '55.845', cat: isJa ? '遷移金属' : 'Transition Metal' },
    { num: 29, sym: 'Cu', name: isJa ? '銅' : 'Copper', mass: '63.546', cat: isJa ? '遷移金属' : 'Transition Metal' },
    { num: 47, sym: 'Ag', name: isJa ? '銀' : 'Silver', mass: '107.87', cat: isJa ? '遷移金属' : 'Transition Metal' },
    { num: 79, sym: 'Au', name: isJa ? '金' : 'Gold', mass: '196.97', cat: isJa ? '遷移金属' : 'Transition Metal' },
  ];
  const [selectedElNum, setSelectedElNum] = useState(1);
  const selectedEl = elements.find((e) => e.num === selectedElNum) || elements[0];

  const cards = [
    { q: isJa ? 'HTTP 405 エラーの意味は？' : 'What does HTTP 405 mean?', a: isJa ? '許可されていないHTTPメソッド（POST等）によるリクエスト。' : 'Method Not Allowed — the request HTTP method is unsupported for the target.' },
    { q: isJa ? 'React の useMemo の用途は？' : 'What is React useMemo used for?', a: isJa ? '依存値が変化した時のみ計算を再実行して処理を最適化する。' : 'Memoizes computed values and recalculates only when dependencies change.' },
    { q: isJa ? 'ケイ素の元素記号と原子番号は？' : 'Symbol & atomic number of Silicon?', a: isJa ? '元素記号 Si、原子番号 14。' : 'Symbol Si, Atomic Number 14.' },
  ];
  const [cardIdx, setCardIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);

  return (
    <div className="flex h-full w-full flex-col bg-slate-950 text-white p-6 gap-5 overflow-y-auto">
      <div className="flex gap-6 border-b border-white/[0.08] pb-3">
        {[
          { id: 'dictionary', label: isJa ? '用語辞典' : 'Dictionary' },
          { id: 'periodic', label: isJa ? '元素周期表' : 'Periodic Table' },
          { id: 'flashcards', label: isJa ? '学習カード' : 'Flashcards' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`text-xs pb-1 transition ${tab === t.id ? 'text-cyan-400 border-b-2 border-cyan-400 font-bold' : 'text-white/60 hover:text-white'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'dictionary' && (
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-3">
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleAiLookup(); }}
              placeholder={isJa ? '用語を検索または入力してAI解説...' : 'Search term or ask AI...'}
              className="flex-1 bg-transparent border-b border-white/20 py-2 text-xs outline-none focus:border-cyan-400"
            />
            <button
              onClick={handleAiLookup}
              disabled={!q.trim() || aiLoading}
              className="px-3.5 py-1.5 bg-cyan-500 text-black text-xs font-semibold disabled:opacity-40"
            >
              {aiLoading ? (isJa ? '検索中...' : 'Looking up...') : (isJa ? 'AIで用語解説' : 'Ask AI')}
            </button>
          </div>
          {aiResult && (
            <div className="py-3 border-b border-cyan-500/30 text-xs text-white/90 whitespace-pre-wrap leading-relaxed">
              <div className="text-[11px] font-bold text-cyan-400 mb-1">{isJa ? 'AI 解説結果' : 'AI Explanation'}</div>
              {aiResult}
            </div>
          )}
          <div className="divide-y divide-white/[0.08]">
            {entries.filter((e) => e.term.toLowerCase().includes(q.toLowerCase()) || e.desc.toLowerCase().includes(q.toLowerCase())).map((item) => (
              <div key={item.term} className="py-3.5 space-y-1">
                <div className="text-xs font-bold text-cyan-400">{item.term}</div>
                <div className="text-xs text-white/70">{item.desc}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'periodic' && (
        <div className="flex flex-col gap-5">
          <div className="flex items-baseline justify-between pb-4 border-b border-white/[0.08]">
            <div>
              <span className="text-2xl font-mono font-bold text-cyan-400 mr-3">{selectedEl.sym}</span>
              <span className="text-sm font-bold">{selectedEl.name}</span>
            </div>
            <div className="text-xs text-white/60 font-mono">{isJa ? `原子番号 ${selectedEl.num} · 原子量 ${selectedEl.mass} · ${selectedEl.cat}` : `No. ${selectedEl.num} · Mass ${selectedEl.mass} · ${selectedEl.cat}`}</div>
          </div>
          <div className="grid grid-cols-5 gap-2">
            {elements.map((el) => (
              <button
                key={el.num}
                onClick={() => setSelectedElNum(el.num)}
                className={`p-3 text-left transition ${selectedEl.num === el.num ? 'bg-cyan-500 text-black font-bold' : 'bg-white/[0.04] hover:bg-white/[0.08]'}`}
              >
                <div className="text-[10px] opacity-60 font-mono">{el.num}</div>
                <div className="text-base font-bold">{el.sym}</div>
                <div className="text-[10px] truncate">{el.name}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {tab === 'flashcards' && (
        <div className="flex-1 flex flex-col items-center justify-center gap-6">
          <div className="text-xs text-white/50">{isJa ? `カード ${cardIdx + 1} / ${cards.length} (クリックで解答表示)` : `Card ${cardIdx + 1} / ${cards.length} (Click to flip)`}</div>
          <button
            onClick={() => setFlipped(!flipped)}
            className="w-full max-w-md py-12 px-6 border-y border-white/15 text-center hover:bg-white/[0.02] transition"
          >
            <div className="text-[11px] text-cyan-400 mb-2">{flipped ? (isJa ? '解答' : 'Answer') : (isJa ? '問題' : 'Question')}</div>
            <div className="text-base font-medium">{flipped ? cards[cardIdx].a : cards[cardIdx].q}</div>
          </button>
          <div className="flex gap-6 text-xs">
            <button onClick={() => { setFlipped(false); setCardIdx((cardIdx - 1 + cards.length) % cards.length); }} className="text-white/70 hover:text-white">{isJa ? '前へ' : 'Prev'}</button>
            <button onClick={() => { setFlipped(false); setCardIdx((cardIdx + 1) % cards.length); }} className="text-cyan-400 font-semibold">{isJa ? '次へ' : 'Next'}</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function CreativeStudioHubApp({ initialTab = 'paint' }: { initialTab?: string }) {
  const { language } = useOS();
  const isJa = language === 'ja';
  const [tab, setTab] = useState<'paint' | 'colorpicker' | 'qrcode'>(
    (['paint', 'colorpicker', 'qrcode'].includes(initialTab) ? initialTab : 'paint') as 'paint'
  );

  return (
    <div className="flex h-full w-full flex-col bg-slate-950 text-white p-6 gap-4 overflow-y-auto">
      <div className="flex gap-6 border-b border-white/[0.08] pb-3 shrink-0">
        {[
          { id: 'paint', label: isJa ? 'キャンバス描画' : 'Canvas Paint' },
          { id: 'colorpicker', label: isJa ? 'カラーピッカー' : 'Color Mixer' },
          { id: 'qrcode', label: isJa ? 'QRコード生成' : 'QR Generator' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`text-xs pb-1 transition ${tab === t.id ? 'text-cyan-400 border-b-2 border-cyan-400 font-bold' : 'text-white/60 hover:text-white'}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="flex-1 min-h-0">
        {tab === 'paint' && <PaintView />}
        {tab === 'colorpicker' && <ColorPickerView />}
        {tab === 'qrcode' && <QRCodeView />}
      </div>
    </div>
  );
}

export function SysInfoView() {
  const { shellMode, designEngine, theme, language } = useOS();
  const isJa = language === 'ja';

  const specs = [
    { label: isJa ? 'OS バージョン' : 'OS Version', value: 'GlassiumOS 6' },
    { label: isJa ? '現在のシェルモード' : 'Active Shell Mode', value: shellMode === 'windows' ? 'GlassiumOS 6' : shellMode },
    { label: isJa ? 'サーフェスマテリアル' : 'Surface Material', value: designEngine },
    { label: isJa ? 'テーマ / 表示言語' : 'Theme / Language', value: `${theme} / ${language.toUpperCase()}` },
    { label: isJa ? 'CPU 論理コア数' : 'CPU Logical Cores', value: `${navigator.hardwareConcurrency || 8}` },
    { label: isJa ? '画面解像度' : 'Screen Resolution', value: `${window.innerWidth} × ${window.innerHeight} px` },
    { label: isJa ? '実行プラットフォーム' : 'Runtime Platform', value: navigator.platform || 'Web Environment' },
  ];

  return (
    <div className="flex flex-col divide-y divide-white/[0.08]">
      {specs.map((s) => (
        <div key={s.label} className="flex items-center justify-between py-3.5 text-xs">
          <span className="text-white/60">{s.label}</span>
          <span className="font-mono font-bold text-cyan-400">{s.value}</span>
        </div>
      ))}
    </div>
  );
}

export function renderExtraApp(appId: string): React.ReactNode | null {
  switch (appId) {
    case 'paint':
    case 'colorpicker':
    case 'qrcode':
      return <CreativeStudioHubApp initialTab={appId} />;
    case 'dictionary':
    case 'periodic':
    case 'flashcards':
      return <StudyReferenceHubApp initialTab={appId} />;
    case 'minesweeper':
    case 'tictactoe':
    case 'memory':
    case 'typing':
    case 'sudoku':
      return (
        <div className="h-full w-full bg-slate-950 text-white p-6">
          <PuzzleGamesView initialGame={appId} />
        </div>
      );
    default:
      return null;
  }
}
