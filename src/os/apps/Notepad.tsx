import { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence, LayoutGroup } from 'framer-motion';
import { useOS } from '../OSContext';
import { Icon } from '../Icon';
import { requestAIChat } from '../aiClient';
import { WordCountDiffView } from './ExtraAppsSuite';

interface Props {
  initialTab?: string;
  payload?: { fileName?: string; content?: string };
}

export interface MemoNote {
  id: string;
  title: string;
  content: string;
  category: 'General' | 'Meeting' | 'Journal' | 'Brainstorm' | 'Project' | 'TechSpec';
  bgColor: 'dark' | 'white' | 'amber' | 'slate' | 'mint' | 'violet';
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
}

const TEMPLATES: Array<{
  id: string;
  name: string;
  nameEn: string;
  desc: string;
  descEn: string;
  category: MemoNote['category'];
  icon: string;
  defaultTitle: string;
  defaultTitleEn: string;
  bgColor: MemoNote['bgColor'];
  content: string;
  contentEn: string;
}> = [
  {
    id: 'blank',
    name: '白紙',
    nameEn: 'Blank Note',
    desc: 'シンプルな空白のドキュメントから執筆を開始します。',
    descEn: 'Start writing from a clean blank document.',
    category: 'General',
    icon: 'FileText',
    defaultTitle: '無題のメモ.txt',
    defaultTitleEn: 'Untitled Note.txt',
    bgColor: 'dark',
    content: '',
    contentEn: '',
  },
  {
    id: 'meeting',
    name: '📋 議事録',
    nameEn: '📋 Meeting Notes',
    desc: '日時、参加者、アジェンダ、決定事項、アクションアイテムを整然と整理。',
    descEn: 'Organize date, attendees, agenda, decisions, and action items cleanly.',
    category: 'Meeting',
    icon: 'Calendar',
    defaultTitle: '【議事録】新規プロジェクトキックオフ.md',
    defaultTitleEn: 'Meeting_Project_Kickoff.md',
    bgColor: 'white',
    content: `# 📋 議事録: [プロジェクト / 会議名]
- **日時**: ${new Date().toLocaleDateString('ja-JP')}
- **参加者**: 山田, 佐藤, AI Assistant
- **場所**: オンライン会議室 / Glassium Meeting Room

---

## 🎯 アジェンダ
1. 前回の振り返りと進捗確認
2. 新機能の仕様・デザインの最終チェック
3. 開発スケジュールと役割分担の決定

---

## 📝 決定事項
- [x] UIフレームワークには Tailwind CSS と Framer Motion を継続採用
- [ ] サーバーサイド AI との通信エンドポイントを最適化

---

## ⚡ アクションアイテム
- [ ] **@山田**: データベーススキーマの更新と動作検証
- [ ] **@佐藤**: カスタムカラーパレットとテンプレートの追加
- [ ] **@全員**: 次回ミーティングに向けたフィードバック収集

[CHART:bar|四半期目標進捗|1Q:85, 2Q:92, 3Q:78, 4Q:95]
`,
    contentEn: `# 📋 Meeting Notes: [Project / Meeting Name]
- **Date**: ${new Date().toLocaleDateString('en-US')}
- **Attendees**: Alex, Sam, AI Assistant
- **Location**: Online / Glassium Meeting Room

---

## 🎯 Agenda
1. Review previous sprint progress
2. Finalize UI specifications & design system
3. Confirm release timeline and ownership

---

## 📝 Key Decisions
- [x] Continue using Tailwind CSS and Framer Motion for UI components
- [ ] Optimize server-side AI chat endpoint latency

---

## ⚡ Action Items
- [ ] **@Alex**: Update schema and verify stability
- [ ] **@Sam**: Add custom paper palettes and templates
- [ ] **@Team**: Gather feedback ahead of next review

[CHART:bar|Quarterly Progress|Q1:85, Q2:92, Q3:78, Q4:95]
`,
  },
  {
    id: 'journal',
    name: '📔 デイリージャーナル',
    nameEn: '📔 Daily Journal',
    desc: '毎日の達成事項、気付き、振り返りと翌日の目標を記録。',
    descEn: 'Track daily wins, reflections, insights, and tomorrow’s goals.',
    category: 'Journal',
    icon: 'BookOpen',
    defaultTitle: `【日報】${new Date().toLocaleDateString('ja-JP').replace(/\//g, '-')}.md`,
    defaultTitleEn: `Daily_Journal_${new Date().toISOString().slice(0, 10)}.md`,
    bgColor: 'amber',
    content: `# 📔 デイリージャーナル - ${new Date().toLocaleDateString('ja-JP')}

## 🌟 本日のハイライト & 達成したこと
- GlassiumOS 6 エディタのダッシュボード・AI統合完了
- 画面デザインとレスポンシブ配置のブラッシュアップ

## 💡 今日の学んだこと・気づき
- ユーザーにとって価値のある機能を分かりやすく提示することで体験が飛躍的に向上する
- 定型作業のテンプレート化による作業効率の向上

## 🎯 明日の目標 & やること
- [ ] ユーザーフィードバックの分析と優先順位付け
- [ ] 新機能のパフォーマンステスト

[CHART:pie|作業時間の内訳|開発:60, デザイン:20, ドキュメント:20]
`,
    contentEn: `# 📔 Daily Journal - ${new Date().toLocaleDateString('en-US')}

## 🌟 Today's Highlights & Wins
- Completed GlassiumOS 6 Editor dashboard and AI integration
- Refined responsive layout and glass material contrast

## 💡 Reflections & Key Takeaways
- Presenting core actions clearly dramatically improves productivity
- Templates eliminate repetitive setup overhead

## 🎯 Tomorrow's Goals
- [ ] Review user feedback and prioritize enhancements
- [ ] Run performance pass across workspace apps

[CHART:pie|Time Allocation|Dev:60, Design:20, Docs:20]
`,
  },
  {
    id: 'brainstorm',
    name: '💡 ブレインストーミング',
    nameEn: '💡 Brainstorming',
    desc: 'アイデア出し、課題解決のアイデア、長所・短所をブレスト。',
    descEn: 'Capture ideas, solutions, pros and cons in a structured canvas.',
    category: 'Brainstorm',
    icon: 'Sparkles',
    defaultTitle: '【アイデア】次世代機能ブレスト.md',
    defaultTitleEn: 'Idea_Feature_Brainstorm.md',
    bgColor: 'violet',
    content: `# 💡 ブレインストーミング: [テーマ名]

## 🚀 コア目標
- ユーザー体験を革新するクリエイティブ機能の創出

## 📌 アイデアリスト
- **AIグラマー＆自動執筆アシスタント**:
  - 文法修正、トーン変換、文章の要約・拡張を1クリックで実行
- **インタラクティブSVGグラフ**:
  - 棒グラフ、折れ線グラフ、円グラフをテキスト内にダイナミック描画
- **マルチペーパーカラー**:
  - 用途や気分に合わせてダークガラス、和紙アンバー、ミントグリーンを切り替え

## ⚖️ メリット & 懸念点
| 項目 | メリット | 懸念点 |
| --- | --- | --- |
| AI執筆 | 執筆スピード向上 | オフライン時のフォールバック |
| SVGグラフ | 高解像度・軽量 | カスタマイズ性のバランス |
`,
    contentEn: `# 💡 Brainstorming: [Topic]

## 🚀 Core Goal
- Design creative workflows that elevate desktop productivity

## 📌 Idea List
- **AI Grammar & Writing Assistant**:
  - Fix grammar, shift tone, summarize, and expand drafts in one click
- **Interactive SVG Charts**:
  - Render bar, line, and pie charts inline directly from markdown tags
- **Multi-Paper Themes**:
  - Switch between Dark Glass, Warm Amber, and Mint Emerald papers

## ⚖️ Pros & Considerations
| Item | Pros | Considerations |
| --- | --- | --- |
| AI Writing | Faster drafting | Offline fallback quality |
| SVG Charts | Crisp & lightweight | Keeping syntax simple |
`,
  },
  {
    id: 'project',
    name: '🚀 プロジェクト計画',
    nameEn: '🚀 Project Plan',
    desc: '目的、スコープ、マイルストーン、リソース配分のフレームワーク。',
    descEn: 'Outline objectives, scope, milestones, and resource velocity.',
    category: 'Project',
    icon: 'Rocket',
    defaultTitle: '【計画書】GlassiumOS-6-ロードマップ.md',
    defaultTitleEn: 'Plan_GlassiumOS_6_Roadmap.md',
    bgColor: 'slate',
    content: `# 🚀 プロジェクト計画書: GlassiumOS 6 アップグレード

## 🎯 プロジェクトの目的
Glasispect UI と AI ワークフローを融合し、最高峰のデスクトップ体験を提供する。

## 📅 マイルストーン & タイムライン
- **Phase 1**: システム設定UIの統合
- **Phase 2**: エディタのダッシュボード化・テンプレート追加
- **Phase 3**: 高度な校正・文章生成エンジン導入

[CHART:line|リソース推移|Week1:20, Week2:45, Week3:80, Week4:100]
`,
    contentEn: `# 🚀 Project Plan: GlassiumOS 6 Upgrade

## 🎯 Objective
Combine GlasispectUI materials with AI workflows for a fluid desktop experience.

## 📅 Milestones & Timeline
- **Phase 1**: Unified System Settings architecture
- **Phase 2**: Editor dashboard & template library
- **Phase 3**: Advanced proofreading and drafting engine

[CHART:line|Progress Velocity|Week1:20, Week2:45, Week3:80, Week4:100]
`,
  },
  {
    id: 'techspec',
    name: '💻 技術仕様書',
    nameEn: '💻 Technical Spec',
    desc: 'システム構成、API仕様、データ構造のエンジニア向けドキュメント。',
    descEn: 'Document architecture, API endpoints, and color profiles.',
    category: 'TechSpec',
    icon: 'Terminal',
    defaultTitle: '【仕様書】Editor-AI-Integration.md',
    defaultTitleEn: 'Spec_Editor_AI_Integration.md',
    bgColor: 'mint',
    content: `# 💻 技術仕様書: Editor Component Architecture

## 1. 概要
GlassiumOS 内部で動作するリッチエディタ兼ダッシュボードシステム。

## 2. API エンドポイント仕様
- **POST** \`/api/ai/chat\`
  - Body: \`{ message: string, history: Array }\`
  - Response: \`{ reply: string, model: string }\`

## 3. UI カラープロファイル
- \`dark\`: ダークガラスグラデーション
- \`white\`: ピュアホワイトペーパー
- \`amber\`: 和紙アンバー
- \`slate\`: コズミックスレート
- \`mint\`: ミントエメラルド
- \`violet\`: サイバーバイオレット
`,
    contentEn: `# 💻 Technical Spec: Editor Component Architecture

## 1. Overview
Rich text editor and document dashboard running natively inside GlassiumOS.

## 2. API Endpoint Specification
- **POST** \`/api/ai/chat\`
  - Body: \`{ message: string, history: Array }\`
  - Response: \`{ reply: string, model: string }\`

## 3. UI Paper Profiles
- \`dark\`: Dark Glass Gradient
- \`white\`: Pure White Paper
- \`amber\`: Warm Amber Paper
- \`slate\`: Cosmic Slate
- \`mint\`: Mint Emerald
- \`violet\`: Cyber Violet
`,
  },
];

function getDefaultNotes(isJa: boolean): MemoNote[] {
  return [
    {
      id: 'demo-1',
      title: isJa ? '⚡ GlassiumOS 6 リリースノート.md' : '⚡ GlassiumOS 6 Release Notes.md',
      content: isJa
        ? `# ⚡ GlassiumOS 6 リリースノート

GlassiumOS 6 へようこそ！エディタアプリが大幅に進化しました。

## 🎉 主な新機能
1. **ダッシュボード & テンプレート機能**:
   - アプリ起動時にすべてのメモを一覧表示。
   - 議事録、日報、ブレストなどのテンプレートから1タップで新規作成。
2. **AI ライティングアシスタント**:
   - **文法校正**: 誤字脱字や表記揺れを自動修正。
   - **文章生成 & トーン変更**: ビジネス調、カジュアル調、要約などへ自由自在に書き換え。
3. **リッチペーパーテーマ & SVG グラフ機能**:
   - 用紙カラーをダーク、ホワイト、アンバー、ミント等に切り替え。
   - テキスト内に棒グラフ、折れ線グラフ、円グラフを埋め込んで自動描画！

[CHART:bar|機能利用頻度予想|エディタ:95, 設定:88, ブラウザ:82, ゲーム:75]
`
        : `# ⚡ GlassiumOS 6 Release Notes

Welcome to GlassiumOS 6! The Editor app has been completely upgraded.

## 🎉 Key Features
1. **Dashboard & Templates**:
   - Browse all notes in a unified view on launch.
   - Start from meeting notes, journals, brainstorms, or tech specs in one click.
2. **AI Writing Assistant**:
   - **Fix Grammar**: Automatically polish spelling and phrasing.
   - **Draft & Rewrite**: Switch tone or summarize long documents effortlessly.
3. **Paper Themes & SVG Charts**:
   - Pick Dark Glass, White Paper, Warm Amber, or Mint styles.
   - Embed live bar, line, and pie charts directly inside markdown!

[CHART:bar|Feature Usage|Editor:95, Settings:88, Browser:82, Games:75]
`,
      category: 'General',
      bgColor: 'dark',
      createdAt: Date.now() - 86400000 * 2,
      updatedAt: Date.now() - 3600000 * 3,
      pinned: true,
    },
    {
      id: 'demo-2',
      title: isJa ? '📋 新機能開発キックオフ議事録.md' : '📋 Feature Kickoff Meeting Notes.md',
      content: isJa ? TEMPLATES[1].content : TEMPLATES[1].contentEn,
      category: 'Meeting',
      bgColor: 'white',
      createdAt: Date.now() - 86400000 * 1,
      updatedAt: Date.now() - 3600000 * 12,
      pinned: false,
    },
    {
      id: 'demo-3',
      title: isJa ? '💡 AIエディタ機能アイデアメモ.md' : '💡 AI Editor Feature Ideas.md',
      content: isJa ? TEMPLATES[3].content : TEMPLATES[3].contentEn,
      category: 'Brainstorm',
      bgColor: 'violet',
      createdAt: Date.now() - 3600000 * 5,
      updatedAt: Date.now() - 1800000,
      pinned: false,
    },
  ];
}

// Paper Theme Configurations
const BG_THEMES: Record<MemoNote['bgColor'], { label: string; labelJa: string; bgClass: string; textClass: string; borderClass: string; accentClass: string }> = {
  dark: {
    label: 'Dark Glass',
    labelJa: 'ダークガラス',
    bgClass: 'bg-zinc-950/80 backdrop-blur-xl',
    textClass: 'text-zinc-100',
    borderClass: 'border-white/10',
    accentClass: 'bg-brand-500/20 text-brand-300 border-brand-500/30',
  },
  white: {
    label: 'White Paper',
    labelJa: 'ホワイトペーパー',
    bgClass: 'bg-zinc-50 text-zinc-900',
    textClass: 'text-zinc-900 font-sans',
    borderClass: 'border-zinc-300',
    accentClass: 'bg-blue-100 text-blue-800 border-blue-300',
  },
  amber: {
    label: 'Warm Amber',
    labelJa: 'ウォームアンバー',
    bgClass: 'bg-amber-50/90 text-amber-950',
    textClass: 'text-amber-950 font-serif',
    borderClass: 'border-amber-200',
    accentClass: 'bg-amber-200/60 text-amber-900 border-amber-300',
  },
  slate: {
    label: 'Cosmic Slate',
    labelJa: 'コズミックスレート',
    bgClass: 'bg-slate-900 text-slate-100',
    textClass: 'text-slate-100 font-mono',
    borderClass: 'border-slate-700',
    accentClass: 'bg-slate-800 text-cyan-400 border-cyan-500/30',
  },
  mint: {
    label: 'Mint Emerald',
    labelJa: 'ミントエメラルド',
    bgClass: 'bg-emerald-950/70 text-emerald-100',
    textClass: 'text-emerald-100',
    borderClass: 'border-emerald-800/50',
    accentClass: 'bg-emerald-900/60 text-emerald-300 border-emerald-700/50',
  },
  violet: {
    label: 'Cyber Violet',
    labelJa: 'サイバーバイオレット',
    bgClass: 'bg-violet-950/70 text-violet-100',
    textClass: 'text-violet-100',
    borderClass: 'border-violet-800/50',
    accentClass: 'bg-violet-900/60 text-violet-300 border-violet-700/50',
  },
};

// Fallback local grammar engine if offline
function fallbackCorrectGrammar(text: string, isJa: boolean): { corrected: string; changes: string[] } {
  let result = text;
  const changes: string[] = [];

  if (result.includes('ら抜き言葉')) {
    result = result.replace(/食べれる/g, '食べられる').replace(/見れる/g, '見られる');
    changes.push(isJa ? 'ら抜き言葉を正調化（例: 見れる → 見られる）' : 'Fixed Japanese grammar forms');
  }

  if (/  +/.test(result)) {
    result = result.replace(/  +/g, ' ');
    changes.push(isJa ? '連続した余分なスペースを解消' : 'Removed duplicate spaces');
  }

  result = result.replace(/([。！？])([^\n\s」』）])/g, '$1 $2');
  if (result !== text) {
    changes.push(isJa ? '句読点の後のスペース調整' : 'Normalized punctuation spacing');
  }

  result = result.replace(/(^|[.!?]\s+)([a-z])/g, (_, p, l) => p + l.toUpperCase());

  return {
    corrected: result,
    changes:
      changes.length > 0
        ? changes
        : [isJa ? '文章の全体的なレイアウトと句読点を最適化しました。' : 'Polished spacing and capitalization.'],
  };
}

export function NotepadApp({ initialTab, payload }: Props) {
  const { saveFile, language, theme } = useOS();
  const isJa = language === 'ja';
  const isLight = theme === 'light';
  const [forceSideDock, setForceSideDock] = useState(false);

  const [notes, setNotes] = useState<MemoNote[]>(() => {
    try {
      const saved = localStorage.getItem('glassium_editor_notes_v2');
      if (saved) return JSON.parse(saved);
    } catch {
      // fallback
    }
    return getDefaultNotes(isJa);
  });

  // Current View mode: 'dashboard' | 'editor' | 'wordcount'
  const [viewMode, setViewMode] = useState<'dashboard' | 'editor' | 'wordcount'>(() =>
    initialTab === 'wordcount' || initialTab === 'diff' ? 'wordcount' : 'dashboard'
  );
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);

  useEffect(() => {
    if (initialTab === 'wordcount' || initialTab === 'diff') {
      setViewMode('wordcount');
    }
  }, [initialTab]);

  // Active note editor state
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<MemoNote['category']>('General');
  const [bgColor, setBgColor] = useState<MemoNote['bgColor']>('dark');
  const [isSaved, setIsSaved] = useState(true);

  // Dashboard filter & search
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCatFilter, setSelectedCatFilter] = useState<string>('all');

  // Modals & Panels
  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [saveFolder, setSaveFolder] = useState('Documents');
  const [showAiModal, setShowAiModal] = useState(false);
  const [aiActionType, setAiActionType] = useState<'grammar' | 'generate' | 'tone' | 'summarize'>('grammar');
  const [aiPrompt, setAiPrompt] = useState('');
  const [selectedTone, setSelectedTone] = useState<'business' | 'casual' | 'professional' | 'bullets'>('business');
  const [isAiLoading, setIsAiLoading] = useState(false);
  const [aiStatusMsg, setAiStatusMsg] = useState<string | null>(null);

  // SVG Chart Insertion Modal
  const [showChartModal, setShowChartModal] = useState(false);
  const [chartType, setChartType] = useState<'bar' | 'line' | 'pie'>('bar');
  const [chartTitle, setChartTitle] = useState(() => (isJa ? 'データ推移' : 'Data Trend'));
  const [chartDataStr, setChartDataStr] = useState(() =>
    isJa ? '1Q:100, 2Q:150, 3Q:220, 4Q:300' : 'Q1:100, Q2:150, Q3:220, Q4:300'
  );

  // Image Insertion Modal
  const [showImageModal, setShowImageModal] = useState(false);
  const [imageUrl, setImageUrl] = useState('');

  // Save notes to localStorage
  useEffect(() => {
    try {
      localStorage.setItem('glassium_editor_notes_v2', JSON.stringify(notes));
    } catch {
      // ignore
    }
  }, [notes]);

  // Sync payload on external file open
  useEffect(() => {
    if (payload?.content !== undefined || payload?.fileName !== undefined) {
      const newNote: MemoNote = {
        id: 'file-' + Date.now(),
        title: payload.fileName || (isJa ? '開いたファイル.txt' : 'Opened File.txt'),
        content: payload.content || '',
        category: 'General',
        bgColor: 'dark',
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      setNotes((prev) => [newNote, ...prev]);
      setActiveNoteId(newNote.id);
      setTitle(newNote.title);
      setContent(newNote.content);
      setCategory(newNote.category);
      setBgColor(newNote.bgColor);
      setViewMode('editor');
    }
  }, [payload, isJa]);

  // Open existing note
  const handleOpenNote = (note: MemoNote) => {
    setActiveNoteId(note.id);
    setTitle(note.title);
    setContent(note.content);
    setCategory(note.category);
    setBgColor(note.bgColor);
    setIsSaved(true);
    setViewMode('editor');
  };

  // Create new note with template
  const handleCreateNew = (templateId = 'blank') => {
    const tmpl = TEMPLATES.find((t) => t.id === templateId) || TEMPLATES[0];
    const newNote: MemoNote = {
      id: 'note-' + Date.now(),
      title: isJa ? tmpl.defaultTitle : tmpl.defaultTitleEn,
      content: isJa ? tmpl.content : tmpl.contentEn,
      category: tmpl.category,
      bgColor: tmpl.bgColor,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    setNotes((prev) => [newNote, ...prev]);
    setActiveNoteId(newNote.id);
    setTitle(newNote.title);
    setContent(newNote.content);
    setCategory(newNote.category);
    setBgColor(newNote.bgColor);
    setIsSaved(true);
    setShowTemplateModal(false);
    setViewMode('editor');
  };

  // Save active note changes
  const saveActiveNote = () => {
    if (!activeNoteId) return;
    setNotes((prev) =>
      prev.map((n) =>
        n.id === activeNoteId
          ? {
              ...n,
              title,
              content,
              category,
              bgColor,
              updatedAt: Date.now(),
            }
          : n
      )
    );
    setIsSaved(true);
  };

  // Auto-save debounce
  useEffect(() => {
    if (viewMode !== 'editor' || !activeNoteId) return;
    setIsSaved(false);
    const timer = setTimeout(() => {
      saveActiveNote();
    }, 1200);
    return () => clearTimeout(timer);
  }, [title, content, category, bgColor, viewMode, activeNoteId]);

  // Delete note
  const handleDeleteNote = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setNotes((prev) => prev.filter((n) => n.id !== id));
    if (activeNoteId === id) {
      setViewMode('dashboard');
      setActiveNoteId(null);
    }
  };

  // Toggle pin
  const handleTogglePin = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setNotes((prev) =>
      prev.map((n) => (n.id === id ? { ...n, pinned: !n.pinned } : n))
    );
  };

  // Save file to OS File Explorer
  const handleExportToFileSystem = () => {
    const path =
      saveFolder === 'Downloads' ? ['Downloads'] :
      saveFolder === 'Pictures' ? ['Pictures'] : ['Documents'];
    saveFile(path, title.endsWith('.txt') || title.endsWith('.md') ? title : title + '.md', content);
    setShowSaveModal(false);
    setAiStatusMsg(isJa ? 'OSファイルシステムに保存しました！' : 'Saved to OS File System!');
    setTimeout(() => setAiStatusMsg(null), 3000);
  };

  // Execute AI action via /api/ai/chat
  const handleRunAiAction = async () => {
    setIsAiLoading(true);
    setAiStatusMsg(null);

    let systemPrompt = '';
    let userMsg = '';

    if (aiActionType === 'grammar') {
      systemPrompt = isJa
        ? `あなたはプロフェッショナルな校正者・文章編集者です。提供されたテキストの誤字脱字、文法、表記揺れを正確に修正してください。修正後のテキストのみを出力してください。`
        : `You are a professional proofreader and editor. Fix grammar, spelling, and phrasing in the provided text. Return only the corrected text.`;
      userMsg = isJa ? `以下のテキストを校正してください:\n\n${content}` : `Proofread this text:\n\n${content}`;
    } else if (aiActionType === 'generate') {
      systemPrompt = isJa
        ? `あなたは優秀なAIライティングアシスタントです。指示に従って高品質で読みやすい文章を日本語で生成してください。`
        : `You are a helpful AI writing assistant. Generate clear, well-structured text in English based on the prompt.`;
      userMsg = isJa
        ? `指示: ${aiPrompt}\n\n現在のドキュメントコンテキスト: ${content.slice(0, 500)}`
        : `Prompt: ${aiPrompt}\n\nCurrent document context: ${content.slice(0, 500)}`;
    } else if (aiActionType === 'tone') {
      const toneMap = isJa
        ? {
            business: 'フォーマルで丁寧なビジネス敬語表現',
            casual: 'フレンドリーで親しみやすいカジュアル表現',
            professional: '論理的で洗練されたプロフェッショナル表現',
            bullets: '箇条書きで要点を明快に整理した構成',
          }
        : {
            business: 'formal polite business tone',
            casual: 'friendly conversational casual tone',
            professional: 'clear analytical professional tone',
            bullets: 'concise bullet-point summary',
          };
      systemPrompt = isJa
        ? `以下の文章を「${toneMap[selectedTone]}」へリライトしてください。リライト結果のみを出力してください。`
        : `Rewrite the following text into a ${toneMap[selectedTone]}. Return only the rewritten text.`;
      userMsg = content;
    } else if (aiActionType === 'summarize') {
      systemPrompt = isJa
        ? `以下の文章を要約し、要点を分かりやすく整理してください。`
        : `Summarize the following text concisely into key takeaways.`;
      userMsg = content;
    }

    try {
      const data = await requestAIChat({
        message: `${systemPrompt}\n\n${userMsg}`,
      });
      const reply = data.reply || '';
      if (reply) {
        if (aiActionType === 'generate') {
          setContent((prev) => (prev ? prev + '\n\n' + reply : reply));
        } else {
          setContent(reply);
        }
        setAiStatusMsg(isJa ? '✨ AI処理が完了し、ドキュメントに反映されました！' : '✨ AI changes applied to document!');
      } else {
        throw new Error('Empty response');
      }
    } catch {
      // Fallback to local grammar engine
      if (aiActionType === 'grammar') {
        const { corrected, changes } = fallbackCorrectGrammar(content, isJa);
        setContent(corrected);
        setAiStatusMsg(
          isJa ? `✨ オフラインAI校正完了: ${changes.join(' / ')}` : `✨ Offline check complete: ${changes.join(' / ')}`
        );
      } else {
        setAiStatusMsg(
          isJa ? '⚠️ AIサーバー接続エラー。ネットワークをご確認ください。' : '⚠️ AI server connection error. Check network settings.'
        );
      }
    } finally {
      setIsAiLoading(false);
      setShowAiModal(false);
      setTimeout(() => setAiStatusMsg(null), 4000);
    }
  };

  // Insert Chart code into note
  const handleInsertChart = () => {
    const chartTag = `\n\n[CHART:${chartType}|${chartTitle}|${chartDataStr}]\n\n`;
    setContent((prev) => prev + chartTag);
    setShowChartModal(false);
  };

  // Insert Image into note
  const handleInsertImage = () => {
    if (!imageUrl) return;
    const imgTag = `\n\n![${isJa ? '画像' : 'Image'}](${imageUrl})\n\n`;
    setContent((prev) => prev + imgTag);
    setImageUrl('');
    setShowImageModal(false);
  };

  // File Upload handler for images
  const handleImageFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      const dataUrl = evt.target?.result as string;
      if (dataUrl) {
        const imgTag = `\n\n![${isJa ? 'アップロード画像' : 'Uploaded Image'}](${dataUrl})\n\n`;
        setContent((prev) => prev + imgTag);
        setShowImageModal(false);
      }
    };
    reader.readAsDataURL(file);
  };

  // Filtered notes for Dashboard
  const filteredNotes = useMemo(() => {
    return notes.filter((n) => {
      const matchesCat = selectedCatFilter === 'all' || n.category === selectedCatFilter;
      const matchesQuery =
        !searchQuery ||
        n.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        n.content.toLowerCase().includes(searchQuery.toLowerCase());
      return matchesCat && matchesQuery;
    });
  }, [notes, selectedCatFilter, searchQuery]);

  // Current theme config
  const currentTheme = BG_THEMES[bgColor] || BG_THEMES.dark;

  const isSideDock = viewMode === 'editor' || forceSideDock;
  const noteSpring = { type: 'spring' as const, stiffness: 400, damping: 32, mass: 0.85 };

  return (
    <LayoutGroup id="notepad-hyperos-morph">
      <div
        className={`relative flex h-full w-full min-w-0 min-h-0 flex-col font-sans overflow-hidden ${
          isLight ? 'bg-slate-100/90 text-slate-900' : 'bg-zinc-950/90 text-white'
        }`}
      >
        {/* Dynamic Status / Notification Banner */}
        <AnimatePresence>
          {aiStatusMsg && (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className="mx-3 mt-2.5 px-4 py-2 rounded-[18px] bg-gradient-to-r from-violet-600/90 to-brand-600/90 text-white text-xs font-medium flex items-center justify-between border border-white/15 z-30 shadow-lg"
            >
              <div className="flex items-center gap-2">
                <Icon name="Sparkles" size={14} className="text-yellow-300 animate-pulse" />
                <span>{aiStatusMsg}</span>
              </div>
              <button onClick={() => setAiStatusMsg(null)} className="hover:opacity-75 cursor-pointer">
                <Icon name="X" size={14} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Detached Floating Liquid Glass Top Navigation Bar */}
        <div className="mx-3 mt-2.5 mb-1.5 os-floating-glass-bar rounded-[22px] flex items-center justify-between px-4 py-1.5 text-xs shrink-0 z-20">
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => setViewMode('dashboard')}
              className={`px-3 py-1.5 rounded-xl font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'dashboard'
                  ? isLight
                    ? 'bg-white/90 text-sky-800 shadow-sm border border-slate-900/10'
                    : 'bg-white/15 text-cyan-200 border border-white/15'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              <Icon name="FileText" size={14} /> {isJa ? 'メモ一覧' : 'Notes'}
            </button>
            {activeNoteId && (
              <button
                onClick={() => setViewMode('editor')}
                className={`px-3 py-1.5 rounded-xl font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                  viewMode === 'editor'
                    ? isLight
                      ? 'bg-white/90 text-sky-800 shadow-sm border border-slate-900/10'
                      : 'bg-white/15 text-cyan-200 border border-white/15'
                    : 'opacity-70 hover:opacity-100'
                }`}
              >
                <Icon name="PenTool" size={14} /> {isJa ? `編集 (${title || '無題'})` : `Edit (${title || 'Untitled'})`}
              </button>
            )}
            <button
              onClick={() => setViewMode('wordcount')}
              className={`px-3 py-1.5 rounded-xl font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'wordcount'
                  ? isLight
                    ? 'bg-white/90 text-sky-800 shadow-sm border border-slate-900/10'
                    : 'bg-white/15 text-cyan-200 border border-white/15'
                  : 'opacity-70 hover:opacity-100'
              }`}
            >
              <Icon name="Layers" size={14} /> {isJa ? '文字数・差分解析' : 'Word Count & Diff'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowTemplateModal(true)}
              className="px-2.5 py-1.5 rounded-xl os-glass-btn flex items-center gap-1.5 cursor-pointer"
            >
              <Icon name="Grid3x3" size={13} />
              <span className="hidden sm:inline">{isJa ? 'テンプレート' : 'Templates'}</span>
            </button>
            <button
              onClick={() => handleCreateNew('blank')}
              className="px-3 py-1.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold transition flex items-center gap-1 cursor-pointer"
            >
              <Icon name="Plus" size={14} />
              <span>{isJa ? '新規メモ' : 'New Note'}</span>
            </button>
          </div>
        </div>

      {/* ========================================================================= */}
      {/* 1. DASHBOARD VIEW (Borderless Hairline Layout)                            */}
      {/* ========================================================================= */}
      {viewMode === 'dashboard' && (
        <div className="flex-1 flex flex-col min-h-0 overflow-y-auto custom-scrollbar px-6 py-5 space-y-6">
          {/* Quick Start Templates Section (Hairline Divided) */}
          <div className="border-b border-white/10 pb-5">
            <h2 className="text-xs font-medium text-white/50 mb-3">
              {isJa ? 'テンプレートから作成' : 'Start from Template'}
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 divide-x divide-white/10 border-t border-b border-white/10">
              {TEMPLATES.map((tmpl) => (
                <button
                  key={tmpl.id}
                  onClick={() => handleCreateNew(tmpl.id)}
                  className="flex flex-col items-start p-3.5 hover:bg-white/[0.04] text-left transition group"
                >
                  <Icon name={tmpl.icon} size={16} className="text-cyan-400 mb-2" />
                  <span className="text-xs font-semibold text-white group-hover:text-cyan-300 transition line-clamp-1">
                    {isJa ? tmpl.name : tmpl.nameEn}
                  </span>
                  <span className="text-[10px] text-white/45 line-clamp-2 mt-1">
                    {isJa ? tmpl.desc : tmpl.descEn}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Filter Bar & Search (Hairline) */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-2">
            <div className="flex items-center gap-4 overflow-x-auto no-scrollbar">
              {[
                { id: 'all', label: isJa ? 'すべて' : 'All' },
                { id: 'General', label: isJa ? '全般' : 'General' },
                { id: 'Meeting', label: isJa ? '議事録' : 'Meeting' },
                { id: 'Journal', label: isJa ? '日報' : 'Journal' },
                { id: 'Brainstorm', label: isJa ? 'アイデア' : 'Ideas' },
                { id: 'Project', label: isJa ? '計画' : 'Project' },
                { id: 'TechSpec', label: isJa ? '仕様書' : 'Tech Spec' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setSelectedCatFilter(tab.id)}
                  className={`py-1.5 border-b-2 text-xs font-medium whitespace-nowrap transition-colors ${
                    selectedCatFilter === tab.id
                      ? 'border-cyan-400 text-cyan-300 font-semibold'
                      : 'border-transparent text-white/55 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 border-b border-white/20 pb-1 w-56">
              <Icon name="Search" size={13} className="text-white/40" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isJa ? 'メモを検索...' : 'Search notes...'}
                className="w-full bg-transparent text-xs text-white placeholder-white/40 outline-none"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="text-white/40 hover:text-white"
                >
                  <Icon name="X" size={12} />
                </button>
              )}
            </div>
          </div>

          {/* Memo Notes Hairline List */}
          <div className="flex-1">
            {filteredNotes.length === 0 ? (
              <div className="py-12 text-center border-b border-white/10">
                <p className="text-sm font-medium text-white/60">
                  {isJa ? 'メモが見つかりません' : 'No notes found'}
                </p>
                <p className="text-xs text-white/40 mt-1">
                  {isJa
                    ? '右上の「新規メモ作成」からドキュメントを作成できます。'
                    : 'Click "New Note" above to create a document.'}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/10 border-b border-white/10">
                {filteredNotes.map((note) => (
                  <div
                    key={note.id}
                    onClick={() => handleOpenNote(note)}
                    className="flex items-center justify-between py-4 px-2 hover:bg-white/[0.04] cursor-pointer transition group"
                  >
                    <div className="min-w-0 flex-1 pr-6">
                      <div className="flex items-center gap-3 mb-1">
                        <span className="text-sm font-semibold text-white group-hover:text-cyan-300 transition truncate">
                          {note.title}
                        </span>
                        <span className="text-[11px] font-mono text-white/45 shrink-0">
                          {note.category}
                        </span>
                        {note.pinned && (
                          <span className="text-[10px] text-amber-400 font-medium shrink-0">
                            {isJa ? '固定済み' : 'Pinned'}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-white/55 truncate font-mono">
                        {note.content.replace(/#+|\*+|`+|\[CHART:[^\]]+\]/g, '').trim() ||
                          (isJa ? '（内容なし）' : '(Empty)')}
                      </p>
                    </div>

                    <div className="flex items-center gap-4 shrink-0 text-xs text-white/45">
                      <span className="font-mono">
                        {new Date(note.updatedAt).toLocaleDateString(isJa ? 'ja-JP' : 'en-US')}
                      </span>
                      <button
                        onClick={(e) => handleTogglePin(note.id, e)}
                        className={`p-1 hover:text-white ${note.pinned ? 'text-amber-400' : 'text-white/35'}`}
                        title={note.pinned ? (isJa ? 'ピン留め解除' : 'Unpin') : isJa ? 'ピン留め' : 'Pin'}
                      >
                        <Icon name="Pin" size={13} />
                      </button>
                      <button
                        onClick={(e) => handleDeleteNote(note.id, e)}
                        className="p-1 text-white/35 hover:text-rose-400"
                        title={isJa ? '削除' : 'Delete'}
                      >
                        <Icon name="Trash2" size={13} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 1B. WORD COUNT & TEXT DIFF ANALYZER VIEW                                  */}
      {/* ========================================================================= */}
      {viewMode === 'wordcount' && (
        <div className="flex-1 min-h-0 overflow-hidden">
          <WordCountDiffView />
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. EDITOR VIEW                                                            */}
      {/* ========================================================================= */}
      {viewMode === 'editor' && (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Floating Liquid Glass Editor Toolbar */}
          <div className="mx-3 mb-1.5 os-floating-glass-bar rounded-[20px] flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 shrink-0 z-10">
            {/* Left: Back & Title Edit */}
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <button
                onClick={() => {
                  saveActiveNote();
                  setViewMode('dashboard');
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium text-white transition shrink-0"
              >
                <Icon name="ChevronLeft" size={14} />
                {isJa ? '一覧へ' : 'Back'}
              </button>

              <div className="h-4 w-[1px] bg-white/10 shrink-0" />

              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={isJa ? 'ドキュメントタイトル...' : 'Document title...'}
                className="bg-transparent border-b border-transparent hover:border-white/20 focus:border-brand-400 px-1 py-0.5 text-xs font-bold text-white outline-none min-w-[140px] max-w-[280px] truncate"
              />

              <span className="text-[10px] text-white/40 shrink-0">
                {isSaved ? (
                  <span className="text-emerald-400 flex items-center gap-1">
                    <Icon name="Check" size={10} /> {isJa ? '保存済み' : 'Saved'}
                  </span>
                ) : (
                  <span className="text-amber-400">{isJa ? '自動保存中...' : 'Saving...'}</span>
                )}
              </span>
            </div>

            {/* Right: Actions, AI, Paper Color, Chart, Save */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {/* Paper Background Color Selector */}
              <div className="flex items-center gap-1 bg-white/5 p-1 rounded-xl border border-white/10">
                <span className="text-[10px] text-white/50 px-1">{isJa ? '背景:' : 'Paper:'}</span>
                {(Object.keys(BG_THEMES) as Array<MemoNote['bgColor']>).map((key) => (
                  <button
                    key={key}
                    onClick={() => setBgColor(key)}
                    className={`w-4 h-4 rounded-full border transition ${
                      bgColor === key ? 'scale-125 border-white ring-2 ring-brand-400/50' : 'border-white/30 hover:scale-110'
                    }`}
                    style={{
                      backgroundColor:
                        key === 'dark' ? '#09090b' :
                        key === 'white' ? '#f4f4f5' :
                        key === 'amber' ? '#fef3c7' :
                        key === 'slate' ? '#0f172a' :
                        key === 'mint' ? '#064e3b' : '#4c1d95',
                    }}
                    title={isJa ? BG_THEMES[key].labelJa : BG_THEMES[key].label}
                  />
                ))}
              </div>

              {/* AI Assistant Button */}
              <button
                onClick={() => setShowAiModal(true)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-gradient-to-r from-violet-600 to-brand-500 hover:from-violet-500 hover:to-brand-400 text-xs font-semibold text-white shadow-md transition active:scale-95"
              >
                <Icon name="Sparkles" size={12} className="text-yellow-300" />
                {isJa ? 'AIアシスタント' : 'AI Assistant'}
              </button>

              {/* Insert SVG Chart */}
              <button
                onClick={() => setShowChartModal(true)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs text-white transition"
                title={isJa ? 'SVGグラフを挿入' : 'Insert SVG Chart'}
              >
                <Icon name="Activity" size={12} className="text-cyan-300" />
                {isJa ? 'グラフ' : 'Chart'}
              </button>

              {/* Insert Image */}
              <button
                onClick={() => setShowImageModal(true)}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs text-white transition"
                title={isJa ? '画像を挿入' : 'Insert Image'}
              >
                <Icon name="ImageIcon" size={12} className="text-emerald-300" />
                {isJa ? '画像' : 'Image'}
              </button>

              {/* Export to OS */}
              <button
                onClick={() => setShowSaveModal(true)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-brand-500 hover:bg-brand-400 text-xs font-semibold text-white transition active:scale-95"
              >
                <Icon name="Save" size={12} />
                {isJa ? 'エクスポート' : 'Export'}
              </button>
            </div>
          </div>

          {/* Floating Liquid Glass AI Quick Toolbar */}
          <div className="mx-3 mb-1.5 os-floating-glass-bar rounded-[18px] flex items-center gap-2 px-3.5 py-1.5 text-xs overflow-x-auto no-scrollbar shrink-0 z-10">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-violet-300 flex items-center gap-1 shrink-0">
              <Icon name="Sparkles" size={10} /> {isJa ? 'クイックAI:' : 'Quick AI:'}
            </span>

            <button
              onClick={() => {
                setAiActionType('grammar');
                handleRunAiAction();
              }}
              disabled={isAiLoading}
              className="px-2.5 py-1 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 border border-violet-400/30 text-[11px] font-medium transition shrink-0 flex items-center gap-1"
            >
              {isJa ? '🪄 文法校正' : '🪄 Fix Grammar'}
            </button>

            <button
              onClick={() => {
                setAiActionType('tone');
                setSelectedTone('business');
                handleRunAiAction();
              }}
              disabled={isAiLoading}
              className="px-2.5 py-1 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 border border-violet-400/30 text-[11px] font-medium transition shrink-0"
            >
              {isJa ? '💼 ビジネス調に変換' : '💼 Business Tone'}
            </button>

            <button
              onClick={() => {
                setAiActionType('tone');
                setSelectedTone('bullets');
                handleRunAiAction();
              }}
              disabled={isAiLoading}
              className="px-2.5 py-1 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 border border-violet-400/30 text-[11px] font-medium transition shrink-0"
            >
              {isJa ? '📋 箇条書きに要約' : '📋 Bullet Summary'}
            </button>

            <button
              onClick={() => {
                setAiActionType('generate');
                setShowAiModal(true);
              }}
              disabled={isAiLoading}
              className="px-2.5 py-1 rounded-lg bg-violet-500/20 hover:bg-violet-500/30 text-violet-200 border border-violet-400/30 text-[11px] font-medium transition shrink-0"
            >
              {isJa ? '✍️ 続きをAI生成' : '✍️ AI Continue'}
            </button>
          </div>

          {/* Main Editor Body Container */}
          <div className={`flex-1 flex flex-col md:flex-row min-h-0 ${currentTheme.bgClass} transition-colors duration-300 overflow-hidden`}>
            {/* Left: Raw Text Area */}
            <div className="flex-1 flex flex-col min-h-0 border-r border-current/10">
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={
                  isJa
                    ? 'ここにテキストを自由に入力してください... (AIアシスタントやグラフ挿入も利用可能です)'
                    : 'Start writing freely... (Use AI Assistant or insert SVG charts anytime)'
                }
                className={`flex-1 w-full resize-none p-6 text-sm outline-none leading-relaxed bg-transparent ${currentTheme.textClass}`}
                spellCheck={false}
              />
            </div>

            {/* Right / Inline SVG Chart & Image Dynamic Preview Panel */}
            <div className="w-full md:w-80 border-t md:border-t-0 border-current/10 bg-black/20 flex flex-col min-h-0 overflow-y-auto custom-scrollbar p-4 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-current/10 text-xs font-bold opacity-80">
                <span className="flex items-center gap-1.5">
                  <Icon name="Eye" size={14} /> {isJa ? 'リアルタイム・プレビュー' : 'Live Preview'}
                </span>
                <span className="text-[10px] font-mono opacity-60">
                  {isJa ? 'SVGグラフ＆画像' : 'SVG Charts & Assets'}
                </span>
              </div>

              {/* Render dynamic charts found in content */}
              <RenderEmbeddedCharts content={content} isJa={isJa} />

              {/* Render dynamic images found in content */}
              <RenderEmbeddedImages content={content} isJa={isJa} />
            </div>
          </div>

          {/* Status Bar */}
          <div className="flex items-center justify-between px-4 py-1.5 border-t border-white/10 bg-black/60 text-[11px] text-white/50">
            <div className="flex items-center gap-3">
              <span>{isJa ? `文字数: ${content.length}` : `Chars: ${content.length}`}</span>
              <span>{isJa ? `行数: ${content.split('\n').length}` : `Lines: ${content.split('\n').length}`}</span>
              <span>
                {isJa
                  ? `読了目安: ${Math.max(1, Math.ceil(content.length / 400))} 分`
                  : `Read time: ${Math.max(1, Math.ceil(content.length / 400))} min`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono">
                {isJa ? `テーマ: ${currentTheme.labelJa}` : `Theme: ${currentTheme.label}`}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 3. TEMPLATE SELECTION MODAL                                               */}
      {/* ========================================================================= */}
      {showTemplateModal && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-md flex items-center justify-center z-50 p-4"
          onClick={() => setShowTemplateModal(false)}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="glass-panel rounded-3xl p-6 w-full max-w-2xl border border-white/20 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Icon name="Sparkles" size={18} className="text-yellow-400" />
                {isJa ? 'テンプレートを選択' : 'Choose Template'}
              </h3>
              <button
                onClick={() => setShowTemplateModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-white/60 hover:text-white"
              >
                <Icon name="X" size={16} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-h-[60vh] overflow-y-auto custom-scrollbar pr-1">
              {TEMPLATES.map((tmpl) => (
                <button
                  key={tmpl.id}
                  onClick={() => handleCreateNew(tmpl.id)}
                  className="flex flex-col items-start p-4 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 hover:border-brand-400/50 text-left transition group"
                >
                  <div className="flex items-center gap-2.5 mb-2">
                    <div className="p-2 rounded-xl bg-brand-500/20 text-brand-300 border border-brand-500/30">
                      <Icon name={tmpl.icon} size={18} />
                    </div>
                    <span className="text-sm font-bold text-white group-hover:text-brand-300 transition">
                      {isJa ? tmpl.name : tmpl.nameEn}
                    </span>
                  </div>
                  <p className="text-xs text-white/60 line-clamp-2">{isJa ? tmpl.desc : tmpl.descEn}</p>
                </button>
              ))}
            </div>
          </motion.div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 4. AI ASSISTANT MODAL                                                     */}
      {/* ========================================================================= */}
      {showAiModal && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-md flex items-center justify-center z-50 p-4"
          onClick={() => setShowAiModal(false)}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="glass-panel rounded-3xl p-6 w-full max-w-lg border border-violet-500/30 shadow-2xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Icon name="Sparkles" size={18} className="text-yellow-400" />
                {isJa ? 'Gemini 3.8 Flash AI アシスタント' : 'Gemini 3.8 Flash AI Assistant'}
              </h3>
              <button
                onClick={() => setShowAiModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-white/60 hover:text-white"
              >
                <Icon name="X" size={16} />
              </button>
            </div>

            {/* AI Action Tabs */}
            <div className="grid grid-cols-4 gap-1 bg-white/5 p-1 rounded-xl border border-white/10 text-xs">
              {[
                { id: 'grammar', label: isJa ? '🪄 校正' : '🪄 Proofread' },
                { id: 'generate', label: isJa ? '✍️ 生成' : '✍️ Generate' },
                { id: 'tone', label: isJa ? '🎭 トーン' : '🎭 Tone' },
                { id: 'summarize', label: isJa ? '🔍 要約' : '🔍 Summarize' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setAiActionType(tab.id as typeof aiActionType)}
                  className={`py-1.5 rounded-lg font-medium transition ${
                    aiActionType === tab.id
                      ? 'bg-violet-600 text-white shadow-md'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Sub-options depending on action type */}
            {aiActionType === 'generate' && (
              <div>
                <label className="block text-xs text-white/70 mb-1 font-medium">
                  {isJa ? '生成のプロンプト・指示を入力してください:' : 'Enter a generation prompt or instruction:'}
                </label>
                <textarea
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  placeholder={
                    isJa
                      ? '例: 「新製品発表のメール文面を作成してください」「このテーマに関するメリットとデメリットを提案してください」'
                      : 'e.g. "Draft a product launch email" or "List the pros and cons of this topic"'
                  }
                  className="w-full h-24 p-3 rounded-xl bg-black/40 border border-white/15 text-xs text-white outline-none focus:border-violet-400 resize-none"
                />
              </div>
            )}

            {aiActionType === 'tone' && (
              <div>
                <label className="block text-xs text-white/70 mb-2 font-medium">
                  {isJa ? '変換するスタイル・トーンを選択:' : 'Choose a tone or style:'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'business', label: isJa ? '💼 ビジネス調' : '💼 Business Formal' },
                    { id: 'casual', label: isJa ? '😊 カジュアル調' : '😊 Friendly Casual' },
                    { id: 'professional', label: isJa ? '🎓 プロフェッショナル調' : '🎓 Professional' },
                    { id: 'bullets', label: isJa ? '📋 箇条書き整理' : '📋 Bullet Summary' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setSelectedTone(t.id as typeof selectedTone)}
                      className={`p-2.5 rounded-xl border text-xs text-left transition ${
                        selectedTone === t.id
                          ? 'bg-violet-600/30 border-violet-400 text-white font-semibold'
                          : 'bg-white/5 border-white/10 text-white/70 hover:bg-white/10'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {aiActionType === 'grammar' && (
              <p className="text-xs text-white/60 leading-relaxed bg-white/5 p-3 rounded-xl border border-white/10">
                {isJa
                  ? 'ドキュメント全体の誤字脱字、文法エラー、助詞の誤用を AI が自動分析して修整します。'
                  : 'AI automatically analyzes and fixes typos, grammar issues, and phrasing across the entire document.'}
              </p>
            )}

            {aiActionType === 'summarize' && (
              <p className="text-xs text-white/60 leading-relaxed bg-white/5 p-3 rounded-xl border border-white/10">
                {isJa
                  ? '長文テキストの要点を抽出し、簡潔で分かりやすい要約文を作成します。'
                  : 'Extracts key points from long text to create a concise, clear summary.'}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowAiModal(false)}
                className="px-4 py-2 rounded-xl text-xs text-white/70 hover:bg-white/10 transition"
              >
                {isJa ? 'キャンセル' : 'Cancel'}
              </button>
              <button
                onClick={handleRunAiAction}
                disabled={isAiLoading}
                className="px-5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-violet-600 to-brand-500 hover:from-violet-500 hover:to-brand-400 text-white shadow-lg transition active:scale-95 disabled:opacity-50 flex items-center gap-1.5"
              >
                {isAiLoading ? (
                  <>
                    <Icon name="RefreshCw" size={14} className="animate-spin" />
                    {isJa ? '処理中...' : 'Processing...'}
                  </>
                ) : (
                  <>
                    <Icon name="Sparkles" size={14} />
                    {isJa ? 'AIで実行する' : 'Run with AI'}
                  </>
                )}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 5. SVG CHART BUILDER MODAL                                                */}
      {/* ========================================================================= */}
      {showChartModal && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-md flex items-center justify-center z-50 p-4"
          onClick={() => setShowChartModal(false)}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="glass-panel rounded-3xl p-6 w-full max-w-md border border-cyan-500/30 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Icon name="Activity" size={18} className="text-cyan-400" />
                {isJa ? 'SVG グラフの作成と挿入' : 'Create & Insert SVG Chart'}
              </h3>
              <button
                onClick={() => setShowChartModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-white/60 hover:text-white"
              >
                <Icon name="X" size={16} />
              </button>
            </div>

            <div>
              <label className="block text-xs text-white/70 mb-1 font-medium">
                {isJa ? 'グラフタイプ:' : 'Chart Type:'}
              </label>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: 'bar', label: isJa ? '📊 棒グラフ' : '📊 Bar' },
                  { id: 'line', label: isJa ? '📈 折れ線' : '📈 Line' },
                  { id: 'pie', label: isJa ? '🥧 円グラフ' : '🥧 Pie' },
                ].map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setChartType(t.id as typeof chartType)}
                    className={`p-2 rounded-xl text-xs font-semibold border transition ${
                      chartType === t.id
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                        : 'bg-white/5 border-white/10 text-white/60 hover:text-white'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-white/70 mb-1 font-medium">
                {isJa ? 'グラフタイトル:' : 'Chart Title:'}
              </label>
              <input
                type="text"
                value={chartTitle}
                onChange={(e) => setChartTitle(e.target.value)}
                className="w-full px-3 py-1.5 rounded-xl bg-black/40 border border-white/15 text-xs text-white outline-none focus:border-cyan-400"
              />
            </div>

            <div>
              <label className="block text-xs text-white/70 mb-1 font-medium">
                {isJa ? 'データ項目と数値 (形式: 項目:数値, 項目:数値):' : 'Data entries (format: Label:Value, Label:Value):'}
              </label>
              <input
                type="text"
                value={chartDataStr}
                onChange={(e) => setChartDataStr(e.target.value)}
                placeholder={isJa ? '例: 1月:100, 2月:250, 3月:180' : 'e.g. Jan:100, Feb:250, Mar:180'}
                className="w-full px-3 py-1.5 rounded-xl bg-black/40 border border-white/15 text-xs text-white outline-none focus:border-cyan-400 font-mono"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowChartModal(false)}
                className="px-4 py-2 rounded-xl text-xs text-white/70 hover:bg-white/10 transition"
              >
                {isJa ? 'キャンセル' : 'Cancel'}
              </button>
              <button
                onClick={handleInsertChart}
                className="px-5 py-2 rounded-xl text-xs font-semibold bg-cyan-500 hover:bg-cyan-400 text-black transition active:scale-95"
              >
                {isJa ? 'グラフを挿入' : 'Insert Chart'}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 6. IMAGE INSERTION MODAL                                                  */}
      {/* ========================================================================= */}
      {showImageModal && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-md flex items-center justify-center z-50 p-4"
          onClick={() => setShowImageModal(false)}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="glass-panel rounded-3xl p-6 w-full max-w-md border border-emerald-500/30 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="text-base font-bold text-white flex items-center gap-2">
                <Icon name="ImageIcon" size={18} className="text-emerald-400" />
                {isJa ? '画像の挿入' : 'Insert Image'}
              </h3>
              <button
                onClick={() => setShowImageModal(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-white/60 hover:text-white"
              >
                <Icon name="X" size={16} />
              </button>
            </div>

            <div>
              <label className="block text-xs text-white/70 mb-1 font-medium">
                {isJa ? '画像ファイルアップロード:' : 'Upload Image File:'}
              </label>
              <input
                type="file"
                accept="image/*"
                onChange={handleImageFileUpload}
                className="w-full text-xs text-white/70 file:mr-3 file:py-1.5 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-emerald-500/20 file:text-emerald-300 hover:file:bg-emerald-500/30 cursor-pointer"
              />
            </div>

            <div className="relative flex items-center py-2">
              <div className="flex-grow border-t border-white/10"></div>
              <span className="flex-shrink mx-2 text-[10px] text-white/40 uppercase font-mono">
                {isJa ? 'または URL 指定' : 'OR SPECIFY URL'}
              </span>
              <div className="flex-grow border-t border-white/10"></div>
            </div>

            <div>
              <label className="block text-xs text-white/70 mb-1 font-medium">
                {isJa ? '画像 URL:' : 'Image URL:'}
              </label>
              <input
                type="text"
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-1.5 rounded-xl bg-black/40 border border-white/15 text-xs text-white outline-none focus:border-emerald-400"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowImageModal(false)}
                className="px-4 py-2 rounded-xl text-xs text-white/70 hover:bg-white/10 transition"
              >
                {isJa ? 'キャンセル' : 'Cancel'}
              </button>
              <button
                onClick={handleInsertImage}
                disabled={!imageUrl}
                className="px-5 py-2 rounded-xl text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-black transition active:scale-95 disabled:opacity-40"
              >
                {isJa ? 'URLから挿入' : 'Insert from URL'}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 7. SAVE TO OS EXPORT MODAL                                                */}
      {/* ========================================================================= */}
      {showSaveModal && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-md flex items-center justify-center z-50 p-4"
          onClick={() => setShowSaveModal(false)}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="glass-panel rounded-3xl p-6 w-full max-w-sm border border-brand-500/30 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <Icon name="Save" size={18} className="text-brand-400" />
              {isJa ? 'OSファイルシステムに保存' : 'Save to OS File System'}
            </h3>

            <div>
              <label className="block text-xs text-white/70 mb-1 font-medium">
                {isJa ? 'ファイル名:' : 'File Name:'}
              </label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-1.5 rounded-xl bg-black/40 border border-white/15 text-xs text-white outline-none focus:border-brand-400"
              />
            </div>

            <div>
              <label className="block text-xs text-white/70 mb-1 font-medium">
                {isJa ? '保存場所:' : 'Destination:'}
              </label>
              <select
                value={saveFolder}
                onChange={(e) => setSaveFolder(e.target.value)}
                className="w-full px-3 py-1.5 rounded-xl bg-black/40 border border-white/15 text-xs text-white outline-none focus:border-brand-400"
              >
                <option value="Documents">{isJa ? 'ドキュメント' : 'Documents'}</option>
                <option value="Downloads">{isJa ? 'ダウンロード' : 'Downloads'}</option>
                <option value="Pictures">{isJa ? 'ピクチャ' : 'Pictures'}</option>
              </select>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowSaveModal(false)}
                className="px-4 py-2 rounded-xl text-xs text-white/70 hover:bg-white/10 transition"
              >
                {isJa ? 'キャンセル' : 'Cancel'}
              </button>
              <button
                onClick={handleExportToFileSystem}
                className="px-5 py-2 rounded-xl text-xs font-semibold bg-brand-500 hover:bg-brand-400 text-white shadow-md transition active:scale-95"
              >
                {isJa ? '保存実行' : 'Save'}
              </button>
            </div>
          </motion.div>
        </div>
      )}

      {/* HyperOS 4 Dynamic Morphing Action Dock (Bottom Floating Bar in Dashboard <-> Right-Edge Side Dock in Editor) */}
      {isSideDock ? (
        <motion.div
          layout
          layoutId="notepad-morph-dock"
          transition={noteSpring}
          className="absolute right-3 top-1/2 -translate-y-1/2 z-30 os-floating-glass-bar rounded-[24px] p-1.5 flex flex-col items-center gap-1.5"
        >
          {viewMode === 'editor' ? (
            <>
              <button
                type="button"
                onClick={() => setShowAiModal(true)}
                className="w-9 h-9 rounded-xl bg-violet-500/25 border border-violet-400/40 flex items-center justify-center cursor-pointer"
                title={isJa ? 'AIアシスタント' : 'AI Assistant'}
              >
                <Icon name="Sparkles" size={15} className="text-violet-300" />
              </button>
              <button
                type="button"
                onClick={() => setShowChartModal(true)}
                className="w-9 h-9 rounded-xl os-glass-btn flex items-center justify-center cursor-pointer"
                title={isJa ? 'SVGグラフを挿入' : 'Insert Chart'}
              >
                <Icon name="Activity" size={15} />
              </button>
              <button
                type="button"
                onClick={() => setShowImageModal(true)}
                className="w-9 h-9 rounded-xl os-glass-btn flex items-center justify-center cursor-pointer"
                title={isJa ? '画像を挿入' : 'Insert Image'}
              >
                <Icon name="ImageIcon" size={15} />
              </button>
              <button
                type="button"
                onClick={() => setShowSaveModal(true)}
                className="w-9 h-9 rounded-xl os-glass-btn flex items-center justify-center cursor-pointer"
                title={isJa ? 'エクスポート' : 'Export'}
              >
                <Icon name="Save" size={15} />
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleCreateNew('blank')}
                className="w-9 h-9 rounded-xl bg-cyan-500/25 border border-cyan-400/40 flex items-center justify-center cursor-pointer"
                title={isJa ? '新規メモ' : 'New Note'}
              >
                <Icon name="Plus" size={15} />
              </button>
              <button
                type="button"
                onClick={() => setShowTemplateModal(true)}
                className="w-9 h-9 rounded-xl os-glass-btn flex items-center justify-center cursor-pointer"
                title={isJa ? 'テンプレート' : 'Templates'}
              >
                <Icon name="Grid3x3" size={15} />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('wordcount')}
                className="w-9 h-9 rounded-xl os-glass-btn flex items-center justify-center cursor-pointer"
                title={isJa ? '文字数・差分解析' : 'Word Count'}
              >
                <Icon name="Layers" size={15} />
              </button>
              <button
                type="button"
                onClick={() => setForceSideDock(false)}
                className="w-9 h-7 rounded-xl os-glass-btn flex items-center justify-center opacity-70 hover:opacity-100 cursor-pointer"
                title={isJa ? '下部バーへ戻す' : 'Morph to Bottom Bar'}
              >
                <Icon name="X" size={12} />
              </button>
            </>
          )}
        </motion.div>
      ) : (
        <motion.div
          layout
          layoutId="notepad-morph-dock"
          transition={noteSpring}
          className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 os-floating-glass-bar rounded-[22px] px-2.5 py-1.5 flex items-center gap-1.5 text-[11px]"
        >
          <button
            type="button"
            onClick={() => handleCreateNew('blank')}
            className="px-2.5 py-1 rounded-xl bg-cyan-500/20 border border-cyan-400/35 flex items-center gap-1.5 font-semibold cursor-pointer whitespace-nowrap"
          >
            <Icon name="Plus" size={13} />
            <span>{isJa ? '新規メモ' : 'New Note'}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowTemplateModal(true)}
            className="px-2.5 py-1 rounded-xl os-glass-btn flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Icon name="Grid3x3" size={13} />
            <span>{isJa ? 'テンプレート' : 'Templates'}</span>
          </button>
          <button
            type="button"
            onClick={() => setForceSideDock(true)}
            className="w-7 h-7 rounded-xl os-glass-btn flex items-center justify-center cursor-pointer"
            title={isJa ? '右サイドドックへ変形' : 'Morph to Side Dock'}
          >
            <Icon name="Layout" size={13} />
          </button>
        </motion.div>
      )}
    </div>
    </LayoutGroup>
  );
}

// =========================================================================
// HELPER COMPONENT: Render Embedded SVG Charts directly from markdown tags
// =========================================================================
function RenderEmbeddedCharts({ content, isJa }: { content: string; isJa: boolean }) {
  const chartMatches = useMemo(() => {
    const matches: Array<{ type: 'bar' | 'line' | 'pie'; title: string; items: Array<{ label: string; val: number }> }> = [];
    const regex = /\[CHART:(bar|line|pie)\|([^|]+)\|([^\]]+)\]/g;
    let match;
    while ((match = regex.exec(content)) !== null) {
      const type = match[1] as 'bar' | 'line' | 'pie';
      const title = match[2].trim();
      const rawData = match[3].split(',');
      const items = rawData
        .map((d) => {
          const [label, valStr] = d.split(':');
          return { label: label?.trim() || (isJa ? '項目' : 'Item'), val: parseFloat(valStr?.trim() || '0') };
        })
        .filter((i) => !isNaN(i.val));

      matches.push({ type, title, items });
    }
    return matches;
  }, [content, isJa]);

  if (chartMatches.length === 0) {
    return (
      <div className="p-4 rounded-xl bg-white/5 border border-white/10 text-center text-xs text-white/40">
        <Icon name="Activity" size={24} className="mx-auto mb-2 opacity-30" />
        {isJa ? 'グラフ埋め込みはありません' : 'No embedded charts'}
        <p className="text-[10px] opacity-60 mt-1">
          {isJa ? '上部の「グラフ」ボタンから追加できます。' : 'Add one using the Chart button above.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {chartMatches.map((chart, idx) => {
        const maxVal = Math.max(...chart.items.map((i) => i.val), 1);
        const totalVal = chart.items.reduce((acc, i) => acc + i.val, 0) || 1;

        return (
          <div key={idx} className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-cyan-300 flex items-center gap-1">
                <Icon name="Activity" size={12} /> {chart.title}
              </span>
              <span className="text-[10px] font-mono opacity-50 uppercase">{chart.type} chart</span>
            </div>

            {/* Bar Chart SVG */}
            {chart.type === 'bar' && (
              <div className="space-y-2 pt-1">
                {chart.items.map((item, i) => (
                  <div key={i} className="space-y-0.5">
                    <div className="flex justify-between text-[10px] opacity-80">
                      <span>{item.label}</span>
                      <span className="font-mono font-bold">{item.val}</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-black/40 overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        animate={{ width: `${(item.val / maxVal) * 100}%` }}
                        transition={{ duration: 0.6, delay: i * 0.1 }}
                        className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-blue-500"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Pie / Donut Chart representation */}
            {chart.type === 'pie' && (
              <div className="space-y-2 pt-1">
                <div className="flex h-3 rounded-full overflow-hidden bg-black/40">
                  {chart.items.map((item, i) => {
                    const colors = ['bg-cyan-400', 'bg-violet-400', 'bg-emerald-400', 'bg-amber-400', 'bg-rose-400'];
                    return (
                      <div
                        key={i}
                        style={{ width: `${(item.val / totalVal) * 100}%` }}
                        className={`h-full ${colors[i % colors.length]}`}
                        title={`${item.label}: ${item.val}`}
                      />
                    );
                  })}
                </div>
                <div className="grid grid-cols-2 gap-1.5 pt-1 text-[10px]">
                  {chart.items.map((item, i) => {
                    const bgColors = ['bg-cyan-400', 'bg-violet-400', 'bg-emerald-400', 'bg-amber-400', 'bg-rose-400'];
                    return (
                      <div key={i} className="flex items-center gap-1.5 opacity-80">
                        <span className={`w-2 h-2 rounded-full ${bgColors[i % bgColors.length]}`} />
                        <span className="truncate">{item.label}</span>
                        <span className="font-mono ml-auto opacity-60">
                          {Math.round((item.val / totalVal) * 100)}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Line Chart Sparkline */}
            {chart.type === 'line' && (
              <div className="pt-2">
                <svg className="w-full h-20 overflow-visible">
                  {/* Generate polyline points */}
                  {(() => {
                    const width = 240;
                    const height = 60;
                    const points = chart.items
                      .map((item, i) => {
                        const x = (i / Math.max(chart.items.length - 1, 1)) * width;
                        const y = height - (item.val / maxVal) * height;
                        return `${x},${y}`;
                      })
                      .join(' ');

                    return (
                      <>
                        <polyline
                          fill="none"
                          stroke="#22d3ee"
                          strokeWidth="2.5"
                          strokeLinecap="round"
                          points={points}
                        />
                        {chart.items.map((item, i) => {
                          const x = (i / Math.max(chart.items.length - 1, 1)) * width;
                          const y = height - (item.val / maxVal) * height;
                          return (
                            <g key={i}>
                              <circle cx={x} cy={y} r="4" fill="#0891b2" stroke="#fff" strokeWidth="1.5" />
                              <text x={x} y={y - 8} fill="#a5f3fc" fontSize="9" textAnchor="middle" className="font-mono">
                                {item.val}
                              </text>
                            </g>
                          );
                        })}
                      </>
                    );
                  })()}
                </svg>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// =========================================================================
// HELPER COMPONENT: Render Embedded Images
// =========================================================================
function RenderEmbeddedImages({ content, isJa }: { content: string; isJa: boolean }) {
  const images = useMemo(() => {
    const urls: string[] = [];
    const regex = /!\[[^\]]*\]\(([^)]+)\)/g;
    let match;
    while ((match = regex.exec(content)) !== null) {
      if (match[1]) urls.push(match[1]);
    }
    return urls;
  }, [content]);

  if (images.length === 0) return null;

  return (
    <div className="space-y-3 pt-2">
      <div className="text-xs font-bold text-emerald-300 flex items-center gap-1.5 border-t border-current/10 pt-3">
        <Icon name="ImageIcon" size={14} /> {isJa ? `埋め込み画像 (${images.length})` : `Embedded Images (${images.length})`}
      </div>
      {images.map((url, i) => (
        <div key={i} className="rounded-xl overflow-hidden border border-white/10 bg-black/40">
          <img src={url} alt="Embedded Asset" className="w-full h-auto object-cover max-h-48" />
        </div>
      ))}
    </div>
  );
}

