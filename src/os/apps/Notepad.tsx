import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useOS } from '../OSContext';
import { Icon } from '../Icon';
import { WordCountDiffView } from './ExtraAppsSuite';
import { auth, onAuthStateChanged } from '../firebaseService';
import {
  CloudNoteRecord,
  loadLocalNotesV2,
  saveLocalNotesV2,
  subscribeLocalNotesV2,
  subscribeCloudNotes,
  syncNoteToCloud,
  deleteNoteFromCloud,
  uploadHybridAsset,
  loadLocalAssetBlob,
  upsertSharedStickyNote,
  removeSharedStickyNote,
  sanitizeDocId,
} from '../cloudSyncService';
import { emitCloudSyncAlert } from '../cloudSyncDomains';
import {
  InkStroke,
  InkPoint,
  PenTool,
  recognizeSmartShape,
  renderInkStrokesToCanvas,
  pointInPolygon,
  strokeIntersectsPoint,
  transformStroke,
  encryptNoteSecret,
  decryptNoteSecret,
  renderPdfBlobToPageImages,
} from './noteInkEngine';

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

interface Props {
  initialTab?: string;
  payload?: {
    fileName?: string;
    content?: string;
    noteId?: string;
    importFile?: {
      name: string;
      type: 'image' | 'pdf' | 'text';
      content: string;
      localAssetId?: string;
    };
  };
}

type NavSection = 'home' | 'new' | 'open' | 'diff';
type ListFilterTab = 'recent' | 'pinned' | 'category' | 'locked' | 'trash';
type EditorMode = 'text' | 'pen' | 'shape';

const NOTE_TEMPLATES: Array<{
  id: string;
  name: string;
  nameEn: string;
  desc: string;
  descEn: string;
  category: CloudNoteRecord['category'];
  icon: string;
  defaultTitle: string;
  defaultTitleEn: string;
  bgColor: CloudNoteRecord['bgColor'];
  paperStyle: CloudNoteRecord['paperStyle'];
  content: string;
  contentEn: string;
}> = [
  {
    id: 'blank',
    name: 'Blank Note',
    nameEn: 'Blank Note',
    desc: '白紙からテキストと手書きを自由に開始。',
    descEn: 'Start clean with text, ink, and smart shapes.',
    category: 'General',
    icon: 'FileText',
    defaultTitle: '無題のノート',
    defaultTitleEn: 'Untitled Note',
    bgColor: 'dark',
    paperStyle: 'plain',
    content: '',
    contentEn: '',
  },
  {
    id: 'meeting',
    name: 'Meeting Notes',
    nameEn: 'Meeting Notes',
    desc: '日時・参加者・決定事項・アクションを整理。',
    descEn: 'Structured agenda, attendees, and action items.',
    category: 'Meeting',
    icon: 'Calendar',
    defaultTitle: '議事録: 定例ミーティング',
    defaultTitleEn: 'Meeting Notes',
    bgColor: 'slate',
    paperStyle: 'lined',
    content: `# 議事録\n- **日時**: ${new Date().toLocaleDateString('ja-JP')}\n- **参加者**: チームメンバー\n\n## アジェンダ\n1. 進捗共有\n2. 課題と決定事項\n\n## 次回までのアクション\n- 仕様の最終レビュー`,
    contentEn: `# Meeting Notes\n- **Date**: ${new Date().toLocaleDateString('en-US')}\n- **Attendees**: Team\n\n## Agenda\n1. Sprint status\n2. Decisions & blockers\n\n## Action Items\n- Finalize specs`,
  },
  {
    id: 'journal',
    name: 'Daily Journal',
    nameEn: 'Daily Journal',
    desc: '今日の振り返り・感謝・アイデアを記録。',
    descEn: 'Daily reflection, gratitude, and highlights.',
    category: 'Journal',
    icon: 'BookOpen',
    defaultTitle: `デイリージャーナル (${new Date().toLocaleDateString('ja-JP')})`,
    defaultTitleEn: `Daily Journal (${new Date().toLocaleDateString('en-US')})`,
    bgColor: 'amber',
    paperStyle: 'dot',
    content: `# 今日の振り返り\n\n## うまくいったこと\n-\n\n## 明日集中すること\n-`,
    contentEn: `# Daily Reflection\n\n## Highlights\n-\n\n## Tomorrow's Focus\n-`,
  },
  {
    id: 'brainstorm',
    name: 'Brainstorming',
    nameEn: 'Brainstorming',
    desc: '図解と手書きスケッチで発想を広げるキャンバス。',
    descEn: 'Open canvas for ideas, arrows, and sketches.',
    category: 'Ideas',
    icon: 'Lightbulb',
    defaultTitle: 'ブレインストーミング',
    defaultTitleEn: 'Brainstorming Board',
    bgColor: 'violet',
    paperStyle: 'grid',
    content: `# アイデアマップ\n\nテーマ: 新機能コンセプト\n- ペンツールや Smart Shape で図形・矢印を直接描いて整理できます。`,
    contentEn: `# Idea Board\n\nTopic: Concept Exploration\n- Use Pen & Smart Shape below to sketch diagrams directly.`,
  },
  {
    id: 'project',
    name: 'Project Plan',
    nameEn: 'Project Plan',
    desc: 'マイルストーン・担当・リスク管理テンプレート。',
    descEn: 'Milestones, deliverables, and timeline.',
    category: 'Project',
    icon: 'Briefcase',
    defaultTitle: 'プロジェクト計画書: GlassiumOS 6 FIX 1',
    defaultTitleEn: 'Project Plan: GlassiumOS 6 FIX 1',
    bgColor: 'mint',
    paperStyle: 'lined',
    content: `# プロジェクト計画書\n\n## ゴール\n- Liquid Glass UI の質感統一とクラウド同期の強化\n\n## マイルストーン\n1. Phase 1: 設計・セキュリティ検証\n2. Phase 2: 実装・品質チェック`,
    contentEn: `# Project Plan\n\n## Objectives\n- Unified Liquid Glass apps with cloud sync\n\n## Milestones\n1. Phase 1: Architecture & security\n2. Phase 2: Build & verification`,
  },
  {
    id: 'techspec',
    name: 'Technical Spec',
    nameEn: 'Technical Spec',
    desc: 'アーキテクチャ・API・データモデル仕様書。',
    descEn: 'Architecture, data schemas, and engineering notes.',
    category: 'TechSpec',
    icon: 'Code2',
    defaultTitle: '技術仕様書 (Technical Spec)',
    defaultTitleEn: 'Technical Specification',
    bgColor: 'dark',
    paperStyle: 'grid',
    content: `# Technical Specification\n\n## Overview\nシステム設計とインターフェース定義。\n\n\`\`\`ts\ninterface SyncPayload {\n  id: string;\n  updatedAt: number;\n}\n\`\`\``,
    contentEn: `# Technical Specification\n\n## Overview\nArchitecture and schema definitions.\n\n\`\`\`ts\ninterface SyncPayload {\n  id: string;\n  updatedAt: number;\n}\n\`\`\``,
  },
];

const CATEGORIES: Array<{ id: 'All' | CloudNoteRecord['category']; label: string; icon: string }> = [
  { id: 'All', label: 'All', icon: 'LayoutGrid' },
  { id: 'General', label: 'General', icon: 'FileText' },
  { id: 'Meeting', label: 'Meeting', icon: 'Calendar' },
  { id: 'Journal', label: 'Journal', icon: 'BookOpen' },
  { id: 'Ideas', label: 'Ideas', icon: 'Lightbulb' },
  { id: 'Project', label: 'Project', icon: 'Briefcase' },
  { id: 'TechSpec', label: 'Tech Spec', icon: 'Code2' },
];

const COLOR_LABELS: Array<{ id: CloudNoteRecord['colorLabel']; hex: string; name: string }> = [
  { id: 'none', hex: 'transparent', name: 'None' },
  { id: 'cyan', hex: '#38bdf8', name: 'Cyan' },
  { id: 'emerald', hex: '#34d399', name: 'Emerald' },
  { id: 'amber', hex: '#fbbf24', name: 'Amber' },
  { id: 'rose', hex: '#fb7185', name: 'Rose' },
  { id: 'violet', hex: '#a78bfa', name: 'Violet' },
];

const PAPER_BG_STYLES: Record<CloudNoteRecord['bgColor'], { bg: string; text: string; line: string }> = {
  dark: { bg: '#0b1020', text: '#f1f5f9', line: 'rgba(255,255,255,0.08)' },
  slate: { bg: '#111827', text: '#f8fafc', line: 'rgba(148,163,184,0.12)' },
  white: { bg: '#f8fafc', text: '#0f172a', line: 'rgba(15,23,42,0.1)' },
  amber: { bg: '#1e1912', text: '#fef3c7', line: 'rgba(251,191,36,0.12)' },
  mint: { bg: '#0c1c1a', text: '#d1fae5', line: 'rgba(52,211,153,0.12)' },
  violet: { bg: '#151024', text: '#ede9fe', line: 'rgba(167,139,250,0.12)' },
};

const PEN_COLORS = ['#38bdf8', '#f8fafc', '#fbbf24', '#34d399', '#fb7185', '#a78bfa', '#0f172a'];

function createDefaultNotes(isJa: boolean): CloudNoteRecord[] {
  const now = Date.now();
  return [
    {
      id: 'note-welcome-os6-fix1',
      title: isJa ? 'GlassiumOS 6 FIX 1 ノートガイド' : 'GlassiumOS 6 FIX 1 Note Guide',
      content: isJa
        ? `# GlassiumOS Note へようこそ\n\nテキスト入力・Markdown・チェックリストに加えて、下部ツールバーから **本格手書きペン** や **Smart Shape（図形・矢印自動整形）**、**PDF/画像への直接書き込み**、**音声メモ録音** が同じページ上で使えます。\n\n- 上部の 📌 ボタンで **Liquid Glass 付箋** としてデスクトップ＆ゲーム画面へ即座にフロート表示できます。`
        : `# Welcome to GlassiumOS Note\n\nCombine Markdown writing, checklists, pressure-sensitive handwriting, Smart Shape recognition, PDF/Image annotation, and voice memos on a single hybrid canvas.\n\n- Click 📌 at any time to pop out a synced Liquid Glass Sticky Note.`,
      category: 'General',
      folder: 'Inbox',
      bgColor: 'dark',
      colorLabel: 'cyan',
      paperStyle: 'dot',
      tags: ['OS6', 'Guide'],
      pinned: true,
      trashed: false,
      isLocked: false,
      checklist: [
        { id: 'c1', text: isJa ? 'ペンモードで円や矢印を描いて自動整形を試す' : 'Try Smart Shape recognition with a circle or arrow', done: false },
        { id: 'c2', text: isJa ? '📌 ボタンで付箋へワンクリック転送する' : 'Send this note to a floating Liquid Glass Sticky', done: false },
      ],
      attachments: [],
      isStickyActive: false,
      createdAt: now - 3600000,
      updatedAt: now - 120000,
    },
  ];
}

function getPaperPatternStyle(paperStyle: CloudNoteRecord['paperStyle'], lineColor: string): React.CSSProperties {
  if (paperStyle === 'lined') {
    return { backgroundImage: `repeating-linear-gradient(to bottom, transparent, transparent 27px, ${lineColor} 28px)` };
  }
  if (paperStyle === 'grid') {
    return {
      backgroundImage: `linear-gradient(to right, ${lineColor} 1px, transparent 1px), linear-gradient(to bottom, ${lineColor} 1px, transparent 1px)`,
      backgroundSize: '24px 24px',
    };
  }
  if (paperStyle === 'dot') {
    return {
      backgroundImage: `radial-gradient(${lineColor} 1.35px, transparent 1.35px)`,
      backgroundSize: '20px 20px',
    };
  }
  return {};
}

export function NotepadApp({ initialTab, payload }: Props) {
  const { language, resolvedAccentHex, resolvedAccentRgb, triggerDynamicIsland, user, isMobileUI } = useOS();
  const isJa = language === 'ja';

  const [authUid, setAuthUid] = useState<string | null>(() => auth.currentUser?.uid || null);
  const [notes, setNotes] = useState<CloudNoteRecord[]>(() => {
    const stored = loadLocalNotesV2();
    return stored.length > 0 ? stored : createDefaultNotes(language === 'ja');
  });
  const [customFolders, setCustomFolders] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('glassium_note_folders_v1');
      return raw ? JSON.parse(raw) : ['Inbox', 'Work', 'Sticky Notes'];
    } catch {
      return ['Inbox', 'Work', 'Sticky Notes'];
    }
  });
  const [pinnedTemplates, setPinnedTemplates] = useState<string[]>(['blank', 'meeting', 'brainstorm']);

  // Screen & Navigation State (Dashboard Initial View -> Hybrid Editor Switch)
  const [navSection, setNavSection] = useState<NavSection>(() => (initialTab === 'diff' ? 'diff' : 'home'));
  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [viewLayout, setViewLayout] = useState<'list' | 'grid'>('list');
  const [listFilterTab, setListFilterTab] = useState<ListFilterTab>('recent');
  const [selectedCategory, setSelectedCategory] = useState<'All' | CloudNoteRecord['category']>('All');
  const [selectedFolder, setSelectedFolder] = useState<string>('All');
  const [selectedColorFilter, setSelectedColorFilter] = useState<'all' | CloudNoteRecord['colorLabel']>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editorSidebarOpen, setEditorSidebarOpen] = useState(() => !isMobileUI);
  useEffect(() => {
    if (isMobileUI) setEditorSidebarOpen(false);
  }, [isMobileUI]);
  const [newFolderInput, setNewFolderInput] = useState('');

  // Hybrid Editor Mode & Ink Engine State
  const [editorMode, setEditorMode] = useState<EditorMode>('text');
  const [penTool, setPenTool] = useState<PenTool>('fountain');
  const [penColor, setPenColor] = useState('#38bdf8');
  const [penWidth, setPenWidth] = useState(3);
  const [smartShapeEnabled, setSmartShapeEnabled] = useState(true);
  const [markdownPreview, setMarkdownPreview] = useState(false);

  const [strokes, setStrokes] = useState<InkStroke[]>([]);
  const [undoStack, setUndoStack] = useState<InkStroke[][]>([]);
  const [redoStack, setRedoStack] = useState<InkStroke[][]>([]);
  const [selectedStrokeIds, setSelectedStrokeIds] = useState<Set<string>>(new Set());
  const [lassoPoly, setLassoPoly] = useState<Array<{ x: number; y: number }>>([]);
  const [lastShapeNotice, setLastShapeNotice] = useState<string | null>(null);

  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeStrokeRef = useRef<InkStroke | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const lassoDraggingRef = useRef<{ lastX: number; lastY: number } | null>(null);
  const cloudDebounceRef = useRef<number | null>(null);

  // Media Assets (PDF pages, Images, Audio Blobs)
  const [attachmentUrls, setAttachmentUrls] = useState<Record<string, string>>({});
  const [pdfPageImages, setPdfPageImages] = useState<Record<string, string[]>>({});
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [audioRecSec, setAudioRecSec] = useState(0);
  const audioRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  // Checklist & Tag Inputs
  const [newCheckText, setNewCheckText] = useState('');
  const [newTagText, setNewTagText] = useState('');

  // Password / PIN Lock State
  const [unlockedSecrets, setUnlockedSecrets] = useState<Record<string, { content: string; inkData?: string }>>({});
  const [lockModalMode, setLockModalMode] = useState<'set' | 'unlock' | null>(null);
  const [lockPasswordInput, setLockPasswordInput] = useState('');
  const [lockError, setLockError] = useState('');

  // Reminder Modal
  const [showReminderPopover, setShowReminderPopover] = useState(false);
  const [reminderDateTime, setReminderDateTime] = useState('');
  const [reminderRepeat, setReminderRepeat] = useState<'none' | 'daily' | 'weekly'>('none');

  // Auth & Cloud Notes Sync
  useEffect(() => onAuthStateChanged(auth, (u) => setAuthUid(u?.uid || null)), []);

  useEffect(() => {
    const unsubLocal = subscribeLocalNotesV2((updated) => {
      setNotes(updated);
    });
    const unsubCloud = subscribeCloudNotes(authUid, (remote) => {
      if (remote.length === 0) return;
      setNotes((prev) => {
        const map = new Map<string, CloudNoteRecord>();
        prev.forEach((n) => map.set(n.id, n));
        remote.forEach((r) => {
          const existing = map.get(r.id);
          if (!existing || r.updatedAt >= existing.updatedAt) {
            map.set(r.id, r);
          }
        });
        const merged = Array.from(map.values()).sort((a, b) => b.updatedAt - a.updatedAt);
        saveLocalNotesV2(merged);
        return merged;
      });
    });
    return () => {
      unsubLocal();
      unsubCloud();
    };
  }, [authUid]);

  // Persist custom folders
  useEffect(() => {
    try {
      localStorage.setItem('glassium_note_folders_v1', JSON.stringify(customFolders));
    } catch {
      // ignore
    }
  }, [customFolders]);

  // Audio recording elapsed timer
  useEffect(() => {
    if (!isRecordingAudio) {
      setAudioRecSec(0);
      return;
    }
    const id = window.setInterval(() => setAudioRecSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecordingAudio]);

  // Reminder Alarm Watcher (Web Notifications + OS Dynamic Island)
  useEffect(() => {
    const checkReminders = () => {
      const now = Date.now();
      notes.forEach((n) => {
        if (!n.reminderAt || n.trashed) return;
        if (n.reminderAt <= now && n.reminderAt > now - 35000) {
          triggerDynamicIsland(
            isJa ? 'ノートリマインダー' : 'Note Reminder',
            n.title || 'Untitled Note',
            'Bell',
            6000
          );
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification(n.title || 'GlassiumOS Note', {
              body: isJa ? 'リマインダーの時刻になりました' : 'Reminder alert triggered',
            });
          }
          // Reschedule if repeating, else clear
          const nextAt =
            n.reminderRepeat === 'daily'
              ? n.reminderAt + 86400000
              : n.reminderRepeat === 'weekly'
                ? n.reminderAt + 7 * 86400000
                : undefined;
          updateNoteRecord(n.id, { reminderAt: nextAt });
        }
      });
    };
    const timer = window.setInterval(checkReminders, 15000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notes, isJa]);

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) || null,
    [notes, activeNoteId]
  );

  // Update note record + debounced Firestore sync + live Sticky sync if active
  const updateNoteRecord = useCallback(
    (id: string, patch: Partial<CloudNoteRecord>) => {
      let updatedNote: CloudNoteRecord | null = null;
      setNotes((prev) => {
        const next = prev.map((n) => {
          if (n.id !== id) return n;
          updatedNote = { ...n, ...patch, updatedAt: Date.now() };
          return updatedNote;
        });
        saveLocalNotesV2(next);
        return next;
      });

      if (updatedNote) {
        const snapshotNote: CloudNoteRecord = updatedNote;
        if (snapshotNote.isStickyActive && !snapshotNote.isLocked) {
          upsertSharedStickyNote({
            id: `sticky-note-${snapshotNote.id}`,
            noteId: snapshotNote.id,
            title: snapshotNote.title || 'Note',
            text: snapshotNote.content.slice(0, 800),
            color: snapshotNote.colorLabel === 'none' ? 'cyan' : snapshotNote.colorLabel,
            x: 110,
            y: 110,
            sketchThumb: snapshotNote.sketchThumb,
            checklist: snapshotNote.checklist,
            updatedAt: Date.now(),
          });
        }
        if (cloudDebounceRef.current) window.clearTimeout(cloudDebounceRef.current);
        cloudDebounceRef.current = window.setTimeout(() => {
          void syncNoteToCloud(snapshotNote).catch((err) => {
            emitCloudSyncAlert('notes', err);
          });
        }, 1400);
      }
    },
    []
  );

  // Handle external payloads (from Sticky->Note, Files "Open in Note", or plain text open)
  useEffect(() => {
    if (!payload) return;
    if (payload.noteId) {
      const found = loadLocalNotesV2().find((n) => n.id === payload.noteId);
      if (found) {
        setNotes(loadLocalNotesV2());
        setActiveNoteId(found.id);
        setNavSection('home');
      }
      return;
    }
    if (payload.importFile) {
      const imp = payload.importFile;
      const now = Date.now();
      const newId = sanitizeDocId(`note_file_${now}`);
      const newNote: CloudNoteRecord = {
        id: newId,
        title: imp.name,
        content: imp.type === 'text' ? imp.content : `# ${imp.name}\n\n${isJa ? 'Files から取り込んだファイルです。下のペンツールで直接書き込めます。' : 'Imported from Files. Annotate directly with the pen toolbar below.'}`,
        category: 'General',
        folder: 'Inbox',
        bgColor: 'dark',
        colorLabel: 'cyan',
        paperStyle: 'plain',
        tags: ['Files'],
        pinned: false,
        trashed: false,
        isLocked: false,
        checklist: [],
        attachments:
          imp.type === 'image' || imp.type === 'pdf'
            ? [
                {
                  id: `att_${now}`,
                  kind: imp.type,
                  name: imp.name,
                  localAssetId: imp.localAssetId || `url_${now}`,
                  storageUrl: imp.content.startsWith('http') || imp.content.startsWith('data:') ? imp.content : undefined,
                  syncStatus: 'local',
                },
              ]
            : [],
        createdAt: now,
        updatedAt: now,
      };
      setNotes((prev) => {
        const next = [newNote, ...prev];
        saveLocalNotesV2(next);
        return next;
      });
      setActiveNoteId(newId);
      setEditorMode(imp.type === 'text' ? 'text' : 'pen');
      void syncNoteToCloud(newNote).catch((err) => {
        emitCloudSyncAlert('notes', err);
      });
      return;
    }
    if (payload.fileName && payload.content !== undefined) {
      const now = Date.now();
      const newId = sanitizeDocId(`note_open_${now}`);
      const newNote: CloudNoteRecord = {
        id: newId,
        title: payload.fileName,
        content: payload.content,
        category: 'General',
        folder: 'Inbox',
        bgColor: 'dark',
        colorLabel: 'none',
        paperStyle: 'plain',
        tags: [],
        pinned: false,
        trashed: false,
        isLocked: false,
        checklist: [],
        attachments: [],
        createdAt: now,
        updatedAt: now,
      };
      setNotes((prev) => {
        const next = [newNote, ...prev];
        saveLocalNotesV2(next);
        return next;
      });
      setActiveNoteId(newId);
    }
  }, [payload, isJa]);

  // Load ink strokes & resolve attachment blob URLs whenever activeNoteId changes
  useEffect(() => {
    if (!activeNote) {
      setStrokes([]);
      setUndoStack([]);
      setRedoStack([]);
      setSelectedStrokeIds(new Set());
      return;
    }
    const effectiveInk = activeNote.isLocked
      ? unlockedSecrets[activeNote.id]?.inkData
      : activeNote.inkData;
    try {
      setStrokes(effectiveInk ? (JSON.parse(effectiveInk) as InkStroke[]) : []);
    } catch {
      setStrokes([]);
    }
    setUndoStack([]);
    setRedoStack([]);
    setSelectedStrokeIds(new Set());

    // Resolve attachments from IndexedDB or storageUrl
    (activeNote.attachments || []).forEach(async (att) => {
      if (att.storageUrl) {
        setAttachmentUrls((prev) => ({ ...prev, [att.id]: att.storageUrl! }));
      }
      const rec = await loadLocalAssetBlob(att.localAssetId);
      if (rec) {
        const url = URL.createObjectURL(rec.blob);
        setAttachmentUrls((prev) => ({ ...prev, [att.id]: url }));
        if (att.kind === 'pdf' && !pdfPageImages[att.id]) {
          const pages = await renderPdfBlobToPageImages(rec.blob, 5);
          if (pages.length > 0) setPdfPageImages((prev) => ({ ...prev, [att.id]: pages }));
        }
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeNoteId, unlockedSecrets]);

  // Repaint Ink Canvas whenever strokes/selection/lasso change
  useEffect(() => {
    const canvas = inkCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderInkStrokesToCanvas(ctx, strokes, selectedStrokeIds, lassoPoly);
  }, [strokes, selectedStrokeIds, lassoPoly, activeNoteId]);

  // Persist ink strokes + compact thumbnail to active note
  const commitStrokes = useCallback(
    (nextStrokes: InkStroke[], pushUndoPrev?: InkStroke[]) => {
      if (pushUndoPrev) {
        setUndoStack((u) => [...u.slice(-24), pushUndoPrev]);
        setRedoStack([]);
      }
      setStrokes(nextStrokes);
      if (!activeNote) return;
      const serialized = JSON.stringify(nextStrokes);
      let thumb: string | undefined;
      if (inkCanvasRef.current && nextStrokes.length > 0) {
        try {
          const off = document.createElement('canvas');
          off.width = 240;
          off.height = 135;
          const octx = off.getContext('2d');
          if (octx) {
            octx.fillStyle = '#0f172a';
            octx.fillRect(0, 0, off.width, off.height);
            octx.drawImage(inkCanvasRef.current, 0, 0, off.width, off.height);
            thumb = off.toDataURL('image/jpeg', 0.65);
          }
        } catch {
          thumb = undefined;
        }
      }
      if (activeNote.isLocked) {
        setUnlockedSecrets((prev) => ({
          ...prev,
          [activeNote.id]: {
            content: prev[activeNote.id]?.content ?? '',
            inkData: serialized,
          },
        }));
      } else {
        updateNoteRecord(activeNote.id, { inkData: serialized, sketchThumb: thumb });
      }
    },
    [activeNote, updateNoteRecord]
  );

  // Create note from template
  const createFromTemplate = (tpl: (typeof NOTE_TEMPLATES)[number]) => {
    const now = Date.now();
    const id = sanitizeDocId(`note_${now}`);
    const created: CloudNoteRecord = {
      id,
      title: isJa ? tpl.defaultTitle : tpl.defaultTitleEn,
      content: isJa ? tpl.content : tpl.contentEn,
      category: tpl.category,
      folder: selectedFolder !== 'All' ? selectedFolder : 'Inbox',
      bgColor: tpl.bgColor,
      colorLabel: 'cyan',
      paperStyle: tpl.paperStyle,
      tags: [tpl.category],
      pinned: false,
      trashed: false,
      isLocked: false,
      checklist: [],
      attachments: [],
      isStickyActive: false,
      createdAt: now,
      updatedAt: now,
    };
    setNotes((prev) => {
      const next = [created, ...prev];
      saveLocalNotesV2(next);
      return next;
    });
    setActiveNoteId(id);
    setNavSection('home');
    setEditorMode(tpl.id === 'brainstorm' ? 'pen' : 'text');
    void syncNoteToCloud(created).catch((err) => {
      emitCloudSyncAlert('notes', err);
    });
  };

  // Send Note -> Floating Liquid Glass Sticky (One-Click)
  const sendNoteToSticky = (note: CloudNoteRecord, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (note.isLocked && !unlockedSecrets[note.id]) {
      triggerDynamicIsland(isJa ? 'ロックを解除してください' : 'Unlock Note First', note.title, 'Lock');
      return;
    }
    const text = note.isLocked ? unlockedSecrets[note.id]?.content || '' : note.content;
    const nextActive = !note.isStickyActive;
    updateNoteRecord(note.id, { isStickyActive: nextActive });
    if (nextActive) {
      upsertSharedStickyNote({
        id: `sticky-note-${note.id}`,
        noteId: note.id,
        title: note.title || 'Sticky Note',
        text: text.slice(0, 800),
        color: note.colorLabel === 'none' ? 'cyan' : note.colorLabel,
        x: 96 + (Math.floor(Math.random() * 6) * 24),
        y: 96 + (Math.floor(Math.random() * 4) * 24),
        pinnedToGame: true,
        sketchThumb: note.sketchThumb,
        checklist: note.checklist,
        updatedAt: Date.now(),
      });
      triggerDynamicIsland(
        isJa ? 'Liquid Glass 付箋へ転送しました' : 'Popped Out to Sticky Note',
        note.title,
        'Pin'
      );
    } else {
      removeSharedStickyNote(`sticky-note-${note.id}`);
    }
  };

  // =========================================================================
  // Pointer Events Handwriting + Hold Smart Shape Recognition + Lasso Handlers
  // =========================================================================
  const getCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>): InkPoint => {
    const canvas = inkCanvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
      p: e.pressure && e.pressure > 0 ? e.pressure : e.pointerType === 'pen' ? 0.65 : 0.5,
      t: Date.now(),
    };
  };

  const handleInkPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (editorMode === 'text') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pt = getCanvasCoords(e);

    if (penTool === 'eraser-stroke') {
      const hit = strokes.find((s) => strokeIntersectsPoint(s, pt.x, pt.y, 16));
      if (hit) commitStrokes(strokes.filter((s) => s.id !== hit.id), strokes);
      return;
    }
    if (penTool === 'eraser-partial') {
      let changed = false;
      const next: InkStroke[] = [];
      for (const s of strokes) {
        if (s.shape) {
          if (strokeIntersectsPoint(s, pt.x, pt.y, 14)) changed = true;
          else next.push(s);
          continue;
        }
        const kept = s.points.filter((p) => Math.hypot(p.x - pt.x, p.y - pt.y) > 16);
        if (kept.length !== s.points.length) {
          changed = true;
          if (kept.length > 1) next.push({ ...s, points: kept });
        } else {
          next.push(s);
        }
      }
      if (changed) commitStrokes(next, strokes);
      return;
    }
    if (penTool === 'lasso') {
      if (selectedStrokeIds.size > 0 && strokes.some((s) => selectedStrokeIds.has(s.id) && strokeIntersectsPoint(s, pt.x, pt.y, 26))) {
        lassoDraggingRef.current = { lastX: pt.x, lastY: pt.y };
        return;
      }
      setSelectedStrokeIds(new Set());
      setLassoPoly([{ x: pt.x, y: pt.y }]);
      return;
    }

    const activeTool: InkStroke['tool'] =
      penTool === 'ballpoint' || penTool === 'fountain' || penTool === 'highlighter' ? penTool : 'fountain';

    const newStroke: InkStroke = {
      id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      tool: activeTool,
      color: penColor,
      width: penWidth,
      points: [pt],
    };
    activeStrokeRef.current = newStroke;
  };

  const handleInkPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (editorMode === 'text') return;
    const pt = getCanvasCoords(e);

    if (penTool === 'eraser-stroke' && e.buttons > 0) {
      const hit = strokes.find((s) => strokeIntersectsPoint(s, pt.x, pt.y, 16));
      if (hit) commitStrokes(strokes.filter((s) => s.id !== hit.id), strokes);
      return;
    }
    if (penTool === 'lasso') {
      if (lassoDraggingRef.current) {
        const dx = pt.x - lassoDraggingRef.current.lastX;
        const dy = pt.y - lassoDraggingRef.current.lastY;
        lassoDraggingRef.current = { lastX: pt.x, lastY: pt.y };
        setStrokes((prev) => prev.map((s) => (selectedStrokeIds.has(s.id) ? transformStroke(s, dx, dy, 1) : s)));
        return;
      }
      if (lassoPoly.length > 0 && e.buttons > 0) {
        setLassoPoly((prev) => [...prev, { x: pt.x, y: pt.y }]);
      }
      return;
    }

    const st = activeStrokeRef.current;
    if (!st) return;
    st.points.push(pt);

    // Live draw preview
    const canvas = inkCanvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) renderInkStrokesToCanvas(ctx, [...strokes, st], selectedStrokeIds);
    }

    // Hold-to-snap Smart Shape timer (420ms stillness while holding pen)
    if (holdTimerRef.current) window.clearTimeout(holdTimerRef.current);
    if (smartShapeEnabled || editorMode === 'shape') {
      holdTimerRef.current = window.setTimeout(() => {
        if (!activeStrokeRef.current) return;
        const shape = recognizeSmartShape(activeStrokeRef.current.points);
        if (shape) {
          activeStrokeRef.current.rawPointsBackup = [...activeStrokeRef.current.points];
          activeStrokeRef.current.shape = shape;
          const c = inkCanvasRef.current;
          const cx = c?.getContext('2d');
          if (cx) renderInkStrokesToCanvas(cx, [...strokes, activeStrokeRef.current], selectedStrokeIds);
          setLastShapeNotice(`Smart Shape: ${shape.kind.toUpperCase()}`);
          window.setTimeout(() => setLastShapeNotice(null), 2200);
        }
      }, 420);
    }
  };

  const handleInkPointerUp = () => {
    if (holdTimerRef.current) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (penTool === 'lasso') {
      if (lassoDraggingRef.current) {
        lassoDraggingRef.current = null;
        commitStrokes(strokes);
        return;
      }
      if (lassoPoly.length > 2) {
        const picked = new Set<string>();
        strokes.forEach((s) => {
          const hit = s.points.some((p) => pointInPolygon(p, lassoPoly));
          if (hit) picked.add(s.id);
        });
        setSelectedStrokeIds(picked);
      }
      setLassoPoly([]);
      return;
    }

    const finished = activeStrokeRef.current;
    activeStrokeRef.current = null;
    if (!finished || finished.points.length < 2) return;

    // Immediate Smart Shape recognition on stroke finish
    if (!finished.shape && (smartShapeEnabled || editorMode === 'shape')) {
      const recognized = recognizeSmartShape(finished.points);
      if (recognized) {
        // Push raw freehand state into Undo stack so 1-step Undo restores original freehand stroke!
        const rawVersion: InkStroke = { ...finished };
        const snappedVersion: InkStroke = {
          ...finished,
          shape: recognized,
          rawPointsBackup: [...finished.points],
        };
        setUndoStack((u) => [...u.slice(-24), strokes, [...strokes, rawVersion]]);
        setRedoStack([]);
        commitStrokes([...strokes, snappedVersion]);
        setLastShapeNotice(`Smart Shape: ${recognized.kind.toUpperCase()}`);
        window.setTimeout(() => setLastShapeNotice(null), 2200);
        return;
      }
    }

    commitStrokes([...strokes, finished], strokes);
  };

  const handleUndoInk = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, strokes]);
    commitStrokes(prev);
  };

  const handleRedoInk = () => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, strokes]);
    commitStrokes(next);
  };

  // =========================================================================
  // Media Insert: Image / PDF (PDF.js) / Voice Memo (MediaRecorder)
  // =========================================================================
  const handleInsertFile = async (e: React.ChangeEvent<HTMLInputElement>, kind: 'image' | 'pdf') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeNote) return;
    const attId = sanitizeDocId(`att_${Date.now()}`);
    const uploaded = await uploadHybridAsset('note_assets', attId, file.name, file);
    setAttachmentUrls((prev) => ({ ...prev, [attId]: uploaded.objectUrl }));

    if (kind === 'pdf') {
      const pages = await renderPdfBlobToPageImages(file, 6);
      if (pages.length > 0) {
        setPdfPageImages((prev) => ({ ...prev, [attId]: pages }));
      }
    }
    const nextAttachments = [
      ...(activeNote.attachments || []),
      {
        id: attId,
        kind,
        name: file.name,
        localAssetId: uploaded.localAssetId,
        storageUrl: uploaded.storageUrl,
        syncStatus: uploaded.syncStatus,
      },
    ];
    updateNoteRecord(activeNote.id, { attachments: nextAttachments });
    setEditorMode('pen');
    triggerDynamicIsland(
      isJa ? `${kind === 'pdf' ? 'PDF' : '画像'}を挿入しました` : `${kind.toUpperCase()} Attached`,
      uploaded.syncStatus === 'synced' ? 'Firebase Storage' : 'IndexedDB Local',
      kind === 'pdf' ? 'FileText' : 'Image'
    );
  };

  const handleToggleVoiceMemo = async () => {
    if (!activeNote) return;
    if (isRecordingAudio && audioRecorderRef.current) {
      audioRecorderRef.current.stop();
      setIsRecordingAudio(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      audioChunksRef.current = [];
      const startedAt = Date.now();
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };
      rec.onstop = async () => {
        const blob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const dur = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        const attId = sanitizeDocId(`voice_${Date.now()}`);
        const uploaded = await uploadHybridAsset('note_assets', attId, `VoiceMemo_${dur}s.webm`, blob);
        setAttachmentUrls((prev) => ({ ...prev, [attId]: uploaded.objectUrl }));
        const nextAttachments = [
          ...(activeNote.attachments || []),
          {
            id: attId,
            kind: 'audio' as const,
            name: `Voice Memo (${dur}s)`,
            localAssetId: uploaded.localAssetId,
            storageUrl: uploaded.storageUrl,
            syncStatus: uploaded.syncStatus,
            durationSec: dur,
          },
        ];
        updateNoteRecord(activeNote.id, { attachments: nextAttachments });
        stream.getTracks().forEach((t) => t.stop());
      };
      rec.start();
      audioRecorderRef.current = rec;
      setIsRecordingAudio(true);
    } catch {
      triggerDynamicIsland(isJa ? 'マイク権限が必要です' : 'Microphone Access Denied', 'Voice Memo', 'MicOff');
    }
  };

  // =========================================================================
  // Password / PIN Lock Handlers (Web Crypto AES-GCM)
  // =========================================================================
  const handleLockConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeNote || !lockPasswordInput.trim()) return;
    setLockError('');
    if (lockModalMode === 'set') {
      const secretJson = JSON.stringify({
        content: activeNote.content,
        inkData: JSON.stringify(strokes),
      });
      const { encryptedPayload, lockSalt } = await encryptNoteSecret(secretJson, lockPasswordInput);
      updateNoteRecord(activeNote.id, {
        isLocked: true,
        content: '',
        inkData: '',
        encryptedPayload,
        lockSalt,
        isStickyActive: false,
      });
      removeSharedStickyNote(`sticky-note-${activeNote.id}`);
      setLockModalMode(null);
      setLockPasswordInput('');
      triggerDynamicIsland(isJa ? 'ノートを暗号化ロックしました' : 'Note Encrypted & Locked', activeNote.title, 'Lock');
    } else if (lockModalMode === 'unlock') {
      try {
        if (!activeNote.encryptedPayload || !activeNote.lockSalt) {
          throw new Error('Missing cipher');
        }
        const plain = await decryptNoteSecret(activeNote.encryptedPayload, activeNote.lockSalt, lockPasswordInput);
        const parsed = JSON.parse(plain) as { content: string; inkData?: string };
        setUnlockedSecrets((prev) => ({ ...prev, [activeNote.id]: parsed }));
        setLockModalMode(null);
        setLockPasswordInput('');
      } catch {
        setLockError(isJa ? 'パスワードが正しくありません' : 'Incorrect password or PIN');
      }
    }
  };

  // Filtered list for Dashboard / Open
  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes
      .filter((n) => {
        if (listFilterTab === 'trash') return Boolean(n.trashed);
        if (n.trashed) return false;
        if (listFilterTab === 'pinned' && !n.pinned) return false;
        if (listFilterTab === 'locked' && !n.isLocked) return false;
        if (selectedCategory !== 'All' && n.category !== selectedCategory) return false;
        if (selectedFolder !== 'All' && n.folder !== selectedFolder) return false;
        if (selectedColorFilter !== 'all' && n.colorLabel !== selectedColorFilter) return false;
        if (!q) return true;
        return `${n.title} ${n.content} ${n.category} ${n.folder} ${n.tags.join(' ')}`.toLowerCase().includes(q);
      })
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  }, [notes, listFilterTab, selectedCategory, selectedFolder, selectedColorFilter, searchQuery]);

  // Time-of-day Greeting
  const greetingText = useMemo(() => {
    const h = new Date().getHours();
    if (isJa) {
      if (h < 11) return 'おはようございます';
      if (h < 18) return 'こんにちは';
      return 'こんばんは';
    }
    if (h < 12) return 'Good morning';
    if (h < 18) return 'Good afternoon';
    return 'Good evening';
  }, [isJa]);

  // Active note content (decrypted if unlocked)
  const isCurrentNoteBlockedByLock = Boolean(activeNote?.isLocked && !unlockedSecrets[activeNote.id]);
  const currentNoteContent = activeNote
    ? activeNote.isLocked
      ? unlockedSecrets[activeNote.id]?.content ?? ''
      : activeNote.content
    : '';

  const paperVisual = activeNote ? PAPER_BG_STYLES[activeNote.bgColor || 'dark'] : PAPER_BG_STYLES.dark;

  return (
    <div className="flex h-full w-full overflow-hidden bg-[#070b16] text-white select-none">
      {/* =====================================================================
          VIEW 1: DASHBOARD (Initial View) & WORD COUNT / DIFF
         ===================================================================== */}
      {!activeNote && (
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Left Fixed Vertical Navigation Bar */}
          <aside
            className="w-52 shrink-0 flex flex-col justify-between p-4"
            style={{
              background: 'linear-gradient(180deg, rgba(14,19,34,0.88), rgba(8,11,22,0.92))',
              backdropFilter: 'blur(26px) saturate(180%)',
              boxShadow: 'inset -1px 0 0 rgba(255,255,255,0.07)',
            }}
          >
            <div className="space-y-6">
              <div className="flex items-center gap-2.5 px-1">
                <div
                  className="w-8 h-8 rounded-xl flex items-center justify-center text-black font-bold"
                  style={{ background: 'var(--os-accent)' }}
                >
                  <Icon name="FileText" size={17} />
                </div>
                <div>
                  <div className="text-base font-bold tracking-tight leading-none">Note</div>
                  <div className="text-[10px] text-white/45 mt-0.5">GlassiumOS 6</div>
                </div>
              </div>

              <nav className="space-y-1">
                {[
                  { id: 'home' as const, label: isJa ? 'ホーム' : 'Home', icon: 'Home' },
                  { id: 'new' as const, label: isJa ? '新規' : 'New', icon: 'Plus' },
                  { id: 'open' as const, label: isJa ? '開く' : 'Open', icon: 'FolderOpen' },
                  { id: 'diff' as const, label: 'Word Count & Diff', icon: 'GitCompare' },
                ].map((item) => {
                  const active = navSection === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setNavSection(item.id)}
                      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition cursor-pointer whitespace-nowrap"
                      style={
                        active
                          ? {
                              background: `rgba(${resolvedAccentRgb}, 0.2)`,
                              color: '#ffffff',
                              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2)',
                            }
                          : { color: 'rgba(255,255,255,0.65)' }
                      }
                    >
                      <Icon name={item.icon} size={15} style={{ color: active ? resolvedAccentHex : undefined }} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>

              {/* Quick Filter Shortcuts: Locked & Trash */}
              <div className="pt-3 border-t border-white/[0.07] space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    setNavSection('open');
                    setListFilterTab('locked');
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs text-white/60 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Icon name="Lock" size={14} />
                    <span>{isJa ? 'ロック済み' : 'Locked'}</span>
                  </span>
                  <span className="font-mono tabular-nums text-[10px] text-white/40">
                    {notes.filter((n) => n.isLocked && !n.trashed).length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNavSection('open');
                    setListFilterTab('trash');
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs text-white/60 hover:text-white hover:bg-white/[0.06] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Icon name="Trash2" size={14} />
                    <span>{isJa ? 'ゴミ箱' : 'Trash'}</span>
                  </span>
                  <span className="font-mono tabular-nums text-[10px] text-white/40">
                    {notes.filter((n) => n.trashed).length}
                  </span>
                </button>
              </div>
            </div>

            {/* Bottom Account Sync Status */}
            <div
              className="rounded-2xl p-3 space-y-1"
              style={{
                background: 'rgba(255,255,255,0.04)',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1)',
              }}
            >
              <div className="flex items-center gap-2 text-xs font-medium">
                <Icon name="Cloud" size={14} style={{ color: authUid ? '#34d399' : 'rgba(255,255,255,0.45)' }} />
                <span className="truncate">{authUid ? user?.name || 'Synced' : isJa ? 'ローカル同期' : 'Local Mode'}</span>
              </div>
              <div className="text-[10px] text-white/45 truncate">
                {authUid ? 'Firestore + IndexedDB' : isJa ? 'IndexedDB 自動保存' : 'IndexedDB Auto-Save'}
              </div>
            </div>
          </aside>

          {/* Right Main Dashboard Content */}
          <main className="flex-1 min-w-0 overflow-y-auto p-6 sm:p-8">
            {navSection === 'diff' ? (
              <div className="h-full min-h-[540px]">
                <WordCountDiffView />
              </div>
            ) : (
              <div className="max-w-5xl mx-auto space-y-7 pb-12">
                {/* Top Greeting & Real-Time Search Bar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                      {greetingText}{user?.name ? (isJa ? `、${user.name}さん` : `, ${user.name}`) : ''}
                    </h1>
                    <p className="text-xs text-white/50 mt-1">
                      {isJa ? 'テキスト・手書き・PDF注釈・付箋をシームレスに統合' : 'Text, pressure ink, smart shapes, PDF annotation & live stickies'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="relative w-full sm:w-72">
                      <Icon
                        name="Search"
                        size={15}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/45 pointer-events-none"
                      />
                      <input
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder={isJa ? 'ノート・タグを検索...' : 'Search notes & tags...'}
                        className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/[0.07] text-xs text-white placeholder-white/40 outline-none focus:bg-white/[0.11] transition"
                        style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12)' }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => createFromTemplate(NOTE_TEMPLATES[0])}
                      className="px-4 py-2 rounded-xl text-xs font-bold text-black shrink-0 cursor-pointer whitespace-nowrap"
                      style={{ background: 'var(--os-accent)' }}
                    >
                      + New Note
                    </button>
                  </div>
                </div>

                {/* Top Section: Template Cards Row (shown in Home and New) */}
                {(navSection === 'home' || navSection === 'new') && (
                  <section className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-white/85">
                        {isJa ? '新規作成・テンプレート' : 'Templates & Quick Start'}
                      </h2>
                      <span className="text-[11px] text-white/45">
                        {NOTE_TEMPLATES.length} {isJa ? '種類' : 'templates'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                      {NOTE_TEMPLATES.map((tpl) => {
                        const isTplPinned = pinnedTemplates.includes(tpl.id);
                        return (
                          <div
                            key={tpl.id}
                            onClick={() => createFromTemplate(tpl)}
                            className="group relative rounded-2xl p-3 cursor-pointer transition-transform duration-200 hover:-translate-y-1 flex flex-col justify-between min-h-[138px]"
                            style={{
                              background: 'linear-gradient(155deg, rgba(18,24,42,0.78), rgba(9,13,26,0.88))',
                              backdropFilter: 'blur(22px)',
                              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14), 0 12px 26px rgba(0,0,0,0.4)',
                            }}
                          >
                            {/* Miniature Paper Thumbnail Preview */}
                            <div
                              className="h-14 rounded-xl mb-2.5 p-2 flex items-start justify-between relative overflow-hidden"
                              style={{
                                backgroundColor: PAPER_BG_STYLES[tpl.bgColor].bg,
                                ...getPaperPatternStyle(tpl.paperStyle, PAPER_BG_STYLES[tpl.bgColor].line),
                                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12)',
                              }}
                            >
                              <Icon name={tpl.icon} size={15} style={{ color: resolvedAccentHex }} />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPinnedTemplates((prev) =>
                                    prev.includes(tpl.id) ? prev.filter((x) => x !== tpl.id) : [...prev, tpl.id]
                                  );
                                }}
                                className="p-0.5 rounded hover:bg-white/15 cursor-pointer"
                                title={isJa ? 'テンプレートを固定' : 'Pin template'}
                              >
                                <Icon
                                  name="Pin"
                                  size={11}
                                  className={isTplPinned ? 'text-amber-400' : 'text-white/35'}
                                />
                              </button>
                            </div>
                            <div>
                              <div className="text-xs font-semibold text-white truncate">
                                {isJa ? tpl.name : tpl.nameEn}
                              </div>
                              <div className="text-[10px] text-white/45 line-clamp-2 mt-0.5">
                                {isJa ? tpl.desc : tpl.descEn}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Bottom Section: Notes List (Recent / Pinned / Category / Color / List-Grid Switch) */}
                {navSection !== 'new' && (
                  <section className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {[
                          { id: 'recent' as const, label: isJa ? '最近使ったアイテム' : 'Recent' },
                          { id: 'pinned' as const, label: isJa ? '固定 (Pinned)' : 'Pinned' },
                          { id: 'category' as const, label: isJa ? 'カテゴリ別' : 'Categories' },
                          { id: 'locked' as const, label: isJa ? 'ロック済み' : 'Locked' },
                          { id: 'trash' as const, label: isJa ? 'ゴミ箱' : 'Trash' },
                        ].map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setListFilterTab(t.id)}
                            className="px-3 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer whitespace-nowrap"
                            style={
                              listFilterTab === t.id
                                ? { background: `rgba(${resolvedAccentRgb}, 0.22)`, color: '#ffffff' }
                                : { background: 'rgba(255,255,255,0.05)', color: 'rgba(255,255,255,0.6)' }
                            }
                          >
                            {t.label}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-2">
                        {/* Color Label Filter */}
                        <div className="flex items-center gap-1 px-2 py-1 rounded-xl bg-white/[0.05]">
                          <button
                            type="button"
                            onClick={() => setSelectedColorFilter('all')}
                            className={`text-[10px] px-1.5 py-0.5 rounded cursor-pointer ${
                              selectedColorFilter === 'all' ? 'bg-white/15 text-white' : 'text-white/45'
                            }`}
                          >
                            All
                          </button>
                          {COLOR_LABELS.filter((c) => c.id !== 'none').map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => setSelectedColorFilter(c.id)}
                              className="w-3.5 h-3.5 rounded-full transition-transform cursor-pointer"
                              style={{
                                backgroundColor: c.hex,
                                transform: selectedColorFilter === c.id ? 'scale(1.25)' : 'scale(1)',
                                boxShadow: selectedColorFilter === c.id ? '0 0 0 2px #fff' : 'none',
                              }}
                              title={c.name}
                            />
                          ))}
                        </div>

                        {/* List / Grid Switch */}
                        <div className="flex items-center gap-1 p-1 rounded-xl bg-white/[0.06]">
                          <button
                            type="button"
                            onClick={() => setViewLayout('list')}
                            className={`p-1.5 rounded-lg cursor-pointer ${
                              viewLayout === 'list' ? 'bg-white/15 text-white' : 'text-white/50'
                            }`}
                            title={isJa ? 'リスト表示' : 'List View'}
                          >
                            <Icon name="List" size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => setViewLayout('grid')}
                            className={`p-1.5 rounded-lg cursor-pointer ${
                              viewLayout === 'grid' ? 'bg-white/15 text-white' : 'text-white/50'
                            }`}
                            title={isJa ? 'グリッドカード表示' : 'Grid View'}
                          >
                            <Icon name="LayoutGrid" size={14} />
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Category Sub-bar when Category or Open selected */}
                    {(listFilterTab === 'category' || navSection === 'open') && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {CATEGORIES.map((cat) => (
                          <button
                            key={cat.id}
                            type="button"
                            onClick={() => setSelectedCategory(cat.id)}
                            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition"
                            style={
                              selectedCategory === cat.id
                                ? { background: resolvedAccentHex, color: '#060a14' }
                                : { background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.7)' }
                            }
                          >
                            <Icon name={cat.icon} size={12} />
                            <span>{cat.label}</span>
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Notes Rendering: Empty / List / Sticky Grid */}
                    {filteredNotes.length === 0 ? (
                      <div
                        className="rounded-2xl p-12 text-center text-white/50 space-y-2"
                        style={{ background: 'rgba(255,255,255,0.03)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)' }}
                      >
                        <Icon name="FileText" size={28} className="mx-auto opacity-45" />
                        <div className="text-sm text-white/70">
                          {isJa ? '表示するノートがありません' : 'No notes match this filter'}
                        </div>
                      </div>
                    ) : viewLayout === 'list' ? (
                      <div className="space-y-2">
                        {filteredNotes.map((n) => {
                          const labelHex = COLOR_LABELS.find((c) => c.id === n.colorLabel)?.hex || 'transparent';
                          return (
                            <div
                              key={n.id}
                              onClick={() => setActiveNoteId(n.id)}
                              className="group rounded-2xl px-4 py-3 flex items-center justify-between gap-4 cursor-pointer transition hover:bg-white/[0.08]"
                              style={{
                                background: 'rgba(15,21,36,0.72)',
                                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1)',
                              }}
                            >
                              <div className="flex items-center gap-3 min-w-0 flex-1">
                                <span
                                  className="w-2.5 h-2.5 rounded-full shrink-0"
                                  style={{
                                    backgroundColor: labelHex === 'transparent' ? 'rgba(255,255,255,0.2)' : labelHex,
                                  }}
                                />
                                {n.sketchThumb ? (
                                  <img
                                    src={n.sketchThumb}
                                    alt="Sketch"
                                    className="w-11 h-7 rounded-lg object-cover shrink-0 bg-black/30"
                                  />
                                ) : (
                                  <div className="w-9 h-9 rounded-xl bg-white/[0.06] flex items-center justify-center shrink-0">
                                    <Icon name={n.isLocked ? 'Lock' : 'FileText'} size={15} style={{ color: resolvedAccentHex }} />
                                  </div>
                                )}
                                <div className="min-w-0 flex-1">
                                  <div className="text-sm font-medium text-white truncate flex items-center gap-2">
                                    <span className="truncate">{n.title || (isJa ? '無題のノート' : 'Untitled')}</span>
                                    {n.isLocked && <Icon name="Lock" size={12} className="text-amber-300 shrink-0" />}
                                  </div>
                                  <div className="text-[11px] text-white/45 truncate">
                                    {n.category} · {n.folder} ·{' '}
                                    <span className="font-mono tabular-nums">
                                      {new Date(n.updatedAt).toLocaleString()}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    updateNoteRecord(n.id, { pinned: !n.pinned });
                                  }}
                                  className="p-2 rounded-xl hover:bg-white/10 transition cursor-pointer"
                                  title={isJa ? '固定' : 'Pin'}
                                >
                                  <Icon name="Pin" size={14} className={n.pinned ? 'text-amber-400' : 'text-white/40'} />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => sendNoteToSticky(n, e)}
                                  className="px-2.5 py-1.5 rounded-xl text-[11px] font-medium transition cursor-pointer flex items-center gap-1"
                                  style={
                                    n.isStickyActive
                                      ? { background: `rgba(${resolvedAccentRgb}, 0.25)`, color: '#ffffff' }
                                      : { background: 'rgba(255,255,255,0.07)', color: 'rgba(255,255,255,0.78)' }
                                  }
                                  title={isJa ? 'ワンクリックで付箋化' : 'Pop out as Sticky Note'}
                                >
                                  <span>📌</span>
                                  <span className="hidden sm:inline">{isJa ? '付箋化' : 'Sticky'}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {filteredNotes.map((n) => {
                          const labelHex = COLOR_LABELS.find((c) => c.id === n.colorLabel)?.hex || 'transparent';
                          return (
                            <div
                              key={n.id}
                              onClick={() => setActiveNoteId(n.id)}
                              className="rounded-2xl p-4 cursor-pointer transition-transform duration-200 hover:-translate-y-1 flex flex-col justify-between gap-3"
                              style={{
                                background: 'linear-gradient(155deg, rgba(18,25,44,0.82), rgba(9,13,26,0.9))',
                                backdropFilter: 'blur(22px)',
                                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14), 0 14px 30px rgba(0,0,0,0.42)',
                              }}
                            >
                              <div className="space-y-2">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span
                                      className="w-2.5 h-2.5 rounded-full shrink-0"
                                      style={{
                                        backgroundColor: labelHex === 'transparent' ? 'rgba(255,255,255,0.22)' : labelHex,
                                      }}
                                    />
                                    <h3 className="text-sm font-semibold text-white truncate">{n.title || 'Untitled'}</h3>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    {n.isLocked && <Icon name="Lock" size={13} className="text-amber-300" />}
                                    <button
                                      type="button"
                                      onClick={(e) => sendNoteToSticky(n, e)}
                                      className="px-1.5 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] cursor-pointer"
                                      title={isJa ? '付箋化' : 'Send to Sticky'}
                                    >
                                      📌
                                    </button>
                                  </div>
                                </div>
                                {n.sketchThumb && (
                                  <img
                                    src={n.sketchThumb}
                                    alt="Handwriting preview"
                                    className="w-full h-24 rounded-xl object-cover bg-black/30"
                                  />
                                )}
                                <p className="text-xs text-white/60 line-clamp-3 leading-relaxed">
                                  {n.isLocked
                                    ? isJa ? '暗号化ロック中 — クリックしてパスワードで復号' : 'Encrypted — click to unlock'
                                    : n.content || (isJa ? '内容なし' : 'Empty note')}
                                </p>
                              </div>
                              <div className="flex items-center justify-between text-[10px] text-white/45 pt-2 border-t border-white/[0.06]">
                                <span>{n.category} · {n.folder}</span>
                                <span className="font-mono tabular-nums">
                                  {new Date(n.updatedAt).toLocaleDateString()}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                )}
              </div>
            )}
          </main>
        </div>
      )}

      {/* =====================================================================
          VIEW 2: HYBRID NOTE EDITOR (Text + Ink + Smart Shape + PDF/Audio + Sticky)
         ===================================================================== */}
      {activeNote && (
        <div className="flex flex-1 min-h-0 overflow-hidden relative">
          {/* Collapsible Folder / Tag / Notes Tree Sidebar */}
          {editorSidebarOpen && (
            <>
              {isMobileUI && (
                <div
                  className="absolute inset-0 z-20 bg-black/55 backdrop-blur-sm"
                  onClick={() => setEditorSidebarOpen(false)}
                />
              )}
              <aside
                className={`${
                  isMobileUI ? 'absolute inset-y-0 left-0 z-30 w-[min(240px,80vw)] shadow-2xl' : 'w-56 shrink-0'
                } flex flex-col p-3 overflow-y-auto space-y-4`}
                style={{
                  background: 'rgba(10, 14, 26, 0.94)',
                  backdropFilter: 'blur(24px)',
                  boxShadow: 'inset -1px 0 0 rgba(255,255,255,0.07)',
                }}
              >
              <button
                type="button"
                onClick={() => setActiveNoteId(null)}
                className="w-full flex items-center gap-2 px-3 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] text-xs font-medium transition cursor-pointer"
              >
                <Icon name="ArrowLeft" size={14} />
                <span>{isJa ? 'ダッシュボードへ戻る' : 'Back to Dashboard'}</span>
              </button>

              {/* Folders */}
              <div className="space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-white/45 px-2">
                  {isJa ? 'フォルダ' : 'Folders'}
                </div>
                {['All', ...customFolders].map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setSelectedFolder(f)}
                    className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs cursor-pointer transition"
                    style={
                      selectedFolder === f
                        ? { background: `rgba(${resolvedAccentRgb}, 0.2)`, color: '#fff' }
                        : { color: 'rgba(255,255,255,0.65)' }
                    }
                  >
                    <span className="truncate">{f}</span>
                  </button>
                ))}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = newFolderInput.trim();
                    if (!trimmed || customFolders.includes(trimmed)) return;
                    setCustomFolders((prev) => [...prev, trimmed]);
                    setNewFolderInput('');
                  }}
                  className="flex items-center gap-1 pt-1"
                >
                  <input
                    value={newFolderInput}
                    onChange={(e) => setNewFolderInput(e.target.value)}
                    placeholder={isJa ? '+ フォルダ追加' : '+ Add folder'}
                    className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-white/[0.06] text-[11px] text-white outline-none"
                  />
                </form>
              </div>

              {/* Quick Switch Notes List */}
              <div className="space-y-1 flex-1 min-h-0">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-white/45 px-2">
                  {isJa ? 'ノート一覧' : 'Notes'}
                </div>
                {notes
                  .filter((n) => !n.trashed && (selectedFolder === 'All' || n.folder === selectedFolder))
                  .map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => setActiveNoteId(n.id)}
                      className="w-full text-left px-2.5 py-2 rounded-xl text-xs transition cursor-pointer truncate flex items-center justify-between gap-1.5"
                      style={
                        n.id === activeNote.id
                          ? { background: 'rgba(255,255,255,0.12)', color: '#fff', fontWeight: 600 }
                          : { color: 'rgba(255,255,255,0.6)' }
                      }
                    >
                      <span className="truncate">{n.title || 'Untitled'}</span>
                      {n.isLocked && <Icon name="Lock" size={11} className="text-amber-300 shrink-0" />}
                    </button>
                  ))}
              </div>
            </aside>
            </>
          )}

          {/* Right Main Hybrid Canvas Pane */}
          <div className="flex-1 flex flex-col min-w-0 min-h-0 relative">
            {/* Top Editor Toolbar */}
            <header
              className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0"
              style={{
                background: 'rgba(10, 14, 26, 0.8)',
                backdropFilter: 'blur(24px)',
                boxShadow: 'inset 0 -1px 0 rgba(255,255,255,0.08)',
              }}
            >
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => setEditorSidebarOpen((s) => !s)}
                  className="w-8 h-8 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] flex items-center justify-center shrink-0 cursor-pointer"
                  title={isJa ? 'サイドバー切替' : 'Toggle Sidebar'}
                >
                  <Icon name="PanelLeft" size={15} />
                </button>
                <input
                  value={activeNote.title}
                  onChange={(e) => updateNoteRecord(activeNote.id, { title: e.target.value })}
                  placeholder={isJa ? 'ノートタイトル...' : 'Note title...'}
                  className="flex-1 min-w-[140px] bg-transparent text-sm sm:text-base font-bold text-white outline-none truncate"
                />
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                {/* Paper Style Selector */}
                <select
                  value={activeNote.paperStyle}
                  onChange={(e) =>
                    updateNoteRecord(activeNote.id, { paperStyle: e.target.value as CloudNoteRecord['paperStyle'] })
                  }
                  className="px-2 py-1.5 rounded-xl bg-white/[0.07] text-[11px] text-white outline-none cursor-pointer"
                >
                  <option value="plain" className="bg-slate-900">{isJa ? '無地' : 'Plain'}</option>
                  <option value="lined" className="bg-slate-900">{isJa ? '横罫線' : 'Lined'}</option>
                  <option value="grid" className="bg-slate-900">{isJa ? '方眼' : 'Grid'}</option>
                  <option value="dot" className="bg-slate-900">{isJa ? 'ドット方眼' : 'Dot Grid'}</option>
                </select>

                {/* Paper Theme */}
                <select
                  value={activeNote.bgColor}
                  onChange={(e) =>
                    updateNoteRecord(activeNote.id, { bgColor: e.target.value as CloudNoteRecord['bgColor'] })
                  }
                  className="px-2 py-1.5 rounded-xl bg-white/[0.07] text-[11px] text-white outline-none cursor-pointer"
                >
                  <option value="dark" className="bg-slate-900">Obsidian</option>
                  <option value="slate" className="bg-slate-900">Slate</option>
                  <option value="white" className="bg-slate-900">Paper Light</option>
                  <option value="amber" className="bg-slate-900">Warm Amber</option>
                  <option value="mint" className="bg-slate-900">Deep Mint</option>
                  <option value="violet" className="bg-slate-900">Midnight Violet</option>
                </select>

                {/* Color Label Dot Cycle */}
                <div className="flex items-center gap-1 px-2 py-1.5 rounded-xl bg-white/[0.06]">
                  {COLOR_LABELS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => updateNoteRecord(activeNote.id, { colorLabel: c.id })}
                      className="w-3.5 h-3.5 rounded-full cursor-pointer transition-transform"
                      style={{
                        backgroundColor: c.id === 'none' ? 'rgba(255,255,255,0.2)' : c.hex,
                        transform: activeNote.colorLabel === c.id ? 'scale(1.25)' : 'scale(1)',
                        boxShadow: activeNote.colorLabel === c.id ? '0 0 0 1.5px #fff' : 'none',
                      }}
                      title={`Label: ${c.name}`}
                    />
                  ))}
                </div>

                {/* Reminder Alarm Button */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowReminderPopover((v) => !v)}
                    className="w-8 h-8 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] flex items-center justify-center cursor-pointer"
                    style={activeNote.reminderAt ? { color: resolvedAccentHex } : undefined}
                    title={isJa ? 'リマインダー＆アラーム' : 'Reminder & Alarm'}
                  >
                    <Icon name="Bell" size={14} />
                  </button>
                  {showReminderPopover && (
                    <div
                      className="absolute right-0 top-10 z-50 w-64 rounded-2xl p-3.5 space-y-2.5 text-white"
                      style={{
                        background: 'rgba(12,17,32,0.95)',
                        backdropFilter: 'blur(26px)',
                        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18), 0 18px 42px rgba(0,0,0,0.6)',
                      }}
                    >
                      <div className="text-xs font-semibold">{isJa ? 'リマインダー設定' : 'Set Reminder'}</div>
                      <input
                        type="datetime-local"
                        value={reminderDateTime}
                        onChange={(e) => setReminderDateTime(e.target.value)}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-black/40 text-xs text-white outline-none"
                      />
                      <select
                        value={reminderRepeat}
                        onChange={(e) => setReminderRepeat(e.target.value as 'none' | 'daily' | 'weekly')}
                        className="w-full px-2.5 py-1.5 rounded-xl bg-black/40 text-xs text-white outline-none"
                      >
                        <option value="none">{isJa ? '繰り返しなし' : 'One-time'}</option>
                        <option value="daily">{isJa ? '毎日' : 'Daily'}</option>
                        <option value="weekly">{isJa ? '毎週' : 'Weekly'}</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          const ts = reminderDateTime ? new Date(reminderDateTime).getTime() : Date.now() + 60000;
                          if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
                            void Notification.requestPermission().catch(() => {});
                          }
                          updateNoteRecord(activeNote.id, { reminderAt: ts, reminderRepeat });
                          setShowReminderPopover(false);
                          triggerDynamicIsland(isJa ? 'リマインダー登録完了' : 'Reminder Set', new Date(ts).toLocaleString(), 'Bell');
                        }}
                        className="w-full py-1.5 rounded-xl text-xs font-bold text-black cursor-pointer"
                        style={{ background: resolvedAccentHex }}
                      >
                        {isJa ? 'アラームを設定' : 'Save Alarm'}
                      </button>
                    </div>
                  )}
                </div>

                {/* Password Lock Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    if (activeNote.isLocked && unlockedSecrets[activeNote.id]) {
                      // Remove lock
                      updateNoteRecord(activeNote.id, {
                        isLocked: false,
                        content: unlockedSecrets[activeNote.id].content,
                        inkData: unlockedSecrets[activeNote.id].inkData,
                        encryptedPayload: undefined,
                        lockSalt: undefined,
                      });
                      triggerDynamicIsland(isJa ? 'ロックを解除しました' : 'Lock Removed', activeNote.title, 'Unlock');
                    } else if (activeNote.isLocked) {
                      setLockModalMode('unlock');
                    } else {
                      setLockModalMode('set');
                    }
                  }}
                  className="w-8 h-8 rounded-xl bg-white/[0.07] hover:bg-white/[0.14] flex items-center justify-center cursor-pointer"
                  style={activeNote.isLocked ? { color: '#fbbf24' } : undefined}
                  title={isJa ? 'パスワードロック' : 'Password Lock'}
                >
                  <Icon name={activeNote.isLocked ? 'Lock' : 'Unlock'} size={14} />
                </button>

                {/* Send to Sticky Button (Note -> Sticky) */}
                <button
                  type="button"
                  onClick={() => sendNoteToSticky(activeNote)}
                  className="px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                  style={
                    activeNote.isStickyActive
                      ? { background: 'var(--os-accent)', color: '#060a14' }
                      : { background: 'rgba(255,255,255,0.1)', color: '#ffffff' }
                  }
                >
                  <span>📌</span>
                  <span>{isJa ? '付箋としてフロート表示' : 'Send to Sticky'}</span>
                </button>

                {/* Trash / Delete */}
                <button
                  type="button"
                  onClick={() => {
                    if (activeNote.trashed) {
                      const next = notes.filter((n) => n.id !== activeNote.id);
                      setNotes(next);
                      saveLocalNotesV2(next);
                      void deleteNoteFromCloud(activeNote.id).catch(() => {});
                    } else {
                      updateNoteRecord(activeNote.id, { trashed: true, isStickyActive: false });
                      removeSharedStickyNote(`sticky-note-${activeNote.id}`);
                    }
                    setActiveNoteId(null);
                  }}
                  className="w-8 h-8 rounded-xl bg-white/[0.07] hover:bg-rose-500/25 hover:text-rose-300 flex items-center justify-center cursor-pointer"
                  title={isJa ? 'ゴミ箱へ移動' : 'Move to Trash'}
                >
                  <Icon name="Trash2" size={14} />
                </button>
              </div>
            </header>

            {/* Locked Gate OR Hybrid Text + Ink + Media Canvas */}
            {isCurrentNoteBlockedByLock ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-4">
                <div className="w-14 h-14 rounded-2xl bg-amber-500/15 text-amber-300 flex items-center justify-center">
                  <Icon name="Lock" size={26} />
                </div>
                <div>
                  <h3 className="text-lg font-bold">{isJa ? 'このノートは暗号化ロックされています' : 'This Note is Encrypted'}</h3>
                  <p className="text-xs text-white/55 mt-1">
                    {isJa ? 'AES-GCM で保護されています。パスワードまたはPINを入力して復号してください。' : 'Protected with AES-GCM encryption. Enter password or PIN to decrypt.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setLockModalMode('unlock')}
                  className="px-5 py-2.5 rounded-xl text-xs font-bold text-black cursor-pointer"
                  style={{ background: 'var(--os-accent)' }}
                >
                  {isJa ? 'ロックを解除する' : 'Unlock Note'}
                </button>
              </div>
            ) : (
              <div
                className="flex-1 overflow-y-auto relative pb-24"
                style={{
                  backgroundColor: paperVisual.bg,
                  color: paperVisual.text,
                  ...getPaperPatternStyle(activeNote.paperStyle, paperVisual.line),
                }}
              >
                <div className="relative max-w-4xl mx-auto min-h-[760px] p-6 sm:p-8 space-y-5">
                  {/* Tags & Category Row */}
                  <div className="flex flex-wrap items-center gap-2 text-xs relative z-20">
                    <select
                      value={activeNote.category}
                      onChange={(e) =>
                        updateNoteRecord(activeNote.id, { category: e.target.value as CloudNoteRecord['category'] })
                      }
                      className="px-2.5 py-1 rounded-lg bg-black/25 text-inherit text-[11px] outline-none"
                    >
                      {CATEGORIES.filter((c) => c.id !== 'All').map((c) => (
                        <option key={c.id} value={c.id} className="bg-slate-900 text-white">
                          {c.label}
                        </option>
                      ))}
                    </select>
                    {activeNote.tags.map((tag) => (
                      <span
                        key={tag}
                        className="text-[11px] opacity-70 flex items-center gap-1"
                      >
                        #{tag}
                        <button
                          type="button"
                          onClick={() =>
                            updateNoteRecord(activeNote.id, { tags: activeNote.tags.filter((t) => t !== tag) })
                          }
                          className="hover:text-rose-400 cursor-pointer"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const t = newTagText.trim().slice(0, 24);
                        if (!t || activeNote.tags.includes(t)) return;
                        updateNoteRecord(activeNote.id, { tags: [...activeNote.tags, t] });
                        setNewTagText('');
                      }}
                    >
                      <input
                        value={newTagText}
                        onChange={(e) => setNewTagText(e.target.value)}
                        placeholder="+ tag"
                        className="w-20 bg-transparent text-[11px] opacity-65 outline-none border-b border-current/20"
                      />
                    </form>
                    <button
                      type="button"
                      onClick={() => setMarkdownPreview((p) => !p)}
                      className="ml-auto px-2.5 py-1 rounded-lg bg-black/20 text-[11px] cursor-pointer"
                    >
                      {markdownPreview ? (isJa ? '編集へ戻る' : 'Edit') : 'Markdown Preview'}
                    </button>
                  </div>

                  {/* Text / Markdown Layer */}
                  <div className="relative z-10">
                    {markdownPreview ? (
                      <div className="prose prose-invert max-w-none text-sm leading-relaxed whitespace-pre-wrap">
                        {currentNoteContent || (isJa ? '内容がありません' : 'Empty note')}
                      </div>
                    ) : (
                      <textarea
                        value={currentNoteContent}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (activeNote.isLocked) {
                            setUnlockedSecrets((prev) => ({
                              ...prev,
                              [activeNote.id]: { ...prev[activeNote.id], content: val },
                            }));
                          } else {
                            updateNoteRecord(activeNote.id, { content: val });
                          }
                        }}
                        placeholder={isJa ? 'Markdown・テキストを入力... 下部バーから手書きペンやSmart Shapeにいつでも切替できます。' : 'Write Markdown or switch to Pen / Smart Shape below...'}
                        className="w-full min-h-[240px] bg-transparent text-sm leading-7 outline-none resize-y placeholder-current/35"
                        style={{ pointerEvents: editorMode === 'text' ? 'auto' : 'none' }}
                      />
                    )}
                  </div>

                  {/* Interactive Checklist (To-Do with Reorder) */}
                  <div
                    className="relative z-20 rounded-2xl p-4 space-y-2"
                    style={{
                      background: 'rgba(0,0,0,0.18)',
                      boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)',
                      pointerEvents: editorMode === 'text' ? 'auto' : 'none',
                    }}
                  >
                    <div className="text-xs font-semibold opacity-75 flex items-center gap-1.5">
                      <Icon name="CheckSquare" size={14} style={{ color: resolvedAccentHex }} />
                      <span>{isJa ? 'チェックリスト (To-Do)' : 'Checklist'}</span>
                    </div>
                    {(activeNote.checklist || []).map((item, idx) => (
                      <div key={item.id} className="flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          checked={item.done}
                          onChange={() => {
                            const next = (activeNote.checklist || []).map((c) =>
                              c.id === item.id ? { ...c, done: !c.done } : c
                            );
                            updateNoteRecord(activeNote.id, { checklist: next });
                          }}
                          style={{ accentColor: resolvedAccentHex }}
                          className="cursor-pointer"
                        />
                        <span className={`flex-1 ${item.done ? 'line-through opacity-45' : ''}`}>{item.text}</span>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => {
                            const arr = [...(activeNote.checklist || [])];
                            [arr[idx - 1], arr[idx]] = [arr[idx], arr[idx - 1]];
                            updateNoteRecord(activeNote.id, { checklist: arr });
                          }}
                          className="p-1 opacity-55 hover:opacity-100 disabled:opacity-20 cursor-pointer"
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          disabled={idx === (activeNote.checklist || []).length - 1}
                          onClick={() => {
                            const arr = [...(activeNote.checklist || [])];
                            [arr[idx + 1], arr[idx]] = [arr[idx], arr[idx + 1]];
                            updateNoteRecord(activeNote.id, { checklist: arr });
                          }}
                          className="p-1 opacity-55 hover:opacity-100 disabled:opacity-20 cursor-pointer"
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateNoteRecord(activeNote.id, {
                              checklist: (activeNote.checklist || []).filter((c) => c.id !== item.id),
                            })
                          }
                          className="p-1 opacity-55 hover:text-rose-400 cursor-pointer"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        const t = newCheckText.trim();
                        if (!t) return;
                        updateNoteRecord(activeNote.id, {
                          checklist: [...(activeNote.checklist || []), { id: `chk_${Date.now()}`, text: t, done: false }],
                        });
                        setNewCheckText('');
                      }}
                      className="flex items-center gap-2 pt-1"
                    >
                      <input
                        value={newCheckText}
                        onChange={(e) => setNewCheckText(e.target.value)}
                        placeholder={isJa ? '+ タスクを追加して Enter...' : '+ Add checklist item...'}
                        className="flex-1 bg-transparent text-xs outline-none opacity-80 placeholder-current/40"
                      />
                    </form>
                  </div>

                  {/* Embedded Media Blocks: Voice Memos, Images & PDF Pages (under the Ink Canvas for Direct Annotation!) */}
                  {(activeNote.attachments || []).length > 0 && (
                    <div className="space-y-4 relative z-10">
                      {(activeNote.attachments || []).map((att) => {
                        const url = attachmentUrls[att.id] || att.storageUrl;
                        const pdfPages = pdfPageImages[att.id];
                        return (
                          <div
                            key={att.id}
                            className="rounded-2xl p-3 space-y-2"
                            style={{ background: 'rgba(0,0,0,0.24)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1)' }}
                          >
                            <div className="flex items-center justify-between text-[11px] opacity-75">
                              <span className="truncate font-medium">
                                {att.name} · {att.syncStatus === 'synced' ? 'Cloud' : 'IndexedDB'}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  updateNoteRecord(activeNote.id, {
                                    attachments: (activeNote.attachments || []).filter((a) => a.id !== att.id),
                                  })
                                }
                                className="hover:text-rose-400 cursor-pointer relative z-30"
                              >
                                {isJa ? '削除' : 'Remove'}
                              </button>
                            </div>
                            {att.kind === 'audio' && url && (
                              <audio controls src={url} className="w-full h-9 relative z-30" />
                            )}
                            {att.kind === 'image' && url && (
                              <img src={url} alt={att.name} referrerPolicy="no-referrer" className="w-full max-h-[420px] object-contain rounded-xl" />
                            )}
                            {att.kind === 'pdf' && (
                              <div className="space-y-3">
                                {pdfPages && pdfPages.length > 0 ? (
                                  pdfPages.map((pg, idx) => (
                                    <img
                                      key={idx}
                                      src={pg}
                                      alt={`${att.name} Page ${idx + 1}`}
                                      className="w-full rounded-xl shadow-md"
                                    />
                                  ))
                                ) : (
                                  <div className="text-xs opacity-65 p-4 rounded-xl bg-black/20">
                                    {isJa ? 'PDF ページプレビュー準備済み（この上から直接ペン注釈できます）' : 'PDF attached — annotate directly over this layer with Pen tools'}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Full-Page Vector Handwriting & Smart Shape Canvas Overlay */}
                  <canvas
                    ref={inkCanvasRef}
                    width={900}
                    height={920}
                    onPointerDown={handleInkPointerDown}
                    onPointerMove={handleInkPointerMove}
                    onPointerUp={handleInkPointerUp}
                    onPointerCancel={handleInkPointerUp}
                    className={`absolute inset-0 w-full h-full z-20 touch-none ${
                      editorMode === 'text' ? 'pointer-events-none' : 'pointer-events-auto cursor-crosshair'
                    }`}
                  />

                  {/* Smart Shape Snap Toast */}
                  {lastShapeNotice && (
                    <div
                      className="fixed top-20 left-1/2 -translate-x-1/2 z-50 px-4 py-1.5 rounded-full text-xs font-semibold text-black shadow-xl"
                      style={{ background: resolvedAccentHex }}
                    >
                      {lastShapeNotice} · {isJa ? 'Undoで元の手書き線に戻せます' : 'Undo restores freehand'}
                    </div>
                  )}

                  {/* Lasso Selection Action Bar (Move / Scale / Recolor / Delete) */}
                  {selectedStrokeIds.size > 0 && editorMode !== 'text' && (
                    <div
                      className="fixed top-20 right-8 z-50 rounded-2xl px-3 py-2 flex items-center gap-2 text-xs text-white"
                      style={{
                        background: 'rgba(12,17,32,0.92)',
                        backdropFilter: 'blur(20px)',
                        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2), 0 12px 30px rgba(0,0,0,0.55)',
                      }}
                    >
                      <span className="text-[11px] text-white/60">
                        {selectedStrokeIds.size} {isJa ? '選択中（ドラッグで移動）' : 'selected (drag)'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          commitStrokes(
                            strokes.map((s) => (selectedStrokeIds.has(s.id) ? transformStroke(s, 0, 0, 1.15) : s)),
                            strokes
                          )
                        }
                        className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                      >
                        +15%
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          commitStrokes(
                            strokes.map((s) => (selectedStrokeIds.has(s.id) ? transformStroke(s, 0, 0, 0.85) : s)),
                            strokes
                          )
                        }
                        className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                      >
                        -15%
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          commitStrokes(
                            strokes.map((s) => (selectedStrokeIds.has(s.id) ? { ...s, color: penColor } : s)),
                            strokes
                          )
                        }
                        className="px-2 py-1 rounded-lg bg-white/10 hover:bg-white/20 cursor-pointer"
                      >
                        {isJa ? '色変更' : 'Recolor'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          commitStrokes(strokes.filter((s) => !selectedStrokeIds.has(s.id)), strokes);
                          setSelectedStrokeIds(new Set());
                        }}
                        className="px-2 py-1 rounded-lg bg-rose-500/25 text-rose-300 cursor-pointer"
                      >
                        {isJa ? '削除' : 'Delete'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Bottom Liquid Glass Floating Toolbar (Text / Pen / Smart Shape / Media Insert) */}
            {!isCurrentNoteBlockedByLock && (
              <div className="absolute bottom-4 left-1/2 -translate-x-1/2 z-40 max-w-[96%] overflow-x-auto">
                <div
                  className="rounded-2xl px-3 py-2 flex items-center gap-2 text-white whitespace-nowrap"
                  style={{
                    background: 'linear-gradient(155deg, rgba(14,20,36,0.88), rgba(7,10,20,0.92))',
                    backdropFilter: 'blur(28px) saturate(185%)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2), 0 18px 42px rgba(0,0,0,0.6)',
                  }}
                >
                  {/* Primary Mode Switch: Text / Pen / Smart Shape */}
                  {[
                    { id: 'text' as const, label: isJa ? 'テキスト' : 'Text', icon: 'Type' },
                    { id: 'pen' as const, label: isJa ? 'ペン' : 'Pen', icon: 'PenTool' },
                    { id: 'shape' as const, label: isJa ? '図形整形' : 'Shape', icon: 'Shapes' },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setEditorMode(m.id);
                        if (m.id === 'shape') setSmartShapeEnabled(true);
                      }}
                      className="px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                      style={
                        editorMode === m.id
                          ? { background: resolvedAccentHex, color: '#060a14' }
                          : { background: 'rgba(255,255,255,0.06)', color: 'rgba(255,255,255,0.75)' }
                      }
                    >
                      <Icon name={m.icon} size={13} />
                      <span>{m.label}</span>
                    </button>
                  ))}

                  {/* Pen Sub-Tools when Pen or Shape mode active */}
                  {editorMode !== 'text' && (
                    <>
                      <div className="h-5 w-px bg-white/15" />
                      {[
                        { id: 'ballpoint' as const, label: isJa ? 'ボール' : 'Ball' },
                        { id: 'fountain' as const, label: isJa ? '万年筆' : 'Fountain' },
                        { id: 'highlighter' as const, label: isJa ? '蛍光' : 'Highlight' },
                        { id: 'eraser-stroke' as const, label: isJa ? '線消し' : 'Erase' },
                        { id: 'eraser-partial' as const, label: isJa ? '部分消' : 'Part' },
                        { id: 'lasso' as const, label: isJa ? '投げ縄' : 'Lasso' },
                      ].map((pt) => (
                        <button
                          key={pt.id}
                          type="button"
                          onClick={() => setPenTool(pt.id)}
                          className={`px-2 py-1 rounded-lg text-[11px] cursor-pointer transition ${
                            penTool === pt.id ? 'bg-white/20 text-white font-semibold' : 'text-white/60 hover:text-white'
                          }`}
                        >
                          {pt.label}
                        </button>
                      ))}

                      <div className="h-5 w-px bg-white/15" />

                      {/* Pen Colors */}
                      <div className="flex items-center gap-1">
                        {PEN_COLORS.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => setPenColor(hex)}
                            className="w-4 h-4 rounded-full cursor-pointer transition-transform"
                            style={{
                              backgroundColor: hex,
                              transform: penColor === hex ? 'scale(1.25)' : 'scale(1)',
                              boxShadow: penColor === hex ? '0 0 0 1.5px #fff' : 'none',
                            }}
                          />
                        ))}
                      </div>

                      <input
                        type="range"
                        min={1.5}
                        max={10}
                        step={0.5}
                        value={penWidth}
                        onChange={(e) => setPenWidth(Number(e.target.value))}
                        className="w-16 h-1 rounded-full appearance-none bg-white/20 cursor-pointer"
                        style={{ accentColor: resolvedAccentHex }}
                        title={isJa ? '線の太さ' : 'Stroke Width'}
                      />

                      <button
                        type="button"
                        onClick={() => setSmartShapeEnabled((v) => !v)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                          smartShapeEnabled ? 'bg-emerald-500/25 text-emerald-300' : 'bg-white/5 text-white/45'
                        }`}
                        title={isJa ? '図形・矢印自動整形 ON/OFF' : 'Auto Smart Shape'}
                      >
                        Smart {smartShapeEnabled ? 'ON' : 'OFF'}
                      </button>

                      <button
                        type="button"
                        onClick={handleUndoInk}
                        disabled={undoStack.length === 0}
                        className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                        title="Undo"
                      >
                        <Icon name="Undo2" size={13} />
                      </button>
                      <button
                        type="button"
                        onClick={handleRedoInk}
                        disabled={redoStack.length === 0}
                        className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30 cursor-pointer"
                        title="Redo"
                      >
                        <Icon name="Redo2" size={13} />
                      </button>
                    </>
                  )}

                  <div className="h-5 w-px bg-white/15" />

                  {/* Media Insertion: Image / PDF / Voice Memo */}
                  <label className="px-2 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-[11px] flex items-center gap-1 cursor-pointer">
                    <Icon name="Image" size={13} />
                    <span>{isJa ? '画像' : 'Img'}</span>
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => void handleInsertFile(e, 'image')} />
                  </label>
                  <label className="px-2 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-[11px] flex items-center gap-1 cursor-pointer">
                    <Icon name="FileText" size={13} />
                    <span>PDF</span>
                    <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => void handleInsertFile(e, 'pdf')} />
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleToggleVoiceMemo()}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                      isRecordingAudio ? 'bg-rose-500 text-white' : 'bg-white/[0.08] hover:bg-white/[0.15]'
                    }`}
                  >
                    <Icon name={isRecordingAudio ? 'Square' : 'Mic'} size={13} />
                    <span>{isRecordingAudio ? `${audioRecSec}s` : isJa ? '音声メモ' : 'Voice'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Password / PIN Lock Modal */}
      {lockModalMode && activeNote && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xl flex items-center justify-center p-4"
          onClick={() => {
            setLockModalMode(null);
            setLockPasswordInput('');
            setLockError('');
          }}
        >
          <form
            onSubmit={handleLockConfirm}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl p-6 text-white space-y-4"
            style={{
              background: 'linear-gradient(155deg, rgba(16,22,38,0.92), rgba(7,10,20,0.95))',
              backdropFilter: 'blur(30px)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.2), 0 28px 70px rgba(0,0,0,0.7)',
            }}
          >
            <h3 className="text-base font-bold">
              {lockModalMode === 'set'
                ? isJa ? 'ノートの暗号化ロックを設定' : 'Set Note Password / PIN'
                : isJa ? 'ロックを解除' : 'Unlock Encrypted Note'}
            </h3>
            <p className="text-xs text-white/60">
              {lockModalMode === 'set'
                ? isJa ? '本文と手書きデータを AES-GCM で暗号化します。' : 'Encrypts text & handwriting with AES-GCM.'
                : isJa ? '設定したパスワードまたはPINを入力してください。' : 'Enter your password or PIN to decrypt.'}
            </p>
            <input
              type="password"
              value={lockPasswordInput}
              onChange={(e) => setLockPasswordInput(e.target.value)}
              placeholder={isJa ? 'パスワード / PIN...' : 'Password or PIN...'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/40 text-sm text-white outline-none"
              style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12)' }}
              autoFocus
            />
            {lockError && <div className="text-xs text-rose-400">{lockError}</div>}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setLockModalMode(null);
                  setLockPasswordInput('');
                  setLockError('');
                }}
                className="px-4 py-2 rounded-xl bg-white/10 text-xs cursor-pointer"
              >
                {isJa ? 'キャンセル' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-xs font-bold text-black cursor-pointer"
                style={{ background: 'var(--os-accent)' }}
              >
                {lockModalMode === 'set' ? (isJa ? 'ロックする' : 'Encrypt & Lock') : isJa ? '復号して開く' : 'Unlock'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
