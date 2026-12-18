import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Icon } from '../Icon';
import { useOS } from '../OSContext';
import {
  gameAudioEngine,
  GameAudioState,
  GAME_EQ_LABELS,
  GAME_EQ_PRESETS,
} from './gameAudioEngine';

interface GameHubAudioPanelProps {
  onClose: () => void;
}

const SVG_W = 460;
const SVG_H = 156;
const PAD_X = 24;
const PAD_Y = 18;

function dbToY(db: number): number {
  const norm = (12 - db) / 24; // +12dB -> 0, -12dB -> 1
  return PAD_Y + norm * (SVG_H - PAD_Y * 2);
}

function yToDb(y: number): number {
  const clamped = Math.max(PAD_Y, Math.min(SVG_H - PAD_Y, y));
  const norm = (clamped - PAD_Y) / (SVG_H - PAD_Y * 2);
  return Math.round((12 - norm * 24) * 10) / 10;
}

function buildSmoothBezierPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x.toFixed(1)} ${points[0].y.toFixed(1)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = Math.max(PAD_Y - 4, Math.min(SVG_H - PAD_Y + 4, p1.y + (p2.y - p0.y) / 6));
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = Math.max(PAD_Y - 4, Math.min(SVG_H - PAD_Y + 4, p2.y - (p3.y - p1.y) / 6));
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function GameHubAudioPanel({ onClose }: GameHubAudioPanelProps) {
  const { language, resolvedAccentHex, resolvedAccentRgb } = useOS();
  const isJa = language === 'ja';
  const [audio, setAudio] = useState<GameAudioState>(() => gameAudioEngine.getState());
  const [draggingBand, setDraggingBand] = useState<number | null>(null);
  const [profileName, setProfileName] = useState('');
  const [showProfileInput, setShowProfileInput] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => gameAudioEngine.subscribe(setAudio), []);

  const points = useMemo(() => {
    const span = SVG_W - PAD_X * 2;
    return audio.bands.map((db, idx) => ({
      x: PAD_X + (idx / 9) * span,
      y: dbToY(db),
      db,
    }));
  }, [audio.bands]);

  const curvePath = useMemo(() => buildSmoothBezierPath(points), [points]);
  const areaPath = useMemo(() => {
    if (!curvePath || points.length === 0) return '';
    const last = points[points.length - 1];
    const first = points[0];
    return `${curvePath} L ${last.x.toFixed(1)} ${SVG_H} L ${first.x.toFixed(1)} ${SVG_H} Z`;
  }, [curvePath, points]);

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (draggingBand === null || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relY = ((e.clientY - rect.top) / rect.height) * SVG_H;
    gameAudioEngine.setBand(draggingBand, yToDb(relY));
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * SVG_W;
    const relY = ((e.clientY - rect.top) / rect.height) * SVG_H;
    let nearest = 0;
    let minDist = Infinity;
    points.forEach((p, idx) => {
      const dist = Math.abs(p.x - relX);
      if (dist < minDist) {
        minDist = dist;
        nearest = idx;
      }
    });
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingBand(nearest);
    gameAudioEngine.setBand(nearest, yToDb(relY));
  };

  const handleSaveCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!profileName.trim()) return;
    gameAudioEngine.saveCustomProfile(profileName);
    setProfileName('');
    setShowProfileInput(false);
  };

  return (
    <div
      className="w-[min(92vw,680px)] max-h-[82vh] overflow-y-auto rounded-3xl p-5 text-white select-none"
      style={{
        background: 'linear-gradient(155deg, rgba(14,18,32,0.88), rgba(7,10,20,0.92))',
        backdropFilter: 'blur(32px) saturate(185%)',
        boxShadow:
          'inset 0 1px 0 rgba(255,255,255,0.16), inset 0 -1px 0 rgba(255,255,255,0.05), 0 28px 72px rgba(0,0,0,0.68)',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 pb-4">
        <div className="flex items-center gap-2.5">
          <div
            className="w-9 h-9 rounded-2xl flex items-center justify-center"
            style={{
              background: `rgba(${resolvedAccentRgb}, 0.18)`,
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2)',
              color: resolvedAccentHex,
            }}
          >
            <Icon name="Sliders" size={18} />
          </div>
          <div>
            <h3 className="text-sm font-semibold tracking-tight">
              {isJa ? 'ゲームオーディオ & 10バンドイコライザー' : 'Game Audio Mixer & 10-Band EQ'}
            </h3>
            <p className="text-[11px] text-white/55">
              {isJa ? 'Web Audio API · HRTF 立体音響 · 個別ミキサー' : 'Web Audio API · HRTF 3D Spatial · Channel Mixer'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => gameAudioEngine.playTestPulse()}
            className="px-3 py-1.5 rounded-xl text-xs font-medium text-white/85 hover:text-white transition cursor-pointer whitespace-nowrap"
            style={{
              background: 'rgba(255,255,255,0.08)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)',
            }}
          >
            {isJa ? 'テスト再生' : 'Sound Check'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl flex items-center justify-center text-white/65 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <Icon name="X" size={16} />
          </button>
        </div>
      </div>

      {/* 3D Spatial Audio Toggle & Mixer Channels */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
        {/* Individual Volume Mixer */}
        <div
          className="rounded-2xl p-3.5 space-y-3"
          style={{
            background: 'rgba(255,255,255,0.04)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1)',
          }}
        >
          <div className="text-xs font-medium text-white/70">
            {isJa ? '個別ボリュームミキサー' : 'Channel Volume Mixer'}
          </div>
          {[
            {
              label: isJa ? 'ゲーム音量' : 'Game Audio',
              icon: 'Gamepad2',
              vol: audio.gameVolume,
              muted: audio.gameMuted,
              onVol: (v: number) => gameAudioEngine.update({ gameVolume: v, gameMuted: false }),
              onMute: () => gameAudioEngine.update({ gameMuted: !audio.gameMuted }),
            },
            {
              label: isJa ? '音楽アプリ音量' : 'Music App',
              icon: 'Music',
              vol: audio.musicVolume,
              muted: audio.musicMuted,
              onVol: (v: number) => gameAudioEngine.update({ musicVolume: v, musicMuted: false }),
              onMute: () => gameAudioEngine.update({ musicMuted: !audio.musicMuted }),
            },
            {
              label: isJa ? 'ボイスチャット (VC)' : 'Voice Chat (VC)',
              icon: 'Mic',
              vol: audio.vcVolume,
              muted: audio.vcMuted,
              onVol: (v: number) => gameAudioEngine.update({ vcVolume: v, vcMuted: false }),
              onMute: () => gameAudioEngine.update({ vcMuted: !audio.vcMuted }),
            },
          ].map((ch) => (
            <div key={ch.label} className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={ch.onMute}
                className={`w-7 h-7 rounded-lg flex items-center justify-center transition cursor-pointer shrink-0 ${
                  ch.muted ? 'bg-rose-500/25 text-rose-300' : 'bg-white/10 text-white/80 hover:bg-white/15'
                }`}
              >
                <Icon name={ch.muted ? 'VolumeX' : ch.icon} size={14} />
              </button>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between text-[11px] mb-1">
                  <span className="text-white/85 truncate">{ch.label}</span>
                  <span className="font-mono tabular-nums text-white/60">{ch.muted ? 'MUTE' : `${ch.vol}%`}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={ch.muted ? 0 : ch.vol}
                  onChange={(e) => ch.onVol(Number(e.target.value))}
                  className="w-full h-1.5 rounded-full appearance-none bg-white/15 cursor-pointer"
                  style={{ accentColor: resolvedAccentHex }}
                />
              </div>
            </div>
          ))}
        </div>

        {/* VC Per-Participant Mixer + 3D HRTF Spatial Audio */}
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => gameAudioEngine.update({ spatial3D: !audio.spatial3D })}
            className="rounded-2xl p-3.5 text-left transition cursor-pointer flex items-center justify-between gap-3"
            style={{
              background: audio.spatial3D ? `rgba(${resolvedAccentRgb}, 0.2)` : 'rgba(255,255,255,0.04)',
              boxShadow: audio.spatial3D
                ? `inset 0 1px 0 rgba(255,255,255,0.28), 0 10px 28px rgba(${resolvedAccentRgb}, 0.22)`
                : 'inset 0 1px 0 rgba(255,255,255,0.1)',
            }}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  background: audio.spatial3D ? resolvedAccentHex : 'rgba(255,255,255,0.1)',
                  color: audio.spatial3D ? '#060a14' : '#ffffff',
                }}
              >
                <Icon name="Headphones" size={18} />
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">
                  {isJa ? '3D 立体音響 (HRTF Spatial Audio)' : '3D Spatial Audio (HRTF)'}
                </div>
                <div className="text-[11px] text-white/55 truncate">
                  {audio.spatial3D
                    ? isJa ? 'BiquadFilter + HRTF PannerNode 有効' : 'BiquadFilter + HRTF Panner Active'
                    : isJa ? 'ワンクリックで立体音響をオン' : 'Click to enable HRTF spatial stage'}
                </div>
              </div>
            </div>
            <span
              className="text-[11px] font-mono font-bold shrink-0"
              style={{ color: audio.spatial3D ? resolvedAccentHex : 'rgba(255,255,255,0.45)' }}
            >
              {audio.spatial3D ? 'ON' : 'OFF'}
            </span>
          </button>

          <div
            className="rounded-2xl p-3.5 flex-1 space-y-2.5"
            style={{
              background: 'rgba(255,255,255,0.04)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1)',
            }}
          >
            <div className="flex items-center justify-between text-xs text-white/70">
              <span>{isJa ? 'VC 参加者ごとの個別調整' : 'VC Participant Mixer'}</span>
              <span className="font-mono tabular-nums text-[10px] text-white/45">
                {audio.vcParticipants.length} {isJa ? '名' : 'active'}
              </span>
            </div>
            <div className="space-y-2 max-h-28 overflow-y-auto pr-1">
              {audio.vcParticipants.map((p) => (
                <div key={p.uid} className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => gameAudioEngine.updateVcParticipant(p.uid, { muted: !p.muted })}
                    className={`w-6 h-6 rounded-lg flex items-center justify-center cursor-pointer shrink-0 ${
                      p.muted ? 'bg-rose-500/25 text-rose-300' : 'bg-white/10 text-white/75'
                    }`}
                  >
                    <Icon name={p.muted ? 'MicOff' : 'Mic'} size={12} />
                  </button>
                  <span className="text-[11px] text-white/85 w-24 truncate">{p.name}</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={p.muted ? 0 : p.volume}
                    onChange={(e) =>
                      gameAudioEngine.updateVcParticipant(p.uid, { volume: Number(e.target.value), muted: false })
                    }
                    className="flex-1 h-1 rounded-full appearance-none bg-white/15 cursor-pointer"
                    style={{ accentColor: resolvedAccentHex }}
                  />
                  <span className="text-[10px] font-mono tabular-nums text-white/55 w-8 text-right">
                    {p.muted ? '0%' : `${p.volume}%`}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Curved-Line 10-Band Equalizer (Preamp Left + Bezier Graph Right) */}
      <div
        className="rounded-2xl p-4 mb-4"
        style={{
          background: 'rgba(255,255,255,0.04)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12)',
        }}
      >
        <div className="flex items-center justify-between gap-2 mb-3">
          <div>
            <div className="text-xs font-semibold">
              {isJa ? '曲線ライン型 10バンドイコライザー' : '10-Band Bezier Curve Equalizer'}
            </div>
            <div className="text-[11px] text-white/50">
              {isJa ? '各周波数ポイントを上下ドラッグしてリアルタイム調整' : 'Drag frequency nodes vertically for real-time dB shaping'}
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            {showProfileInput ? (
              <form onSubmit={handleSaveCustom} className="flex items-center gap-1.5">
                <input
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder={isJa ? 'プロファイル名...' : 'Profile name...'}
                  className="px-2.5 py-1 rounded-lg bg-black/40 text-xs text-white outline-none w-32"
                  style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)' }}
                  autoFocus
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-black cursor-pointer"
                  style={{ background: resolvedAccentHex }}
                >
                  {isJa ? '保存' : 'Save'}
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setShowProfileInput(true)}
                className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[11px] text-white/85 transition cursor-pointer whitespace-nowrap"
              >
                {isJa ? '+ カスタム保存' : '+ Save Profile'}
              </button>
            )}
          </div>
        </div>

        <div className="flex items-stretch gap-3">
          {/* Preamp Left Slider (-12dB to +6dB) */}
          <div
            className="w-16 shrink-0 rounded-xl p-2 flex flex-col items-center justify-between"
            style={{ background: 'rgba(0,0,0,0.28)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)' }}
          >
            <span className="text-[10px] text-white/55 font-medium">PREAMP</span>
            <div className="h-28 flex items-center justify-center">
              <input
                type="range"
                min={-12}
                max={6}
                step={0.5}
                value={audio.preampDb}
                onChange={(e) => gameAudioEngine.update({ preampDb: Number(e.target.value), activePresetId: 'custom' })}
                className="w-24 -rotate-90 h-1.5 rounded-full appearance-none bg-white/20 cursor-pointer"
                style={{ accentColor: resolvedAccentHex }}
              />
            </div>
            <span className="text-[11px] font-mono tabular-nums font-semibold" style={{ color: resolvedAccentHex }}>
              {audio.preampDb > 0 ? `+${audio.preampDb}` : audio.preampDb}dB
            </span>
          </div>

          {/* 10-Band Interactive SVG Cubic Bezier Graph */}
          <div className="flex-1 min-w-0 flex flex-col">
            <div
              className="relative rounded-xl overflow-hidden"
              style={{ background: 'rgba(0,0,0,0.32)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)' }}
            >
              <svg
                ref={svgRef}
                viewBox={`0 0 ${SVG_W} ${SVG_H}`}
                className="w-full h-40 touch-none cursor-ns-resize block"
                onPointerDown={handleSvgPointerDown}
                onPointerMove={handleSvgPointerMove}
                onPointerUp={() => setDraggingBand(null)}
                onPointerCancel={() => setDraggingBand(null)}
              >
                <defs>
                  <linearGradient id="eqAreaFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={resolvedAccentHex} stopOpacity="0.42" />
                    <stop offset="100%" stopColor={resolvedAccentHex} stopOpacity="0.02" />
                  </linearGradient>
                  <filter id="eqLineGlow" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation="3.5" result="blur" />
                    <feMerge>
                      <feMergeNode in="blur" />
                      <feMergeNode in="SourceGraphic" />
                    </feMerge>
                  </filter>
                </defs>

                {/* Horizontal dB Grid Lines */}
                {[12, 6, 0, -6, -12].map((db) => {
                  const y = dbToY(db);
                  return (
                    <g key={db}>
                      <line
                        x1={PAD_X - 8}
                        x2={SVG_W - PAD_X + 8}
                        y1={y}
                        y2={y}
                        stroke={db === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.08)'}
                        strokeDasharray={db === 0 ? undefined : '3 4'}
                      />
                      <text x={3} y={y + 3} fill="rgba(255,255,255,0.4)" fontSize="8" fontFamily="monospace">
                        {db > 0 ? `+${db}` : db}
                      </text>
                    </g>
                  );
                })}

                {/* Area Gradient under Curve */}
                <path d={areaPath} fill="url(#eqAreaFill)" />

                {/* Glowing Cubic Bezier Curve */}
                <path
                  d={curvePath}
                  fill="none"
                  stroke={resolvedAccentHex}
                  strokeWidth="2.8"
                  strokeLinecap="round"
                  filter="url(#eqLineGlow)"
                />

                {/* Draggable Frequency Points */}
                {points.map((pt, idx) => (
                  <g key={GAME_EQ_LABELS[idx]}>
                    <line
                      x1={pt.x}
                      x2={pt.x}
                      y1={PAD_Y}
                      y2={SVG_H - PAD_Y}
                      stroke="rgba(255,255,255,0.06)"
                    />
                    <circle
                      cx={pt.x}
                      cy={pt.y}
                      r={draggingBand === idx ? 7.5 : 5.5}
                      fill="#0b1020"
                      stroke={resolvedAccentHex}
                      strokeWidth={draggingBand === idx ? 3 : 2.2}
                    />
                    {draggingBand === idx && (
                      <text
                        x={pt.x}
                        y={Math.max(12, pt.y - 11)}
                        textAnchor="middle"
                        fill="#ffffff"
                        fontSize="9"
                        fontFamily="monospace"
                        fontWeight="700"
                      >
                        {pt.db > 0 ? `+${pt.db}` : pt.db}dB
                      </text>
                    )}
                  </g>
                ))}
              </svg>
            </div>

            {/* Frequency Labels + dB Readouts */}
            <div className="grid grid-cols-10 gap-0.5 mt-1.5 px-2 text-center font-mono tabular-nums">
              {GAME_EQ_LABELS.map((lbl, idx) => (
                <div key={lbl} className="leading-tight">
                  <div className="text-[9px] text-white/55">{lbl}</div>
                  <div className="text-[9px] text-white/80">
                    {audio.bands[idx] > 0 ? `+${audio.bands[idx]}` : audio.bands[idx]}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Presets & Saved Custom Profiles */}
      <div className="space-y-2.5">
        <div className="text-[11px] font-medium text-white/60">
          {isJa ? 'イコライザープリセット' : 'EQ Presets'}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {GAME_EQ_PRESETS.map((preset) => {
            const active = audio.activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => gameAudioEngine.applyPreset(preset)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition cursor-pointer whitespace-nowrap"
                style={
                  active
                    ? {
                        background: resolvedAccentHex,
                        color: '#060a14',
                        boxShadow: `0 6px 18px rgba(${resolvedAccentRgb}, 0.35)`,
                      }
                    : {
                        background: 'rgba(255,255,255,0.06)',
                        color: 'rgba(255,255,255,0.82)',
                        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1)',
                      }
                }
              >
                <Icon name={preset.icon} size={13} />
                <span>{isJa ? preset.nameJa : preset.name}</span>
              </button>
            );
          })}
        </div>

        {audio.customPresets.length > 0 && (
          <div className="pt-1">
            <div className="text-[11px] font-medium text-white/55 mb-1.5">
              {isJa ? 'カスタムプロファイル' : 'Saved Custom Profiles'}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {audio.customPresets.map((cp) => {
                const active = audio.activePresetId === cp.id;
                return (
                  <div
                    key={cp.id}
                    className="flex items-center gap-1 rounded-xl pl-2.5 pr-1 py-1 text-[11px]"
                    style={
                      active
                        ? { background: `rgba(${resolvedAccentRgb}, 0.25)`, color: '#fff' }
                        : { background: 'rgba(255,255,255,0.07)', color: 'rgba(255,255,255,0.8)' }
                    }
                  >
                    <button
                      type="button"
                      onClick={() => gameAudioEngine.applyPreset(cp)}
                      className="font-medium cursor-pointer"
                    >
                      {cp.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => gameAudioEngine.deleteCustomProfile(cp.id)}
                      className="p-0.5 rounded hover:bg-white/15 text-white/55 hover:text-rose-300 cursor-pointer"
                    >
                      <Icon name="X" size={11} />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
