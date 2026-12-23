export const DEFAULT_SAMPLE_TSX_CODE = `export default function CustomGlassiumApp() {
  const [count, setCount] = React.useState(0);
  const [notes, setNotes] = React.useState(['GlassiumOS 6 で動作中', 'リアルタイム .tsx コンパイル']);
  const [input, setInput] = React.useState('');

  return (
    <div className="p-6 space-y-4 text-white">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-black text-cyan-400">Glassium TSX Custom App</h1>
        <span className="px-2.5 py-1 rounded-full bg-cyan-500/20 text-cyan-300 text-xs font-mono">
          GlassiumOS 6 SDK
        </span>
      </div>
      <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex items-center gap-4">
        <button
          onClick={() => setCount(count + 1)}
          className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs"
        >
          カウントアップ: {count}
        </button>
        <button
          onClick={() => setCount(0)}
          className="px-3 py-2 rounded-xl bg-white/10 text-xs"
        >
          リセット
        </button>
      </div>
      <div className="space-y-2">
        <div className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="項目を追加..."
            className="flex-1 px-3 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs outline-none"
          />
          <button
            onClick={() => {
              if (!input.trim()) return;
              setNotes([...notes, input.trim()]);
              setInput('');
            }}
            className="px-3 py-1.5 rounded-xl bg-indigo-500 text-white text-xs font-bold"
          >
            追加
          </button>
        </div>
        <ul className="space-y-1 text-xs">
          {notes.map((n, i) => (
            <li key={i} className="px-3 py-1.5 rounded-lg bg-white/5 border border-white/10">
              • {n}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}`;
