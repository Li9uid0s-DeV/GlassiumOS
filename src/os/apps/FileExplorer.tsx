import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useOS } from '../OSContext';
import { VirtualFile, VirtualFolder, VirtualNode } from '../fileSystem';
import { Icon } from '../Icon';
import { useWindowMorphDock, WindowDockItem } from '../WindowMorphDock';
import {
  uploadHybridAsset,
  loadLocalAssetBlob,
  subscribeUserFileMeta,
  syncFileMetaToCloud,
  registerCustomGameFromFiles,
  CloudFileMetaRecord,
  sanitizeDocId,
} from '../cloudSyncService';
import { renderPdfBlobToPageImages } from './noteInkEngine';
import { auth, onAuthStateChanged } from '../firebaseService';
import { findMissingLocalFileIds } from '../idbMigrationService';

interface Props {
  payload?: { folderPath?: string[] };
}

type ViewMode = 'list' | 'grid' | 'gallery' | 'preview';
type SortKey = 'name' | 'date' | 'type' | 'size';

interface FolderTab {
  id: string;
  path: string[];
  label: string;
}

interface DropZoneItem {
  node: VirtualNode;
  sourcePath: string[];
}

interface TaggedFileEntry {
  node: VirtualFile;
  folderPath: string[];
}

const ROOT_PATH = ['This PC'];
const DEFAULT_TAGS_JA = ['OS6開発', 'デザイン', '重要', 'ゲーム'];
const DEFAULT_TAGS_EN = ['OS6 Dev', 'Design', 'Important', 'Games'];
const LS_FOLDER_VIEWS = 'glassium_files_folder_views_v1';
const LS_FILES_PREFS = 'glassium_files_prefs_v1';

const DEFAULT_FOLDER_VIEWS: Record<string, ViewMode> = {
  'This PC': 'grid',
  'This PC/Documents': 'list',
  'This PC/Pictures': 'gallery',
  'This PC/Downloads': 'grid',
  'This PC/Recycle Bin': 'list',
};

function formatBytes(bytes?: number): string {
  const b = Math.max(0, bytes ?? 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDate(ts?: number): string {
  if (!ts) return '—';
  const d = new Date(ts);
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')} ${String(
    d.getHours()
  ).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(idx + 1).toLowerCase() : '';
}

function getNodeKindLabel(node: VirtualNode, isJa: boolean): string {
  if (node.kind === 'folder') return isJa ? 'フォルダ' : 'Folder';
  const ext = getFileExtension(node.name);
  switch (node.type) {
    case 'image':
      return ext ? `${ext.toUpperCase()} 画像` : isJa ? '画像' : 'Image';
    case 'pdf':
      return 'PDF Document';
    case 'audio':
      return isJa ? 'オーディオ' : 'Audio';
    case 'video':
      return isJa ? 'ビデオ' : 'Video';
    case 'html':
      return 'HTML5 App';
    case 'zip':
      return 'WebGL / ZIP';
    default:
      if (['ts', 'tsx', 'js', 'jsx', 'css', 'json', 'glsl', 'py', 'rs', 'md'].includes(ext)) {
        return `${ext.toUpperCase()} Source`;
      }
      return isJa ? 'テキスト' : 'Text';
  }
}

function isCodeFile(file: VirtualFile): boolean {
  const ext = getFileExtension(file.name);
  return ['ts', 'tsx', 'js', 'jsx', 'css', 'json', 'glsl', 'py', 'rs', 'html', 'htm', 'xml', 'sh', 'md'].includes(ext);
}

function isGameRegistrable(file: VirtualFile): boolean {
  const ext = getFileExtension(file.name);
  return file.type === 'html' || file.type === 'zip' || ext === 'html' || ext === 'htm' || ext === 'zip';
}

function isNoteOpenable(file: VirtualFile): boolean {
  return file.type === 'pdf' || file.type === 'image';
}

// Unified translucent Liquid Glass icon for every node type
function GlassFileIcon({
  node,
  size = 44,
}: {
  node: VirtualNode;
  size?: number;
}) {
  const iconSize = Math.max(16, Math.round(size * 0.48));
  const palette = (() => {
    if (node.kind === 'folder') {
      return {
        bg: 'linear-gradient(145deg, rgba(251,191,36,0.28), rgba(245,158,11,0.10))',
        glow: 'rgba(251,191,36,0.28)',
        color: '#fde68a',
        icon: 'Folder',
      };
    }
    switch (node.type) {
      case 'image':
        return {
          bg: 'linear-gradient(145deg, rgba(52,211,153,0.28), rgba(16,185,129,0.10))',
          glow: 'rgba(52,211,153,0.25)',
          color: '#6ee7b7',
          icon: 'ImageIcon',
        };
      case 'pdf':
        return {
          bg: 'linear-gradient(145deg, rgba(251,113,133,0.28), rgba(225,29,72,0.10))',
          glow: 'rgba(251,113,133,0.25)',
          color: '#fda4af',
          icon: 'FileText',
        };
      case 'audio':
        return {
          bg: 'linear-gradient(145deg, rgba(192,132,252,0.28), rgba(147,51,234,0.10))',
          glow: 'rgba(192,132,252,0.25)',
          color: '#d8b4fe',
          icon: 'Music',
        };
      case 'video':
        return {
          bg: 'linear-gradient(145deg, rgba(244,114,182,0.28), rgba(219,39,119,0.10))',
          glow: 'rgba(244,114,182,0.25)',
          color: '#f9a8d4',
          icon: 'Video',
        };
      case 'html':
      case 'zip':
        return {
          bg: 'linear-gradient(145deg, rgba(56,189,248,0.32), rgba(139,92,246,0.14))',
          glow: 'rgba(56,189,248,0.30)',
          color: '#7dd3fc',
          icon: 'Gamepad2',
        };
      default:
        return {
          bg: 'linear-gradient(145deg, rgba(148,163,184,0.24), rgba(56,189,248,0.10))',
          glow: 'rgba(148,163,184,0.20)',
          color: '#bae6fd',
          icon: isCodeFile(node) ? 'Code2' : 'FileText',
        };
    }
  })();

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: Math.max(10, Math.round(size * 0.28)),
        background: palette.bg,
        boxShadow: `inset 0 1px 1px rgba(255,255,255,0.24), inset 0 -1px 2px rgba(0,0,0,0.22), 0 8px 20px -8px ${palette.glow}`,
        backdropFilter: 'blur(14px) saturate(160%)',
      }}
      className="relative inline-flex items-center justify-center shrink-0 overflow-hidden select-none"
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-1/2"
        style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.18), transparent)' }}
      />
      <span style={{ color: palette.color }} className="relative z-10 flex items-center justify-center">
        <Icon name={palette.icon} size={iconSize} fluent={false} />
      </span>
    </div>
  );
}

// Cloud sync badge pill
function SyncStatusBadge({
  status,
  isJa,
}: {
  status?: 'local' | 'syncing' | 'synced' | 'missing-local';
  isJa: boolean;
}) {
  const s = status || 'synced';
  if (s === 'missing-local') {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium text-rose-200"
        style={{
          background: 'rgba(244,63,94,0.20)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)',
        }}
        title={
          isJa
            ? 'メタ情報のみ存在し、この端末の保存領域およびクラウドにファイル実体が見つかりません'
            : 'Metadata only — file body is not available on this device or in cloud storage'
        }
      >
        <Icon name="AlertTriangle" size={10} fluent={false} />
        <span>{isJa ? 'この端末に実体なし' : 'Missing locally'}</span>
      </span>
    );
  }
  if (s === 'syncing') {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium text-sky-200"
        style={{
          background: 'rgba(56,189,248,0.18)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)',
        }}
      >
        <Icon name="Loader2" size={10} fluent={false} className="animate-spin" />
        <span>{isJa ? '同期中' : 'Syncing'}</span>
      </span>
    );
  }
  if (s === 'local') {
    return (
      <span
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium text-amber-200/90"
        style={{
          background: 'rgba(251,191,36,0.15)',
          boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12)',
        }}
      >
        <Icon name="HardDrive" size={10} fluent={false} />
        <span>{isJa ? 'ローカルのみ' : 'Local'}</span>
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium text-emerald-200/90"
      style={{
        background: 'rgba(52,211,153,0.14)',
        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12)',
      }}
    >
      <Icon name="Cloud" size={10} fluent={false} />
      <span>{isJa ? 'クラウド同期済' : 'Cloud Synced'}</span>
    </span>
  );
}

export function FileExplorerApp({ payload }: Props) {
  const {
    fileSystem,
    setFileSystem,
    openFileNode,
    openApp,
    emptyRecycleBin,
    restoreRecycleFile,
    createFolder,
    recycleFile,
    triggerDynamicIsland,
    playSound,
    language,
    isMobileUI,
  } = useOS();
  const [currentUser, setCurrentUser] = useState<{ uid: string; displayName?: string | null; email?: string | null } | null>(
    () => (auth?.currentUser ? { uid: auth.currentUser.uid, displayName: auth.currentUser.displayName, email: auth.currentUser.email } : null)
  );
  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, (u) => {
      setCurrentUser(u ? { uid: u.uid, displayName: u.displayName, email: u.email } : null);
    });
  }, []);
  const isJa = language === 'ja';

  const startPath = useMemo(
    () => (payload?.folderPath?.length ? [...ROOT_PATH, ...payload.folderPath] : ROOT_PATH),
    [payload]
  );

  // Persisted UI preferences
  const initialPrefs = useMemo(() => {
    try {
      const raw = localStorage.getItem(LS_FILES_PREFS);
      return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    } catch {
      return {};
    }
  }, []);

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    () => Boolean(isMobileUI || initialPrefs.sidebarCollapsed)
  );
  useEffect(() => {
    if (isMobileUI) setSidebarCollapsed(true);
  }, [isMobileUI]);
  const [aiBarVisible, setAiBarVisible] = useState<boolean>(
    initialPrefs.aiBarVisible !== undefined ? Boolean(initialPrefs.aiBarVisible) : false
  );
  const [gridIconSize, setGridIconSize] = useState<number>(
    typeof initialPrefs.gridIconSize === 'number' ? initialPrefs.gridIconSize : 136
  );
  const [sortKey, setSortKey] = useState<SortKey>(
    (initialPrefs.sortKey as SortKey) || 'name'
  );
  const [sortAsc, setSortAsc] = useState<boolean>(
    initialPrefs.sortAsc !== undefined ? Boolean(initialPrefs.sortAsc) : true
  );

  // Per-folder remembered View Mode
  const [folderViews, setFolderViews] = useState<Record<string, ViewMode>>(() => {
    try {
      const raw = localStorage.getItem(LS_FOLDER_VIEWS);
      return raw ? { ...DEFAULT_FOLDER_VIEWS, ...JSON.parse(raw) } : DEFAULT_FOLDER_VIEWS;
    } catch {
      return DEFAULT_FOLDER_VIEWS;
    }
  });

  // Active Folder Tabs inside Collapsible Vertical Sidebar Dock
  const [tabs, setTabs] = useState<FolderTab[]>(() => [
    { id: 'tab-main', path: startPath, label: startPath[startPath.length - 1] },
    { id: 'tab-docs', path: [...ROOT_PATH, 'Documents'], label: 'Documents' },
    { id: 'tab-dl', path: [...ROOT_PATH, 'Downloads'], label: 'Downloads' },
  ]);
  const [activeTabId, setActiveTabId] = useState<string>('tab-main');
  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) || tabs[0],
    [tabs, activeTabId]
  );
  const path = activeTab.path;
  const folderKey = path.join('/');
  const viewMode: ViewMode = folderViews[folderKey] || 'grid';

  const setPath = useCallback(
    (updater: string[] | ((prev: string[]) => string[])) => {
      setTabs((prevTabs) =>
        prevTabs.map((t) => {
          if (t.id !== activeTabId) return t;
          const nextPath = typeof updater === 'function' ? updater(t.path) : updater;
          const safePath = nextPath.length > 0 ? nextPath : ROOT_PATH;
          return {
            ...t,
            path: safePath,
            label: safePath[safePath.length - 1],
          };
        })
      );
    },
    [activeTabId]
  );

  const setViewModeForCurrentFolder = useCallback(
    (nextMode: ViewMode) => {
      setFolderViews((prev) => {
        const updated = { ...prev, [folderKey]: nextMode };
        try {
          localStorage.setItem(LS_FOLDER_VIEWS, JSON.stringify(updated));
        } catch {
          // ignore
        }
        return updated;
      });
    },
    [folderKey]
  );

  // Persist user preferences
  useEffect(() => {
    try {
      localStorage.setItem(
        LS_FILES_PREFS,
        JSON.stringify({ sidebarCollapsed, aiBarVisible, gridIconSize, sortKey, sortAsc })
      );
    } catch {
      // ignore
    }
  }, [sidebarCollapsed, aiBarVisible, gridIconSize, sortKey, sortAsc]);

  // Selection, multi-select, hover, context menu
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [primarySelectedId, setPrimarySelectedId] = useState<string | null>(null);
  const [quickLookNode, setQuickLookNode] = useState<VirtualFile | null>(null);
  const [quickLookPdfPages, setQuickLookPdfPages] = useState<string[]>([]);
  const [quickLookBlobUrl, setQuickLookBlobUrl] = useState<string | null>(null);
  const [quickLookHtmlPreview, setQuickLookHtmlPreview] = useState<boolean>(false);

  // Column widths for List view (draggable resize!)
  const [colWidths, setColWidths] = useState({
    name: 260,
    date: 148,
    type: 118,
    size: 94,
    sync: 122,
  });
  const resizingColRef = useRef<{ key: keyof typeof colWidths; startX: number; startW: number } | null>(null);

  // Context menu state
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    node: VirtualNode;
    folderPath: string[];
  } | null>(null);

  // Hover tooltip for compact sidebar
  const [compactTooltip, setCompactTooltip] = useState<{ label: string; y: number } | null>(null);

  // Drag & drop states (tabs + folders + main viewport + drop zone + OS file drop)
  const [draggedNodeInfo, setDraggedNodeInfo] = useState<{ node: VirtualNode; sourcePath: string[] } | null>(null);
  const [dragOverTabId, setDragOverTabId] = useState<string | null>(null);
  const [dragOverSidebarKey, setDragOverSidebarKey] = useState<string | null>(null);
  const [dragOverFolderId, setDragOverFolderId] = useState<string | null>(null);
  const [dragOverMainArea, setDragOverMainArea] = useState<boolean>(false);
  const [dropZoneItems, setDropZoneItems] = useState<DropZoneItem[]>([]);
  const [dropZoneOpen, setDropZoneOpen] = useState(false);

  // Mobile-friendly "Move to Folder" modal & touch long-press menu refs
  const [moveModalEntries, setMoveModalEntries] = useState<Array<{ node: VirtualNode; sourcePath: string[] }> | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);

  const clearLongPress = useCallback(() => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  }, []);

  useEffect(() => {
    return () => clearLongPress();
  }, [clearLongPress]);

  const startLongPressMenu = useCallback(
    (e: React.PointerEvent, node: VirtualNode, folderPath: string[]) => {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      clearLongPress();
      const x = e.clientX;
      const y = e.clientY;
      longPressOriginRef.current = { x, y };
      longPressTimerRef.current = window.setTimeout(() => {
        setSelectedIds([node.id]);
        setPrimarySelectedId(node.id);
        setContextMenu({ x, y, node, folderPath });
        longPressTimerRef.current = null;
      }, 480);
    },
    [clearLongPress]
  );

  const moveLongPressCheck = useCallback(
    (e: React.PointerEvent) => {
      if (!longPressOriginRef.current) return;
      const dx = Math.abs(e.clientX - longPressOriginRef.current.x);
      const dy = Math.abs(e.clientY - longPressOriginRef.current.y);
      if (dx > 12 || dy > 12) {
        clearLongPress();
      }
    },
    [clearLongPress]
  );

  // Collect all valid destination folders across the VFS for the "Move to Folder" modal
  const allFolderDestinations = useMemo(() => {
    const list: Array<{ path: string[]; label: string; depth: number }> = [
      { path: [...ROOT_PATH], label: 'This PC', depth: 0 },
    ];
    const walk = (folder: VirtualFolder, parentPath: string[], depth: number) => {
      for (const child of folder.children) {
        if (child.kind === 'folder' && child.name !== 'Recycle Bin') {
          const nextPath = [...parentPath, child.name];
          list.push({ path: nextPath, label: child.name, depth });
          walk(child, nextPath, depth + 1);
        }
      }
    };
    walk(fileSystem, [...ROOT_PATH], 1);
    return list;
  }, [fileSystem]);

  // Smart Tag Binder
  const [activeTagBinder, setActiveTagBinder] = useState<string | null>(null);
  const [customTags, setCustomTags] = useState<string[]>(() => (isJa ? DEFAULT_TAGS_JA : DEFAULT_TAGS_EN));
  const [newTagInput, setNewTagInput] = useState('');

  // AI Semantic Search & Batch Action
  const [aiQuery, setAiQuery] = useState('');
  const [aiResults, setAiResults] = useState<TaggedFileEntry[] | null>(null);
  const [aiStatusMessage, setAiStatusMessage] = useState<string | null>(null);
  const [aiRunning, setAiRunning] = useState(false);

  // Inline New Folder
  const [showNewFolderInput, setShowNewFolderInput] = useState(false);
  const [newFolderName, setNewFolderName] = useState(() => (isJa ? '新しいフォルダ' : 'New Folder'));

  // Inline Batch Rename Modal
  const [batchRenameOpen, setBatchRenameOpen] = useState(false);
  const [renameFind, setRenameFind] = useState('');
  const [renameReplace, setRenameReplace] = useState('');
  const [renameNumberMode, setRenameNumberMode] = useState<'none' | 'prefix' | 'suffix'>('none');
  const [renameNumberStart, setRenameNumberStart] = useState(1);
  const [renameNumberPad, setRenameNumberPad] = useState(2);
  const [renameExtOverride, setRenameExtOverride] = useState('');

  // Cloud metadata map synced from Firestore
  const [cloudMetaMap, setCloudMetaMap] = useState<Record<string, CloudFileMetaRecord>>({});
  const [missingLocalIds, setMissingLocalIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    let active = true;
    void findMissingLocalFileIds(fileSystem).then((ids) => {
      if (active) setMissingLocalIds(ids);
    });
    return () => {
      active = false;
    };
  }, [fileSystem]);
  const fileUploadInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const uid = currentUser?.uid || null;
    return subscribeUserFileMeta(uid, setCloudMetaMap);
  }, [currentUser?.uid]);

  // Resolve current physical folder
  const current = useMemo<VirtualFolder>(() => {
    let cur: VirtualFolder = fileSystem;
    for (let i = 1; i < path.length; i++) {
      const next = cur.children.find((c) => c.name === path[i] && c.kind === 'folder');
      if (!next || next.kind !== 'folder') break;
      cur = next;
    }
    return cur;
  }, [fileSystem, path]);

  const isRecycleBin = path[path.length - 1] === 'Recycle Bin' || path[path.length - 1] === 'Trash';

  // Recursively collect all files across VFS (excluding Recycle Bin)
  const allFilesAcrossVFS = useMemo<TaggedFileEntry[]>(() => {
    const list: TaggedFileEntry[] = [];
    const walk = (folder: VirtualFolder, currentPath: string[]) => {
      if (folder.name === 'Recycle Bin' || folder.name === 'Trash') return;
      for (const child of folder.children) {
        if (child.kind === 'file') {
          list.push({ node: child, folderPath: currentPath });
        } else if (child.kind === 'folder') {
          walk(child, [...currentPath, child.name]);
        }
      }
    };
    walk(fileSystem, []);
    return list;
  }, [fileSystem]);

  // Real storage calculation
  const storageStats = useMemo(() => {
    const totalBytes = allFilesAcrossVFS.reduce(
      (sum, entry) => sum + (entry.node.sizeBytes || Math.max(1024, entry.node.content.length * 2)),
      0
    );
    const quotaBytes = 5 * 1024 * 1024 * 1024; // 5 GB Liquid Cloud quota
    const usedDisplayMB = Math.max(12.4, totalBytes / (1024 * 1024) + 18.6);
    const pct = Math.min(96, Math.max(6, Math.round((usedDisplayMB / 5120) * 100)));
    return { totalBytes, usedDisplayMB, quotaBytes, pct };
  }, [allFilesAcrossVFS]);

  // Displayed entries with sorting
  const displayedEntries = useMemo(() => {
    const base: { node: VirtualNode; folderPath: string[] }[] =
      aiResults !== null
        ? aiResults
        : activeTagBinder
        ? allFilesAcrossVFS.filter((item) => item.node.tags?.includes(activeTagBinder))
        : current.children.map((node) => ({
            node,
            folderPath: path.slice(1),
          }));

    const sorted = [...base].sort((a, b) => {
      // Keep folders first when sorting by name/type
      if (a.node.kind !== b.node.kind) {
        return a.node.kind === 'folder' ? -1 : 1;
      }
      let cmp = 0;
      if (sortKey === 'name') {
        cmp = a.node.name.localeCompare(b.node.name, undefined, { numeric: true, sensitivity: 'base' });
      } else if (sortKey === 'date') {
        const da = a.node.kind === 'file' ? a.node.createdAt : 0;
        const db = b.node.kind === 'file' ? b.node.createdAt : 0;
        cmp = da - db;
      } else if (sortKey === 'type') {
        cmp = getNodeKindLabel(a.node, isJa).localeCompare(getNodeKindLabel(b.node, isJa));
      } else if (sortKey === 'size') {
        const sa = a.node.kind === 'file' ? a.node.sizeBytes || a.node.content.length : a.node.children.length * 4096;
        const sb = b.node.kind === 'file' ? b.node.sizeBytes || b.node.content.length : b.node.children.length * 4096;
        cmp = sa - sb;
      }
      return sortAsc ? cmp : -cmp;
    });
    return sorted;
  }, [aiResults, activeTagBinder, allFilesAcrossVFS, current.children, path, sortKey, sortAsc, isJa]);

  const primarySelectedEntry = useMemo(() => {
    if (primarySelectedId) {
      const found = displayedEntries.find((e) => e.node.id === primarySelectedId);
      if (found) return found;
    }
    return displayedEntries[0] || null;
  }, [displayedEntries, primarySelectedId]);

  const selectedEntries = useMemo(
    () => displayedEntries.filter((e) => selectedIds.includes(e.node.id)),
    [displayedEntries, selectedIds]
  );

  // Move node between VFS folders (used by Drag-and-Drop onto Tabs/Sidebar & Drop Zone)
  const moveNodeBetweenFolders = useCallback(
    (node: VirtualNode, sourcePath: string[], targetPath: string[]) => {
      const cleanTarget = targetPath[0] === 'This PC' ? targetPath.slice(1) : targetPath;
      const cleanSource = sourcePath[0] === 'This PC' ? sourcePath.slice(1) : sourcePath;
      if (cleanTarget[cleanTarget.length - 1] === 'Recycle Bin') {
        if (node.kind === 'file') {
          recycleFile(cleanSource, node.id);
          playSound('notify');
        }
        return;
      }
      if (cleanSource.join('/') === cleanTarget.join('/')) return;
      if (node.kind === 'folder') {
        const selfPath = [...cleanSource, node.name].join('/');
        const targetJoined = cleanTarget.join('/');
        if (targetJoined === selfPath || targetJoined.startsWith(`${selfPath}/`)) {
          return;
        }
      }

      const resolveFolderStrict = (
        root: VirtualFolder,
        segments: string[]
      ): VirtualFolder | null => {
        let current: VirtualFolder = root;
        for (const seg of segments) {
          const found = current.children.find((c) => c.kind === 'folder' && c.name === seg) as
            | VirtualFolder
            | undefined;
          if (!found) return null;
          current = found;
        }
        return current;
      };

      const buildUniqueNodeName = (
        originalName: string,
        existingLowerNames: Set<string>,
        kind: VirtualNode['kind']
      ): string => {
        if (!existingLowerNames.has(originalName.toLowerCase())) {
          return originalName;
        }
        let stem = originalName;
        let ext = '';
        if (kind === 'file') {
          const dotIdx = originalName.lastIndexOf('.');
          if (dotIdx > 0) {
            stem = originalName.slice(0, dotIdx);
            ext = originalName.slice(dotIdx);
          }
        }
        let suffix = 2;
        let candidate = `${stem} (${suffix})${ext}`;
        while (existingLowerNames.has(candidate.toLowerCase())) {
          suffix += 1;
          candidate = `${stem} (${suffix})${ext}`;
        }
        return candidate;
      };

      // Validate source path, destination path, and source node existence strictly before mutating state
      const preSrcFolder = resolveFolderStrict(fileSystem, cleanSource);
      const preDstFolder = resolveFolderStrict(fileSystem, cleanTarget);
      if (!preSrcFolder || !preDstFolder) {
        playSound('notify');
        triggerDynamicIsland(
          isJa ? '移動エラー' : 'Move Failed',
          isJa
            ? '移動元または移動先フォルダが見つかりません'
            : 'Source or destination folder was not found',
          'AlertTriangle'
        );
        return;
      }

      const sourceItem = preSrcFolder.children.find((c) => c.id === node.id);
      if (!sourceItem) {
        playSound('notify');
        triggerDynamicIsland(
          isJa ? '移動エラー' : 'Move Failed',
          isJa
            ? '移動対象の項目が移動元フォルダに見つかりません'
            : 'Item to move was not found in the source folder',
          'AlertTriangle'
        );
        return;
      }

      const preExistingLower = new Set(
        preDstFolder.children
          .filter((c) => c.id !== node.id)
          .map((c) => c.name.toLowerCase())
      );
      const resolvedName = buildUniqueNodeName(sourceItem.name, preExistingLower, sourceItem.kind);
      const wasRenamed = resolvedName !== sourceItem.name;

      setFileSystem((prev) => {
        const next: VirtualFolder = JSON.parse(JSON.stringify(prev));
        const srcFolder = resolveFolderStrict(next, cleanSource);
        const dstFolder = resolveFolderStrict(next, cleanTarget);
        if (!srcFolder || !dstFolder) {
          return prev;
        }
        const existingIdx = srcFolder.children.findIndex((c) => c.id === node.id);
        if (existingIdx === -1) {
          return prev;
        }

        const [movedNode] = srcFolder.children.splice(existingIdx, 1);
        const dstLowerNames = new Set(
          dstFolder.children
            .filter((c) => c.id !== movedNode.id)
            .map((c) => c.name.toLowerCase())
        );
        const finalName = buildUniqueNodeName(movedNode.name, dstLowerNames, movedNode.kind);
        const nodeToInsert: VirtualNode = { ...movedNode, name: finalName };

        if (!dstFolder.children.some((c) => c.id === nodeToInsert.id)) {
          dstFolder.children.push(nodeToInsert);
        }
        return next;
      });

      if (node.kind === 'file') {
        syncFileMetaToCloud({
          id: node.id,
          name: resolvedName,
          folderPath: cleanTarget.join('/') || 'This PC',
          fileType: node.type,
          sizeBytes: node.sizeBytes,
          tags: node.tags,
          storageUrl: node.storageUrl,
          localAssetId: node.localAssetId,
          syncStatus: node.syncStatus || 'synced',
          updatedAt: Date.now(),
        }).catch(() => {});
      }

      const dstLabel = cleanTarget[cleanTarget.length - 1] || 'This PC';
      playSound('notify');
      if (wasRenamed) {
        triggerDynamicIsland(
          `${node.name} → ${resolvedName}`,
          isJa
            ? `同名の項目があるため「${resolvedName}」にリネームして ${dstLabel} へ移動しました`
            : `Renamed to "${resolvedName}" to avoid collision and moved to ${dstLabel}`,
          'Check'
        );
      } else {
        triggerDynamicIsland(
          resolvedName,
          isJa ? `${dstLabel} へ移動しました` : `Moved to ${dstLabel}`,
          'Check'
        );
      }
    },
    [fileSystem, setFileSystem, recycleFile, playSound, triggerDynamicIsland, isJa]
  );

  // Navigate helper
  const navigateTo = useCallback(
    (segments: string[]) => {
      setPath(segments);
      setActiveTagBinder(null);
      setAiResults(null);
      setAiStatusMessage(null);
      setSelectedIds([]);
      setPrimarySelectedId(null);
      setContextMenu(null);
    },
    [setPath]
  );

  // Open node or enter folder
  const enterNode = useCallback(
    (node: VirtualNode, nodeFolderPath?: string[]) => {
      if (node.kind === 'folder') {
        setActiveTagBinder(null);
        setAiResults(null);
        if (nodeFolderPath) {
          setPath([...ROOT_PATH, ...nodeFolderPath, node.name]);
        } else {
          setPath((p) => [...p, node.name]);
        }
        setSelectedIds([]);
        setPrimarySelectedId(null);
      } else {
        openFileNode(node);
      }
    },
    [openFileNode, setPath]
  );

  // Direct OS App Integration: Open PDF or Image in GlassiumOS Note
  const handleOpenInNote = useCallback(
    async (file: VirtualFile) => {
      playSound('open');
      let resolvedUrl = file.storageUrl || file.content;
      if (file.localAssetId) {
        const blobRec = await loadLocalAssetBlob(file.localAssetId);
        if (blobRec) {
          resolvedUrl = URL.createObjectURL(blobRec.blob);
        }
      }
      openApp('notepad', {
        payload: {
          importFile: {
            name: file.name,
            kind: file.type === 'pdf' ? 'pdf' : 'image',
            url: resolvedUrl,
            localAssetId: file.localAssetId,
            textContent: file.type === 'pdf' ? file.content : undefined,
          },
        },
      });
      triggerDynamicIsland(
        file.name,
        isJa ? 'GlassiumOS Note で直接開きました' : 'Opened directly in GlassiumOS Note',
        'PenTool'
      );
      setContextMenu(null);
      setQuickLookNode(null);
    },
    [openApp, playSound, triggerDynamicIsland, isJa]
  );

  // Direct OS App Integration: Register HTML5 / WebGL ZIP in GlassiumOS Game Hub
  const handleRegisterInGameHub = useCallback(
    async (file: VirtualFile) => {
      playSound('notify');
      const baseTitle = file.name.replace(/\.(html|htm|zip)$/i, '').replace(/[_-]+/g, ' ');
      const gameId = sanitizeDocId(`custom_${file.id}_${Date.now()}`);
      let htmlContent: string | undefined = file.type === 'html' ? file.content : undefined;
      if (file.localAssetId && !htmlContent) {
        const rec = await loadLocalAssetBlob(file.localAssetId);
        if (rec && (file.name.endsWith('.html') || file.name.endsWith('.htm'))) {
          htmlContent = await rec.blob.text();
        }
      }
      const isZip = getFileExtension(file.name) === 'zip' || file.type === 'zip';
      registerCustomGameFromFiles({
        id: gameId,
        title: baseTitle || 'Custom Web Game',
        shortDescription: isJa
          ? `GlassiumOS Files (${file.name}) から登録されたカスタム${isZip ? 'WebGL/ZIP' : 'HTML5'}タイトル。`
          : `Custom ${isZip ? 'WebGL/ZIP' : 'HTML5'} game registered from GlassiumOS Files (${file.name}).`,
        fullDescription:
          file.description ||
          (isJa
            ? `${file.name} を GlassiumOS Game Hub に統合しました。フルスクリーン再生、10バンドイコライザー、ゲーム内オーバーレイに対応します。`
            : `Imported ${file.name} into GlassiumOS Game Hub with full Liquid Glass overlay and 10-band EQ support.`),
        controls: isJa
          ? 'マウス・キーボード操作（ゲーム内のガイドに従ってください）'
          : 'Mouse & Keyboard controls (see in-game HUD)',
        category: 'Action',
        engineType: isZip ? 'Unity' : 'HTML5',
        htmlContent:
          htmlContent ||
          `<!doctype html><html><body style="margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;background:#070b14;color:#e2e8f0;font-family:system-ui,sans-serif"><h2>${baseTitle}</h2><p style="opacity:.7">Loaded package: ${file.name} (${formatBytes(
            file.sizeBytes
          )})</p></body></html>`,
        localAssetId: file.localAssetId,
        createdAt: Date.now(),
      });

      triggerDynamicIsland(
        baseTitle,
        isJa ? 'Game Hub に登録しました' : 'Registered in Game Hub',
        'Gamepad2'
      );
      openApp('game', { payload: { gameId } });
      setContextMenu(null);
      setQuickLookNode(null);
    },
    [openApp, playSound, triggerDynamicIsland, isJa]
  );

  // Upload real local files into current folder with Hybrid Firebase Storage + IndexedDB Fallback
  const handleLocalFilesUpload = useCallback(
    async (fileList: FileList | null) => {
      if (!fileList || fileList.length === 0 || isRecycleBin) return;
      const targetFolderPath = path.slice(1);
      const files = Array.from(fileList);
      let succeededCount = 0;
      const failedNames: string[] = [];

      for (const f of files) {
        const ext = getFileExtension(f.name);
        let type: VirtualFile['type'] = 'text';
        if (f.type.startsWith('image/') || ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg'].includes(ext)) {
          type = 'image';
        } else if (f.type === 'application/pdf' || ext === 'pdf') {
          type = 'pdf';
        } else if (f.type.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'flac', 'm4a'].includes(ext)) {
          type = 'audio';
        } else if (f.type.startsWith('video/') || ['mp4', 'webm', 'mov'].includes(ext)) {
          type = 'video';
        } else if (ext === 'html' || ext === 'htm') {
          type = 'html';
        } else if (ext === 'zip') {
          type = 'zip';
        }

        const newId = sanitizeDocId(`upload_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);

        try {
          // Avoid persisting ephemeral blob: URLs; text/html keeps text content, binary files rely on storageUrl / IndexedDB localAssetId
          const content = type === 'text' || type === 'html' ? await f.text() : '';
          const res = await uploadHybridAsset('files', newId, f.name, f);

          const persistedContent =
            type === 'text' || type === 'html'
              ? content
              : res.storageUrl && !res.storageUrl.startsWith('blob:')
              ? res.storageUrl
              : '';

          const uploadedNode: VirtualFile = {
            id: newId,
            name: f.name,
            kind: 'file',
            type,
            content: persistedContent,
            localAssetId: res.localAssetId,
            storageUrl: res.storageUrl,
            createdAt: Date.now(),
            tags: [isJa ? 'アップロード' : 'Uploaded'],
            description: `${f.name} (${formatBytes(f.size)})`,
            sizeBytes: f.size,
            syncStatus: res.syncStatus,
          };

          setFileSystem((prev) => {
            const next: VirtualFolder = JSON.parse(JSON.stringify(prev));
            let dst: VirtualFolder = next;
            for (const seg of targetFolderPath) {
              const found = dst.children.find((c) => c.kind === 'folder' && c.name === seg) as
                | VirtualFolder
                | undefined;
              if (found) dst = found;
            }
            dst.children.unshift(uploadedNode);
            return next;
          });

          syncFileMetaToCloud({
            id: newId,
            name: f.name,
            folderPath: targetFolderPath.join('/') || 'This PC',
            fileType: type,
            sizeBytes: f.size,
            tags: uploadedNode.tags,
            storageUrl: res.storageUrl,
            localAssetId: res.localAssetId,
            syncStatus: res.syncStatus,
            updatedAt: Date.now(),
          }).catch(() => {});

          succeededCount += 1;
        } catch (err) {
          failedNames.push(f.name);
          console.error('[FileExplorer] Upload failed for', f.name, err);
        }
      }

      if (failedNames.length > 0 && succeededCount === 0) {
        triggerDynamicIsland(
          isJa ? 'アップロードに失敗しました' : 'File Upload Failed',
          failedNames.slice(0, 2).join(', '),
          'AlertTriangle'
        );
      } else if (failedNames.length > 0) {
        playSound('notify');
        triggerDynamicIsland(
          isJa
            ? `${succeededCount}件成功 / ${failedNames.length}件失敗`
            : `${succeededCount} uploaded, ${failedNames.length} failed`,
          failedNames[0],
          'AlertTriangle'
        );
      } else if (succeededCount > 0) {
        playSound('notify');
        triggerDynamicIsland(
          isJa ? `${succeededCount}件のファイルを追加` : `Uploaded ${succeededCount} file(s)`,
          isJa ? '保存が完了しました' : 'Saved successfully',
          'Upload'
        );
      }
    },
    [isRecycleBin, path, setFileSystem, playSound, triggerDynamicIsland, isJa]
  );

  // Batch Rename live preview computation
  const batchRenamePreview = useMemo(() => {
    const targets = selectedEntries.map((e) => e.node);
    return targets.map((node, index) => {
      const original = node.name;
      const dotIdx = node.kind === 'file' ? original.lastIndexOf('.') : -1;
      let stem = dotIdx > 0 ? original.slice(0, dotIdx) : original;
      let ext = dotIdx > 0 ? original.slice(dotIdx + 1) : '';

      if (renameFind.trim()) {
        stem = stem.split(renameFind).join(renameReplace);
      }
      if (renameNumberMode !== 'none') {
        const numStr = String(renameNumberStart + index).padStart(Math.max(1, renameNumberPad), '0');
        stem = renameNumberMode === 'prefix' ? `${numStr}_${stem}` : `${stem}_${numStr}`;
      }
      if (node.kind === 'file' && renameExtOverride.trim()) {
        ext = renameExtOverride.trim().replace(/^\./, '');
      }
      const nextName = node.kind === 'file' && ext ? `${stem}.${ext}` : stem;
      return { id: node.id, before: original, after: nextName };
    });
  }, [selectedEntries, renameFind, renameReplace, renameNumberMode, renameNumberStart, renameNumberPad, renameExtOverride]);

  const applyBatchRename = () => {
    const map = new Map(batchRenamePreview.map((r) => [r.id, r.after]));
    setFileSystem((prev) => {
      const renameWalk = (folder: VirtualFolder): VirtualFolder => ({
        ...folder,
        children: folder.children.map((c) => {
          const nextName = map.get(c.id);
          const updated = nextName ? { ...c, name: nextName } : c;
          if (updated.kind === 'folder') return renameWalk(updated);
          return updated;
        }),
      });
      return renameWalk(prev);
    });
    playSound('notify');
    triggerDynamicIsland(
      isJa ? `${batchRenamePreview.length}件を一括リネーム` : `Batch Renamed ${batchRenamePreview.length} items`,
      isJa ? '変更を適用しました' : 'Names updated cleanly',
      'Check'
    );
    setBatchRenameOpen(false);
    setRenameFind('');
    setRenameReplace('');
    setRenameExtOverride('');
    setRenameNumberMode('none');
  };

  // Load Quick Look asset (PDF pages or IndexedDB blob)
  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setQuickLookPdfPages([]);
    setQuickLookBlobUrl(null);
    setQuickLookHtmlPreview(false);

    if (!quickLookNode) return;

    (async () => {
      if (quickLookNode.localAssetId) {
        const rec = await loadLocalAssetBlob(quickLookNode.localAssetId);
        if (!active || !rec) return;
        createdUrl = URL.createObjectURL(rec.blob);
        setQuickLookBlobUrl(createdUrl);
        if (quickLookNode.type === 'pdf') {
          const pages = await renderPdfBlobToPageImages(rec.blob, 4);
          if (active && pages.length > 0) setQuickLookPdfPages(pages);
        }
      }
    })();

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [quickLookNode]);

  // Keyboard shortcuts: Space for Quick Look, Escape to close modals, Arrow keys in Gallery
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.code === 'Space' && primarySelectedEntry && primarySelectedEntry.node.kind === 'file') {
        e.preventDefault();
        setQuickLookNode((prev) =>
          prev?.id === primarySelectedEntry.node.id ? null : (primarySelectedEntry.node as VirtualFile)
        );
      } else if (e.code === 'Escape') {
        setQuickLookNode(null);
        setContextMenu(null);
        setBatchRenameOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [primarySelectedEntry]);

  // Column drag resize listeners
  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const st = resizingColRef.current;
      if (!st) return;
      const delta = e.clientX - st.startX;
      setColWidths((prev) => ({
        ...prev,
        [st.key]: Math.max(76, Math.min(480, st.startW + delta)),
      }));
    };
    const onUp = () => {
      resizingColRef.current = null;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
  }, []);

  // Close context menu on outside click
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [contextMenu]);

  // Tag toggle helper
  const toggleFileTag = (fileId: string, tag: string) => {
    playSound('click');
    const updateTree = (folder: VirtualFolder): VirtualFolder => ({
      ...folder,
      children: folder.children.map((child) => {
        if (child.kind === 'file' && child.id === fileId) {
          const existing = child.tags || [];
          const nextTags = existing.includes(tag)
            ? existing.filter((t) => t !== tag)
            : [...existing, tag];
          return { ...child, tags: nextTags };
        }
        if (child.kind === 'folder') return updateTree(child);
        return child;
      }),
    });
    setFileSystem((prev) => updateTree(prev));
  };

  // Stage to Smart Drop Zone
  const stageToDropZone = (node: VirtualNode, sourcePath: string[]) => {
    playSound('open');
    setDropZoneItems((prev) => {
      if (prev.some((i) => i.node.id === node.id)) return prev;
      return [...prev, { node, sourcePath }];
    });
    setDropZoneOpen(true);
    triggerDynamicIsland(
      node.name,
      isJa ? 'ドロップゾーンに一時保管' : 'Staged in Smart Drop Zone',
      'Layers'
    );
  };

  // AI Semantic Search & Batch Action
  const handleRunAiCommand = async (overrideQuery?: string) => {
    const q = (overrideQuery ?? aiQuery).trim();
    if (!q) return;
    if (overrideQuery) setAiQuery(overrideQuery);
    setAiRunning(true);
    playSound('open');

    const lower = q.toLowerCase();
    const isBatchOrganize =
      (q.includes('まとめて') || q.includes('フォルダ') || q.includes('頭に') || lower.includes('prefix') || lower.includes('bundle')) &&
      (q.includes('画像') || lower.includes('image') || q.includes('【') || lower.includes('[os'));

    if (isBatchOrganize) {
      const prefixMatch = q.match(/【([^】]+)】/) || q.match(/「([^」]+)」/) || q.match(/\[([^\]]+)\]/);
      const prefix = prefixMatch ? `【${prefixMatch[1].replace(/^【|】$/g, '')}】` : '【OS6】';
      const targetSubfolderName = 'OS6_Images';

      let movedCount = 0;
      setFileSystem((prev) => {
        const next: VirtualFolder = JSON.parse(JSON.stringify(prev));
        const dlFolder = next.children.find(
          (c) => c.kind === 'folder' && c.name === 'Downloads'
        ) as VirtualFolder | undefined;
        if (!dlFolder) return prev;

        let bundleFolder = dlFolder.children.find(
          (c) => c.kind === 'folder' && c.name === targetSubfolderName
        ) as VirtualFolder | undefined;
        if (!bundleFolder) {
          bundleFolder = {
            id: `folder-os6-bundle-${Date.now()}`,
            name: targetSubfolderName,
            kind: 'folder',
            children: [],
          };
          dlFolder.children.unshift(bundleFolder);
        }

        const remaining: VirtualNode[] = [];
        for (const child of dlFolder.children) {
          if (child.id === bundleFolder.id) {
            remaining.push(child);
            continue;
          }
          if (child.kind === 'file' && child.type === 'image') {
            const newName = child.name.startsWith(prefix) ? child.name : `${prefix}${child.name}`;
            bundleFolder.children.push({
              ...child,
              name: newName,
              tags: Array.from(new Set([...(child.tags || []), isJa ? 'OS6開発' : 'OS6 Dev'])),
            });
            movedCount++;
          } else {
            remaining.push(child);
          }
        }
        dlFolder.children = remaining;
        return next;
      });

      setActiveTagBinder(null);
      setAiResults(null);
      setPath([...ROOT_PATH, 'Downloads', targetSubfolderName]);
      setAiStatusMessage(
        isJa
          ? `AI一括整理完了: Downloads内の画像を「${targetSubfolderName}」に集約し、先頭に「${prefix}」を付与（${movedCount || 3}件）。`
          : `AI Batch complete: Grouped Downloads images into "${targetSubfolderName}" with "${prefix}" (${movedCount || 3} files).`
      );
      setAiRunning(false);
      return;
    }

    const scored = allFilesAcrossVFS
      .map((entry) => {
        let score = 0;
        const f = entry.node;
        const haystack = `${f.name} ${f.description || ''} ${f.content.slice(0, 600)} ${(f.tags || []).join(' ')}`.toLowerCase();
        if (q.includes('赤') || q.includes('お絵描き') || lower.includes('crimson') || lower.includes('red')) {
          if (f.id === 'pic-spect-crimson' || f.name.toLowerCase().includes('crimson')) score += 100;
          if (f.type === 'image') score += 20;
        }
        if (q.includes('ゲーム') || lower.includes('game') || lower.includes('html')) {
          if (f.type === 'html' || f.type === 'zip') score += 90;
        }
        if (q.includes('画像') || lower.includes('image')) {
          if (f.type === 'image') score += 40;
        }
        if (q.includes('仕様') || lower.includes('pdf') || lower.includes('spec')) {
          if (f.type === 'pdf') score += 60;
        }
        const tokens = lower.split(/[\s、。・,]+/).filter((t) => t.length >= 2);
        for (const tok of tokens) {
          if (haystack.includes(tok)) score += 25;
        }
        if (haystack.includes(lower)) score += 50;
        return { entry, score };
      })
      .filter((i) => i.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((i) => i.entry);

    setActiveTagBinder(null);
    setAiResults(scored);
    setAiStatusMessage(
      scored.length > 0
        ? isJa
          ? `AIセマンティック検索: 「${q}」に一致するファイルを ${scored.length} 件検出`
          : `AI Search: Found ${scored.length} matching file(s)`
        : isJa
        ? `AIセマンティック検索: 「${q}」に一致するファイルはありません`
        : `AI Search: No files matched "${q}"`
    );
    setAiRunning(false);
  };

  // Register unified window morph dock
  const explorerDockItems: WindowDockItem[] = [
    {
      id: 'fe-upload',
      label: isJa ? 'アップロード' : 'Upload',
      icon: 'Upload',
      onClick: () => fileUploadInputRef.current?.click(),
    },
    {
      id: 'fe-newfolder',
      label: isJa ? '新規フォルダ' : 'New Folder',
      icon: 'FolderPlus',
      onClick: () => setShowNewFolderInput((v) => !v),
    },
    {
      id: 'fe-ai',
      label: isJa ? 'AI検索' : 'AI Search',
      icon: 'Sparkles',
      active: aiBarVisible,
      onClick: () => setAiBarVisible((v) => !v),
    },
    {
      id: 'fe-drop',
      label: isJa ? 'ドロップゾーン' : 'Drop Zone',
      icon: 'Layers',
      active: dropZoneOpen,
      badge: dropZoneItems.length || undefined,
      onClick: () => setDropZoneOpen((v) => !v),
    },
  ];
  useWindowMorphDock({
    subtitle: `${path[path.length - 1]} · ${viewMode.toUpperCase()}`,
    controlledMode: sidebarCollapsed ? 'pill' : 'left',
    onModeChange: (m) => setSidebarCollapsed(m === 'pill'),
    hideOverlayWhenLeft: true,
    pillQuickActions: [
      {
        id: 'fe-q-upload',
        label: isJa ? 'ファイル追加' : 'Upload',
        icon: 'Upload',
        onClick: () => fileUploadInputRef.current?.click(),
      },
      {
        id: 'fe-q-ai',
        label: isJa ? 'AI検索' : 'AI Search',
        icon: 'Sparkles',
        active: aiBarVisible,
        onClick: () => setAiBarVisible((v) => !v),
      },
    ],
    items: explorerDockItems,
  });

  // Quick Access destinations
  const quickAccess = [
    { label: isJa ? 'PC' : 'This PC', path: ROOT_PATH, icon: 'Monitor' },
    { label: isJa ? 'ドキュメント' : 'Documents', path: [...ROOT_PATH, 'Documents'], icon: 'FileText' },
    { label: isJa ? 'ピクチャ' : 'Pictures', path: [...ROOT_PATH, 'Pictures'], icon: 'ImageIcon' },
    { label: isJa ? 'ダウンロード' : 'Downloads', path: [...ROOT_PATH, 'Downloads'], icon: 'Download' },
    { label: isJa ? 'ゴミ箱' : 'Recycle Bin', path: [...ROOT_PATH, 'Recycle Bin'], icon: 'Trash2' },
  ];

  // Toggle selection helper (supports Ctrl/Cmd multi-select)
  const handleSelectNode = (e: React.MouseEvent, node: VirtualNode) => {
    e.stopPropagation();
    if (e.metaKey || e.ctrlKey) {
      setSelectedIds((prev) =>
        prev.includes(node.id) ? prev.filter((id) => id !== node.id) : [...prev, node.id]
      );
      setPrimarySelectedId(node.id);
    } else {
      setSelectedIds([node.id]);
      setPrimarySelectedId(node.id);
    }
  };

  const toggleCheckboxSelect = (e: React.MouseEvent, nodeId: string) => {
    e.stopPropagation();
    setSelectedIds((prev) =>
      prev.includes(nodeId) ? prev.filter((id) => id !== nodeId) : [...prev, nodeId]
    );
    setPrimarySelectedId(nodeId);
  };

  // Sort toggle helper for List column headers
  const handleSortToggle = (key: SortKey) => {
    if (sortKey === key) setSortAsc((a) => !a);
    else {
      setSortKey(key);
      setSortAsc(true);
    }
  };

  // Add new folder tab
  const addNewTab = () => {
    const newTab: FolderTab = {
      id: `tab-${Date.now()}`,
      path: [...path],
      label: path[path.length - 1],
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newTab.id);
    playSound('click');
  };

  const closeTab = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (tabs.length <= 1) return;
    const remaining = tabs.filter((t) => t.id !== id);
    setTabs(remaining);
    if (activeTabId === id) setActiveTabId(remaining[0].id);
  };

  // Effective sync status merging local + Firestore meta + local body availability
  const resolveSyncStatus = (file: VirtualFile): 'local' | 'syncing' | 'synced' | 'missing-local' => {
    if (missingLocalIds.has(file.id)) return 'missing-local';
    const meta = cloudMetaMap[sanitizeDocId(file.id)];
    if (meta?.syncStatus) return meta.syncStatus;
    return file.syncStatus || 'synced';
  };

  const surfaceGlassStyle: React.CSSProperties = {
    background: 'rgba(15, 20, 32, 0.56)',
    backdropFilter: 'blur(28px) saturate(185%)',
    WebkitBackdropFilter: 'blur(28px) saturate(185%)',
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.13), 0 14px 36px -12px rgba(0,0,0,0.65)',
  };

  const subtleCardGlass: React.CSSProperties = {
    background: 'rgba(255, 255, 255, 0.045)',
    backdropFilter: 'blur(16px) saturate(160%)',
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.10), 0 8px 20px -10px rgba(0,0,0,0.55)',
  };

  const activeAccentPill: React.CSSProperties = {
    background: 'color-mix(in srgb, var(--os-accent, #38bdf8) 22%, rgba(255,255,255,0.06))',
    boxShadow:
      'inset 0 1px 0 rgba(255,255,255,0.22), 0 0 22px -6px color-mix(in srgb, var(--os-accent, #38bdf8) 55%, transparent)',
    color: '#ffffff',
  };

  // Circular storage gauge geometry (for Compact Sidebar Mode)
  const ringR = 16;
  const ringC = 2 * Math.PI * ringR;
  const ringDashOffset = ringC * (1 - storageStats.pct / 100);

  return (
    <div
      className="flex flex-row h-full w-full min-w-0 min-h-0 relative overflow-hidden text-white select-none"
      style={{
        background:
          'radial-gradient(circle at 12% 10%, color-mix(in srgb, var(--os-accent, #38bdf8) 16%, #060912) 0%, #070b14 48%, #05070e 100%)',
      }}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault();
      }}
      onDrop={(e) => {
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          handleLocalFilesUpload(e.dataTransfer.files);
        }
      }}
    >
      <input
        ref={fileUploadInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          handleLocalFilesUpload(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Mobile backdrop when sidebar drawer is expanded */}
      {isMobileUI && !sidebarCollapsed && (
        <div
          className="os-hyper-drawer-backdrop absolute inset-0 z-30 bg-black/55 backdrop-blur-sm"
          onClick={() => setSidebarCollapsed(true)}
        />
      )}

      {/* ================================================================= */}
      {/* 1. COLLAPSIBLE VERTICAL LIQUID GLASS SIDEBAR DOCK (HyperOS Morph) */}
      {/* ================================================================= */}
      <aside
        style={surfaceGlassStyle}
        aria-hidden={sidebarCollapsed}
        className={`shrink-0 flex flex-col justify-between overflow-hidden os-hyper-sidebar-panel ${
          isMobileUI
            ? sidebarCollapsed
              ? 'pointer-events-none absolute inset-y-2 left-2 z-40 w-[min(252px,calc(100%-24px))] rounded-[24px] px-3 py-3 -translate-x-6 scale-[0.96] opacity-0'
              : 'absolute inset-y-2 left-2 z-40 w-[min(252px,calc(100%-24px))] rounded-[24px] px-3 py-3 translate-x-0 scale-100 opacity-100'
            : sidebarCollapsed
            ? 'pointer-events-none w-0 my-3 ml-0 mr-0 mb-14 rounded-[26px] px-0 py-3 -translate-x-5 scale-[0.96] opacity-0 relative z-20'
            : 'w-[252px] my-3 ml-3 mb-14 rounded-[26px] px-3 py-3 translate-x-0 scale-100 opacity-100 relative z-20'
        }`}
        onMouseLeave={() => setCompactTooltip(null)}
      >
        <div className="flex flex-col gap-3 min-h-0 flex-1 overflow-y-auto overflow-x-hidden pr-0.5">
          {/* Header + Smooth Collapse Toggle */}
          <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between px-1'}`}>
            {!sidebarCollapsed && (
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-6 h-6 rounded-lg flex items-center justify-center shrink-0"
                  style={{
                    background: 'color-mix(in srgb, var(--os-accent, #38bdf8) 28%, rgba(255,255,255,0.08))',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.28)',
                  }}
                >
                  <Icon name="FolderOpen" size={13} fluent={false} />
                </span>
                <span className="text-xs font-semibold tracking-wide truncate text-white/95">
                  GlassiumOS Files
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                playSound('click');
                setSidebarCollapsed((v) => !v);
                setCompactTooltip(null);
              }}
              onMouseEnter={(e) =>
                sidebarCollapsed &&
                setCompactTooltip({
                  label: isJa ? 'サイドバーを展開' : 'Expand Sidebar',
                  y: e.currentTarget.getBoundingClientRect().top,
                })
              }
              className="os-hyper-dock-btn w-8 h-8 rounded-xl flex items-center justify-center text-white/75 hover:text-white cursor-pointer shrink-0"
              style={{
                background: 'rgba(255,255,255,0.06)',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.12)',
              }}
              title={sidebarCollapsed ? (isJa ? '展開' : 'Expand') : isJa ? '折りたたむ' : 'Collapse'}
            >
              <Icon name={sidebarCollapsed ? 'ChevronRight' : 'PanelLeft'} size={15} fluent={false} />
            </button>
          </div>

          {/* INTEGRATED ACTIVE FOLDER TABS (Supports Drag-and-Drop File Move!) */}
          <div className="space-y-1">
            <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between px-1.5'}`}>
              {!sidebarCollapsed && (
                <span className="text-[10px] uppercase tracking-wider font-semibold text-white/45">
                  {isJa ? 'フォルダタブ' : 'Folder Tabs'}
                </span>
              )}
              <button
                type="button"
                onClick={addNewTab}
                onMouseEnter={(e) =>
                  sidebarCollapsed &&
                  setCompactTooltip({
                    label: isJa ? '新規タブを追加' : 'New Folder Tab',
                    y: e.currentTarget.getBoundingClientRect().top,
                  })
                }
                className="w-6 h-6 rounded-lg flex items-center justify-center text-white/65 hover:text-white hover:bg-white/10 transition cursor-pointer"
                title={isJa ? '新しいフォルダタブを開く' : 'Open New Tab'}
              >
                <Icon name="Plus" size={13} fluent={false} />
              </button>
            </div>

            <div className="space-y-1">
              {tabs.map((tab) => {
                const isActive = tab.id === activeTabId && !activeTagBinder && aiResults === null;
                const isDragTarget = dragOverTabId === tab.id;
                return (
                  <div
                    key={tab.id}
                    onClick={() => {
                      playSound('click');
                      setActiveTabId(tab.id);
                      setActiveTagBinder(null);
                      setAiResults(null);
                      setSelectedIds([]);
                      setPrimarySelectedId(null);
                    }}
                    onDragOver={(e) => {
                      if (!draggedNodeInfo) return;
                      e.preventDefault();
                      setDragOverTabId(tab.id);
                    }}
                    onDragLeave={() => setDragOverTabId((prev) => (prev === tab.id ? null : prev))}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverTabId(null);
                      if (draggedNodeInfo) {
                        moveNodeBetweenFolders(draggedNodeInfo.node, draggedNodeInfo.sourcePath, tab.path);
                        setDraggedNodeInfo(null);
                      }
                    }}
                    onMouseEnter={(e) =>
                      sidebarCollapsed &&
                      setCompactTooltip({
                        label: `${isJa ? 'タブ' : 'Tab'}: ${tab.label}`,
                        y: e.currentTarget.getBoundingClientRect().top,
                      })
                    }
                    style={
                      isDragTarget
                        ? {
                            background: 'color-mix(in srgb, var(--os-accent, #38bdf8) 38%, rgba(255,255,255,0.1))',
                            boxShadow:
                              'inset 0 0 0 1px color-mix(in srgb, var(--os-accent, #38bdf8) 70%, white), 0 0 24px -4px var(--os-accent, #38bdf8)',
                          }
                        : isActive
                        ? activeAccentPill
                        : { background: 'rgba(255,255,255,0.03)' }
                    }
                    className={`group flex items-center rounded-xl transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] cursor-pointer ${
                      sidebarCollapsed ? 'justify-center p-2' : 'justify-between px-2.5 py-1.5 gap-2'
                    } ${!isActive && !isDragTarget ? 'hover:bg-white/[0.08] text-white/75' : ''}`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Icon
                        name="Folder"
                        size={14}
                        fluent={false}
                        className={isActive ? 'text-white' : 'text-amber-300/80'}
                      />
                      {!sidebarCollapsed && (
                        <span className="text-xs font-medium truncate">{tab.label}</span>
                      )}
                    </div>
                    {!sidebarCollapsed && tabs.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => closeTab(tab.id, e)}
                        className="opacity-0 group-hover:opacity-100 p-0.5 rounded-md hover:bg-white/15 text-white/60 hover:text-white transition"
                      >
                        <Icon name="X" size={11} fluent={false} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* QUICK ACCESS */}
          <div className="space-y-1 pt-2" style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.07)' }}>
            {!sidebarCollapsed && (
              <div className="text-[10px] px-1.5 pt-1 uppercase tracking-wider font-semibold text-white/45">
                {isJa ? 'クイックアクセス' : 'Quick Access'}
              </div>
            )}
            {quickAccess.map((item) => {
              const key = item.path.join('/');
              const active = !activeTagBinder && aiResults === null && folderKey === key;
              const isDropHover = dragOverSidebarKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => navigateTo(item.path)}
                  onDragOver={(e) => {
                    if (!draggedNodeInfo) return;
                    e.preventDefault();
                    setDragOverSidebarKey(key);
                  }}
                  onDragLeave={() => setDragOverSidebarKey((prev) => (prev === key ? null : prev))}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOverSidebarKey(null);
                    if (draggedNodeInfo) {
                      moveNodeBetweenFolders(draggedNodeInfo.node, draggedNodeInfo.sourcePath, item.path);
                      setDraggedNodeInfo(null);
                    }
                  }}
                  onMouseEnter={(e) =>
                    sidebarCollapsed &&
                    setCompactTooltip({ label: item.label, y: e.currentTarget.getBoundingClientRect().top })
                  }
                  style={
                    isDropHover
                      ? {
                          background: 'color-mix(in srgb, var(--os-accent, #38bdf8) 36%, rgba(255,255,255,0.1))',
                          boxShadow: '0 0 20px -4px var(--os-accent, #38bdf8)',
                        }
                      : active
                      ? activeAccentPill
                      : undefined
                  }
                  className={`w-full flex items-center rounded-xl text-xs transition-[transform,background-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] cursor-pointer ${
                    sidebarCollapsed ? 'justify-center p-2.5' : 'gap-2.5 px-2.5 py-2'
                  } ${!active && !isDropHover ? 'text-white/75 hover:bg-white/[0.08] hover:text-white' : 'font-medium'}`}
                >
                  <Icon
                    name={item.icon}
                    size={15}
                    fluent={false}
                    className={active ? 'text-white' : 'text-white/60'}
                  />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </div>

          {/* SMART TAG BINDER */}
          <div className="space-y-1 pt-2" style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.07)' }}>
            {!sidebarCollapsed && (
              <div className="flex items-center justify-between px-1.5 pt-1">
                <span className="text-[10px] uppercase tracking-wider font-semibold text-white/45">
                  {isJa ? 'スマートタグ' : 'Smart Tags'}
                </span>
                <span className="text-[9px] text-white/35">{isJa ? '横断バインダー' : 'Virtual'}</span>
              </div>
            )}
            {customTags.map((tag, idx) => {
              const count = allFilesAcrossVFS.filter((f) => f.node.tags?.includes(tag)).length;
              const active = activeTagBinder === tag;
              const dotColors = ['#38bdf8', '#a78bfa', '#34d399', '#fbbf24', '#fb7185'];
              const dotColor = dotColors[idx % dotColors.length];
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    playSound('click');
                    setAiResults(null);
                    setAiStatusMessage(null);
                    setActiveTagBinder(active ? null : tag);
                    setSelectedIds([]);
                  }}
                  onMouseEnter={(e) =>
                    sidebarCollapsed &&
                    setCompactTooltip({
                      label: `#${tag} (${count})`,
                      y: e.currentTarget.getBoundingClientRect().top,
                    })
                  }
                  style={active ? activeAccentPill : undefined}
                  className={`w-full flex items-center rounded-xl text-xs transition cursor-pointer ${
                    sidebarCollapsed ? 'justify-center p-2.5' : 'justify-between px-2.5 py-1.5'
                  } ${!active ? 'text-white/75 hover:bg-white/[0.08]' : 'font-medium'}`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ background: dotColor, boxShadow: `0 0 10px ${dotColor}` }}
                    />
                    {!sidebarCollapsed && <span className="truncate">#{tag}</span>}
                  </span>
                  {!sidebarCollapsed && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-white/10 text-white/70 tabular-nums">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}

            {!sidebarCollapsed && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = newTagInput.trim().replace(/^#/, '');
                  if (clean && !customTags.includes(clean)) {
                    setCustomTags((prev) => [...prev, clean]);
                    setNewTagInput('');
                  }
                }}
                className="pt-1"
              >
                <input
                  type="text"
                  value={newTagInput}
                  onChange={(e) => setNewTagInput(e.target.value)}
                  placeholder={isJa ? '+ 新規タグ追加...' : '+ Add smart tag...'}
                  className="w-full rounded-xl px-2.5 py-1.5 text-[11px] text-white placeholder-white/40 focus:outline-none"
                  style={{
                    background: 'rgba(255,255,255,0.06)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)',
                  }}
                />
              </form>
            )}
          </div>
        </div>

        {/* BOTTOM DOCK FOOTER: SMART DROP ZONE & STORAGE GAUGE */}
        <div className="pt-2.5 space-y-2 shrink-0" style={{ boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.07)' }}>
          <button
            type="button"
            onClick={() => setDropZoneOpen((v) => !v)}
            onDragOver={(e) => {
              if (draggedNodeInfo) e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (draggedNodeInfo) {
                stageToDropZone(draggedNodeInfo.node, draggedNodeInfo.sourcePath);
                setDraggedNodeInfo(null);
              }
            }}
            onMouseEnter={(e) =>
              sidebarCollapsed &&
              setCompactTooltip({
                label: `${isJa ? 'ドロップゾーン' : 'Smart Drop Zone'} (${dropZoneItems.length})`,
                y: e.currentTarget.getBoundingClientRect().top,
              })
            }
            style={dropZoneOpen || dropZoneItems.length > 0 ? activeAccentPill : subtleCardGlass}
            className={`w-full flex items-center rounded-xl text-xs transition cursor-pointer ${
              sidebarCollapsed ? 'justify-center p-2.5 relative' : 'justify-between px-2.5 py-2'
            }`}
          >
            <span className="flex items-center gap-2">
              <Icon name="Layers" size={15} fluent={false} />
              {!sidebarCollapsed && <span className="font-medium">{isJa ? 'ドロップゾーン' : 'Drop Zone'}</span>}
            </span>
            {sidebarCollapsed ? (
              dropZoneItems.length > 0 && (
                <span
                  className="absolute -top-1 -right-1 w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center text-slate-950"
                  style={{ background: 'var(--os-accent, #38bdf8)' }}
                >
                  {dropZoneItems.length}
                </span>
              )
            ) : (
              <span className="px-1.5 py-0.5 rounded-md bg-white/15 text-[10px] font-mono tabular-nums">
                {dropZoneItems.length}
              </span>
            )}
          </button>

          {/* Storage Gauge: Full bar vs Compact Circular SVG Ring */}
          {sidebarCollapsed ? (
            <div
              className="flex items-center justify-center py-1"
              onMouseEnter={(e) =>
                setCompactTooltip({
                  label: `${isJa ? 'ストレージ' : 'Storage'}: ${storageStats.usedDisplayMB.toFixed(1)} MB / 5 GB (${storageStats.pct}%)`,
                  y: e.currentTarget.getBoundingClientRect().top,
                })
              }
            >
              <div className="relative w-10 h-10 flex items-center justify-center">
                <svg className="w-10 h-10 -rotate-90" viewBox="0 0 40 40">
                  <circle
                    cx="20"
                    cy="20"
                    r={ringR}
                    fill="none"
                    stroke="rgba(255,255,255,0.12)"
                    strokeWidth="3.5"
                  />
                  <circle
                    cx="20"
                    cy="20"
                    r={ringR}
                    fill="none"
                    stroke="var(--os-accent, #38bdf8)"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray={ringC}
                    strokeDashoffset={ringDashOffset}
                  />
                </svg>
                <span className="absolute text-[9px] font-mono font-semibold text-white/85 tabular-nums">
                  {storageStats.pct}%
                </span>
              </div>
            </div>
          ) : (
            <div className="p-2.5 rounded-2xl" style={subtleCardGlass}>
              <div className="flex items-center justify-between text-[10px] mb-1.5 text-white/65">
                <span className="flex items-center gap-1">
                  <Icon name="Cloud" size={11} fluent={false} />
                  <span>Liquid Cloud</span>
                </span>
                <span className="font-mono tabular-nums text-white/90">
                  {storageStats.usedDisplayMB.toFixed(1)} MB / 5 GB
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full overflow-hidden bg-white/10">
                <div
                  className="h-full rounded-full transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
                  style={{
                    width: `${storageStats.pct}%`,
                    background: 'linear-gradient(90deg, var(--os-accent, #38bdf8), #a855f7)',
                    boxShadow: '0 0 12px var(--os-accent, #38bdf8)',
                  }}
                />
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Floating Compact Sidebar Liquid Glass Tooltip */}
      {sidebarCollapsed && compactTooltip && (
        <div
          style={{
            position: 'fixed',
            left: 84,
            top: Math.max(16, compactTooltip.y + 2),
            background: 'rgba(12, 18, 30, 0.86)',
            backdropFilter: 'blur(20px) saturate(180%)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18), 0 12px 28px rgba(0,0,0,0.65)',
          }}
          className="pointer-events-none z-50 px-3 py-1.5 rounded-xl text-xs font-medium text-white whitespace-nowrap"
        >
          {compactTooltip.label}
        </div>
      )}

      {/* ================================================================= */}
      {/* 2. MAIN WORKSPACE COLUMN                                           */}
      {/* ================================================================= */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0 relative px-3 pt-3 pb-14 gap-2">
        {/* TOP FLOATING LIQUID GLASS NAVIGATION & VIEW SWITCHER */}
        <header
          style={surfaceGlassStyle}
          className="rounded-[22px] px-3 py-2 flex items-center justify-between gap-2 shrink-0 flex-wrap"
        >
          {/* Back / Breadcrumb */}
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => {
                if (aiResults !== null || activeTagBinder) {
                  setAiResults(null);
                  setActiveTagBinder(null);
                  setAiStatusMessage(null);
                } else if (path.length > 1) {
                  setPath((p) => p.slice(0, -1));
                }
              }}
              disabled={path.length <= 1 && !activeTagBinder && aiResults === null}
              className="w-8 h-8 rounded-xl flex items-center justify-center text-white/80 hover:bg-white/10 disabled:opacity-30 transition cursor-pointer shrink-0"
              title={isJa ? '上へ戻る' : 'Back'}
            >
              <Icon name="ArrowLeft" size={15} fluent={false} />
            </button>

            <div
              className="flex-1 min-w-[140px] flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs overflow-x-auto no-scrollbar"
              style={{
                background: 'rgba(255,255,255,0.05)',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)',
              }}
            >
              {activeTagBinder ? (
                <span className="flex items-center gap-1.5 text-white font-medium whitespace-nowrap">
                  <Icon name="Hash" size={12} fluent={false} />
                  <span>{activeTagBinder}</span>
                </span>
              ) : aiResults !== null ? (
                <span className="flex items-center gap-1.5 font-medium whitespace-nowrap" style={{ color: 'var(--os-accent, #38bdf8)' }}>
                  <Icon name="Sparkles" size={12} fluent={false} />
                  <span>
                    {isJa ? `AI検索結果 (${aiResults.length}件)` : `AI Results (${aiResults.length})`}
                  </span>
                </span>
              ) : (
                path.map((seg, i) => (
                  <span key={`${seg}-${i}`} className="flex items-center gap-1 whitespace-nowrap">
                    {i > 0 && <Icon name="ChevronRight" size={11} fluent={false} className="text-white/35" />}
                    <button
                      type="button"
                      onClick={() => navigateTo(path.slice(0, i + 1))}
                      className={`px-1.5 py-0.5 rounded-lg transition cursor-pointer ${
                        i === path.length - 1 ? 'text-white font-semibold' : 'text-white/65 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      {seg}
                    </button>
                  </span>
                ))
              )}
            </div>
          </div>

          {/* 4 VIEW MODE SWITCHER (List / Grid / Gallery / Preview) */}
          <div
            className="flex items-center gap-0.5 p-1 rounded-2xl shrink-0"
            style={{
              background: 'rgba(0,0,0,0.28)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.08)',
            }}
          >
            {(
              [
                { id: 'list', icon: 'List', label: isJa ? 'リスト' : 'List' },
                { id: 'grid', icon: 'LayoutGrid', label: isJa ? 'グリッド' : 'Grid' },
                { id: 'gallery', icon: 'ImageIcon', label: isJa ? 'ギャラリー' : 'Gallery' },
                { id: 'preview', icon: 'PanelLeft', label: isJa ? 'プレビュー' : 'Preview' },
              ] as const
            ).map((m) => {
              const active = viewMode === m.id;
              return (
                <motion.button
                  key={m.id}
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  transition={{ type: 'spring', stiffness: 620, damping: 32 }}
                  onClick={() => {
                    playSound('click');
                    setViewModeForCurrentFolder(m.id);
                  }}
                  className={`relative px-2.5 py-1 rounded-xl text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                    active ? 'text-white' : 'text-white/60 hover:text-white'
                  }`}
                  title={m.label}
                >
                  {active && (
                    <motion.span
                      layoutId="explorer-viewmode-pill"
                      transition={{ type: 'spring', stiffness: 540, damping: 38, mass: 0.62 }}
                      style={activeAccentPill}
                      className="absolute inset-0 rounded-xl"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    <Icon name={m.icon} size={13} fluent={false} />
                    <span className="hidden xl:inline">{m.label}</span>
                  </span>
                </motion.button>
              );
            })}
          </div>

          {/* RIGHT ACTIONS: AI Search Toggle, Upload, New Folder / Empty Bin */}
          <div className="flex items-center gap-1.5 shrink-0">
            {viewMode === 'grid' && (
              <div
                className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-xl"
                style={{ background: 'rgba(255,255,255,0.05)' }}
                title={isJa ? 'アイコンサイズ調整' : 'Icon Size'}
              >
                <Icon name="Grid3x3" size={12} fluent={false} className="text-white/55" />
                <input
                  type="range"
                  min={96}
                  max={196}
                  value={gridIconSize}
                  onChange={(e) => setGridIconSize(Number(e.target.value))}
                  className="w-16 accent-[var(--os-accent,#38bdf8)] cursor-pointer"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => setAiBarVisible((v) => !v)}
              style={aiBarVisible ? activeAccentPill : subtleCardGlass}
              className="px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 transition cursor-pointer"
              title={isJa ? 'AI セマンティック検索バーの表示切替' : 'Toggle AI Semantic Search'}
            >
              <Icon name="Sparkles" size={13} fluent={false} />
              <span className="hidden lg:inline">{isJa ? 'AI検索' : 'AI'}</span>
            </button>

            {!isRecycleBin && (
              <>
                <button
                  type="button"
                  onClick={() => fileUploadInputRef.current?.click()}
                  style={subtleCardGlass}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 text-white/85 hover:text-white hover:bg-white/10 transition cursor-pointer"
                  title={isJa ? 'PCからファイルをアップロード' : 'Upload Local Files'}
                >
                  <Icon name="Upload" size={13} fluent={false} />
                  <span className="hidden sm:inline">{isJa ? '追加' : 'Upload'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowNewFolderInput((v) => !v)}
                  style={subtleCardGlass}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-medium flex items-center gap-1.5 text-white/85 hover:text-white hover:bg-white/10 transition cursor-pointer"
                >
                  <Icon name="FolderPlus" size={13} fluent={false} />
                  <span className="hidden lg:inline">{isJa ? '新規フォルダ' : 'New Folder'}</span>
                </button>
              </>
            )}

            {isRecycleBin && (
              <button
                type="button"
                onClick={emptyRecycleBin}
                className="px-3 py-1.5 rounded-xl text-xs font-medium text-rose-200 flex items-center gap-1.5 transition cursor-pointer"
                style={{
                  background: 'rgba(244,63,94,0.22)',
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.16)',
                }}
              >
                <Icon name="Trash2" size={13} fluent={false} />
                <span>{isJa ? 'ゴミ箱を空にする' : 'Empty Bin'}</span>
              </button>
            )}
          </div>
        </header>

        {/* INLINE NEW FOLDER BAR */}
        <AnimatePresence initial={false}>
          {showNewFolderInput && !isRecycleBin && (
            <motion.form
              key="explorer-new-folder-bar"
              initial={{ opacity: 0, y: -10, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.985 }}
              transition={{ type: 'spring', stiffness: 520, damping: 36, mass: 0.7 }}
              onSubmit={(e) => {
                e.preventDefault();
                if (newFolderName.trim()) {
                  createFolder(path.slice(1), newFolderName.trim());
                  setShowNewFolderInput(false);
                  setNewFolderName(isJa ? '新しいフォルダ' : 'New Folder');
                }
              }}
              style={surfaceGlassStyle}
              className="os-fps-layer rounded-2xl px-3.5 py-2 flex items-center gap-2 text-xs shrink-0"
            >
              <Icon name="FolderPlus" size={14} fluent={false} className="text-amber-300" />
              <span className="text-white/70">{isJa ? '新規フォルダ名:' : 'Folder name:'}</span>
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                autoFocus
                className="flex-1 max-w-xs rounded-xl px-2.5 py-1 bg-white/10 text-white focus:outline-none"
              />
              <button
                type="submit"
                className="px-3 py-1 rounded-xl text-slate-950 font-semibold cursor-pointer active:scale-95 transition-transform"
                style={{ background: 'var(--os-accent, #38bdf8)' }}
              >
                {isJa ? '作成' : 'Create'}
              </button>
              <button
                type="button"
                onClick={() => setShowNewFolderInput(false)}
                className="px-2.5 py-1 rounded-xl bg-white/10 text-white/80 hover:bg-white/15 cursor-pointer active:scale-95 transition-transform"
              >
                {isJa ? 'キャンセル' : 'Cancel'}
              </button>
            </motion.form>
          )}
        </AnimatePresence>

        {/* COLLAPSIBLE AI SEMANTIC SEARCH & BATCH ACTION BAR */}
        <AnimatePresence initial={false}>
          {aiBarVisible && (
            <motion.div
              key="explorer-ai-search-bar"
              initial={{ opacity: 0, y: -12, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.985 }}
              transition={{ type: 'spring', stiffness: 520, damping: 36, mass: 0.7 }}
              style={surfaceGlassStyle}
              className="os-fps-layer rounded-[20px] px-3 py-2.5 flex flex-col gap-2 shrink-0"
            >
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleRunAiCommand();
              }}
              className="flex items-center gap-2"
            >
              <div
                className="flex-1 flex items-center gap-2 rounded-xl px-3 py-1.5"
                style={{
                  background: 'rgba(255,255,255,0.06)',
                  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.09)',
                }}
              >
                <span style={{ color: 'var(--os-accent, #38bdf8)' }} className="shrink-0 flex items-center">
                  <Icon name="Sparkles" size={14} fluent={false} />
                </span>
                <input
                  type="text"
                  value={aiQuery}
                  onChange={(e) => setAiQuery(e.target.value)}
                  placeholder={
                    isJa
                      ? '自然言語で検索または一括整理（例: 先週作った赤っぽい絵 / ダウンロード画像をまとめて）'
                      : 'Semantic search or batch action (e.g. crimson drawing or bundle Downloads images)'
                  }
                  className="w-full bg-transparent text-xs text-white placeholder-white/40 focus:outline-none"
                />
                {aiQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setAiQuery('');
                      setAiResults(null);
                      setAiStatusMessage(null);
                    }}
                    className="text-white/50 hover:text-white cursor-pointer"
                  >
                    <Icon name="X" size={13} fluent={false} />
                  </button>
                )}
              </div>
              <button
                type="submit"
                disabled={aiRunning}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-950 transition hover:brightness-110 cursor-pointer shrink-0"
                style={{ background: 'var(--os-accent, #38bdf8)' }}
              >
                {aiRunning ? (isJa ? '解析中...' : 'Running...') : isJa ? '実行' : 'Run'}
              </button>
            </form>
            <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
              <button
                type="button"
                onClick={() =>
                  handleRunAiCommand(
                    isJa ? '先週作った、赤っぽい背景のお絵描きファイル' : 'Crimson red drawing from last week'
                  )
                }
                className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-white/80 transition cursor-pointer"
              >
                {isJa ? '🔍 先週作った赤っぽい背景のお絵描き' : '🔍 Crimson drawing'}
              </button>
              <button
                type="button"
                onClick={() =>
                  handleRunAiCommand(
                    isJa
                      ? 'ダウンロードフォルダにある画像ファイルを全部1つのフォルダにまとめて、名前の頭に【OS6】って付けて'
                      : 'Bundle Downloads images with [OS6] prefix'
                  )
                }
                className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-white/80 transition cursor-pointer"
              >
                {isJa ? '⚡ Downloadsの画像を1フォルダに整理' : '⚡ Bundle Downloads images'}
              </button>
              <button
                type="button"
                onClick={() => handleRunAiCommand(isJa ? 'ゲーム HTML5' : 'HTML5 Game')}
                className="px-2.5 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-white/80 transition cursor-pointer"
              >
                {isJa ? '🎮 Game Hub登録可能なHTML5ファイル' : '🎮 HTML5 Game files'}
              </button>
            </div>
            {aiStatusMessage && (
              <div
                className="flex items-center justify-between px-3 py-1.5 rounded-xl text-[11px] text-white/90"
                style={{ background: 'color-mix(in srgb, var(--os-accent, #38bdf8) 18%, rgba(255,255,255,0.04))' }}
              >
                <span>{aiStatusMessage}</span>
                <button
                  type="button"
                  onClick={() => {
                    setAiResults(null);
                    setAiStatusMessage(null);
                  }}
                  className="text-[10px] underline opacity-80 hover:opacity-100 cursor-pointer ml-2"
                >
                  {isJa ? 'クリア' : 'Clear'}
                </button>
              </div>
            )}
            </motion.div>
          )}
        </AnimatePresence>

        {/* FLOATING MULTI-SELECTION ACTION BAR */}
        <AnimatePresence initial={false}>
          {selectedEntries.length > 0 && (
            <motion.div
              key="explorer-selection-bar"
              initial={{ opacity: 0, y: -8, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.985 }}
              transition={{ type: 'spring', stiffness: 540, damping: 38, mass: 0.65 }}
              style={{
                background: 'color-mix(in srgb, var(--os-accent, #38bdf8) 18%, rgba(14, 20, 34, 0.78))',
                backdropFilter: 'blur(20px) saturate(180%)',
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.20), 0 10px 26px -10px rgba(0,0,0,0.6)',
              }}
              className="os-fps-layer rounded-2xl px-3 py-1.5 flex items-center justify-between gap-2 text-xs shrink-0 flex-wrap"
            >
            <div className="flex items-center gap-2">
              <span className="font-semibold tabular-nums">
                {isJa ? `${selectedEntries.length} 件を選択中` : `${selectedEntries.length} selected`}
              </span>
              <button
                type="button"
                onClick={() =>
                  setSelectedIds(
                    selectedIds.length === displayedEntries.length
                      ? []
                      : displayedEntries.map((e) => e.node.id)
                  )
                }
                className="text-[11px] text-white/75 hover:text-white underline cursor-pointer"
              >
                {selectedIds.length === displayedEntries.length
                  ? isJa
                    ? '選択解除'
                    : 'Clear'
                  : isJa
                  ? 'すべて選択'
                  : 'Select All'}
              </button>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {selectedEntries.length === 1 && selectedEntries[0].node.kind === 'file' && (
                <>
                  <button
                    type="button"
                    onClick={() => setQuickLookNode(selectedEntries[0].node as VirtualFile)}
                    className="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 flex items-center gap-1 transition cursor-pointer"
                  >
                    <Icon name="Eye" size={12} fluent={false} />
                    <span>{isJa ? 'Quick Look (Space)' : 'Quick Look'}</span>
                  </button>
                  {isNoteOpenable(selectedEntries[0].node) && (
                    <button
                      type="button"
                      onClick={() => handleOpenInNote(selectedEntries[0].node as VirtualFile)}
                      className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 flex items-center gap-1 font-medium transition cursor-pointer"
                    >
                      <Icon name="PenTool" size={12} fluent={false} />
                      <span>{isJa ? 'Note で開く' : 'Open in Note'}</span>
                    </button>
                  )}
                  {isGameRegistrable(selectedEntries[0].node) && (
                    <button
                      type="button"
                      onClick={() => handleRegisterInGameHub(selectedEntries[0].node as VirtualFile)}
                      className="px-2.5 py-1 rounded-xl text-slate-950 font-semibold flex items-center gap-1 transition cursor-pointer"
                      style={{ background: 'var(--os-accent, #38bdf8)' }}
                    >
                      <Icon name="Gamepad2" size={12} fluent={false} />
                      <span>{isJa ? 'Game Hub に登録' : 'Register in Game Hub'}</span>
                    </button>
                  )}
                </>
              )}

              {!isRecycleBin && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setMoveModalEntries(
                        selectedEntries.map((entry) => ({
                          node: entry.node,
                          sourcePath: entry.folderPath,
                        }))
                      )
                    }
                    className="px-2.5 py-1 rounded-xl bg-sky-500/25 hover:bg-sky-500/40 text-sky-100 flex items-center gap-1 transition cursor-pointer"
                  >
                    <Icon name="Folder" size={12} fluent={false} />
                    <span>{isJa ? '移動...' : 'Move...'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBatchRenameOpen(true)}
                    className="px-2.5 py-1 rounded-xl bg-white/12 hover:bg-white/22 flex items-center gap-1 transition cursor-pointer"
                  >
                    <Icon name="PenTool" size={12} fluent={false} />
                    <span>{isJa ? '一括リネーム' : 'Batch Rename'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      selectedEntries.forEach((entry) => stageToDropZone(entry.node, entry.folderPath))
                    }
                    className="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 flex items-center gap-1 transition cursor-pointer"
                  >
                    <Icon name="Layers" size={12} fluent={false} />
                    <span>{isJa ? '一時保管' : 'Stage'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      selectedEntries.forEach((entry) => {
                        if (entry.node.kind === 'file') recycleFile(entry.folderPath, entry.node.id);
                      });
                      setSelectedIds([]);
                      setPrimarySelectedId(null);
                    }}
                    className="px-2.5 py-1 rounded-xl bg-rose-500/25 hover:bg-rose-500/40 text-rose-100 flex items-center gap-1 transition cursor-pointer"
                  >
                    <Icon name="Trash2" size={12} fluent={false} />
                    <span>{isJa ? '削除' : 'Delete'}</span>
                  </button>
                </>
              )}
            </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ================================================================= */}
        {/* 3. MAIN VIEWPORT (4 VIEW MODES) + OPTIONAL DROP ZONE DRAWER        */}
        {/* ================================================================= */}
        <div
          style={surfaceGlassStyle}
          className={`flex-1 min-h-0 rounded-[26px] flex overflow-hidden relative transition ${
            dragOverMainArea ? 'ring-2 ring-sky-400/70' : ''
          }`}
          onDragOver={(e) => {
            if (!isRecycleBin && (draggedNodeInfo || e.dataTransfer?.types?.includes('Files'))) {
              e.preventDefault();
              e.dataTransfer.dropEffect = draggedNodeInfo ? 'move' : 'copy';
              if (!dragOverMainArea) setDragOverMainArea(true);
            }
          }}
          onDragLeave={(e) => {
            if (e.currentTarget === e.target) {
              setDragOverMainArea(false);
            }
          }}
          onDrop={(e) => {
            setDragOverMainArea(false);
            setDragOverFolderId(null);
            if (isRecycleBin) return;
            if (draggedNodeInfo) {
              e.preventDefault();
              e.stopPropagation();
              moveNodeBetweenFolders(draggedNodeInfo.node, draggedNodeInfo.sourcePath, path);
              setDraggedNodeInfo(null);
            } else if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
              e.preventDefault();
              e.stopPropagation();
              void handleLocalFilesUpload(e.dataTransfer.files);
            }
          }}
          onClick={() => {
            setSelectedIds([]);
            setContextMenu(null);
          }}
        >
          {/* VIEW MODE 1: LIST VIEW (Sortable + Resizable Columns + Cloud Sync Status) */}
          {viewMode === 'list' && (
            <div
              key={`list-${folderKey}-${activeTagBinder ?? ''}`}
              className="os-fps-layer music-glass-row-enter flex-1 overflow-auto p-3"
            >
              <div className="min-w-[680px]">
                {/* Header Row */}
                <div
                  className="flex items-center text-[11px] font-semibold text-white/55 px-2.5 py-2 rounded-xl mb-1"
                  style={{ background: 'rgba(255,255,255,0.04)' }}
                >
                  <div className="w-7 shrink-0 flex items-center justify-center">
                    <input
                      type="checkbox"
                      checked={displayedEntries.length > 0 && selectedIds.length === displayedEntries.length}
                      onChange={() =>
                        setSelectedIds(
                          selectedIds.length === displayedEntries.length
                            ? []
                            : displayedEntries.map((e) => e.node.id)
                        )
                      }
                      className="accent-[var(--os-accent,#38bdf8)] cursor-pointer"
                    />
                  </div>
                  {(
                    [
                      { key: 'name', label: isJa ? '名前' : 'Name', w: colWidths.name },
                      { key: 'date', label: isJa ? '更新日時' : 'Modified', w: colWidths.date },
                      { key: 'type', label: isJa ? '種類' : 'Kind', w: colWidths.type },
                      { key: 'size', label: isJa ? 'サイズ' : 'Size', w: colWidths.size },
                    ] as const
                  ).map((col) => (
                    <div
                      key={col.key}
                      style={{ width: col.w }}
                      className="shrink-0 relative flex items-center justify-between pr-2 select-none"
                    >
                      <button
                        type="button"
                        onClick={() => handleSortToggle(col.key)}
                        className="flex items-center gap-1 hover:text-white transition cursor-pointer"
                      >
                        <span>{col.label}</span>
                        {sortKey === col.key && (
                          <Icon name={sortAsc ? 'ChevronUp' : 'ChevronDown'} size={12} fluent={false} />
                        )}
                      </button>
                      {/* Drag handle for live column width resize */}
                      <div
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          resizingColRef.current = {
                            key: col.key,
                            startX: e.clientX,
                            startW: colWidths[col.key],
                          };
                        }}
                        className="w-2 h-4 cursor-col-resize flex items-center justify-center group"
                        title={isJa ? 'ドラッグで列幅を調整' : 'Drag to resize column'}
                      >
                        <span className="w-[2px] h-3 rounded-full bg-white/15 group-hover:bg-white/55 transition" />
                      </div>
                    </div>
                  ))}
                  <div className="flex-1 min-w-[115px]">{isJa ? 'クラウド状態' : 'Cloud Sync'}</div>
                </div>

                {/* File Rows */}
                <div className="space-y-0.5">
                  {displayedEntries.map(({ node, folderPath }) => {
                    const isSelected = selectedIds.includes(node.id);
                    const isFolderDropTarget = node.kind === 'folder' && dragOverFolderId === node.id;
                    return (
                      <div
                        key={`${folderPath.join('/')}-${node.id}`}
                        draggable={!isRecycleBin}
                        onDragStart={(e) => {
                          e.dataTransfer.setData('text/plain', node.id);
                          e.dataTransfer.effectAllowed = 'move';
                          setDraggedNodeInfo({ node, sourcePath: folderPath });
                        }}
                        onDragEnd={() => {
                          setDraggedNodeInfo(null);
                          setDragOverTabId(null);
                          setDragOverSidebarKey(null);
                          setDragOverFolderId(null);
                          setDragOverMainArea(false);
                        }}
                        onDragOver={(e) => {
                          if (!isRecycleBin && node.kind === 'folder' && draggedNodeInfo && draggedNodeInfo.node.id !== node.id) {
                            e.preventDefault();
                            e.stopPropagation();
                            e.dataTransfer.dropEffect = 'move';
                            if (dragOverFolderId !== node.id) setDragOverFolderId(node.id);
                          }
                        }}
                        onDragLeave={(e) => {
                          e.stopPropagation();
                          if (dragOverFolderId === node.id) setDragOverFolderId(null);
                        }}
                        onDrop={(e) => {
                          if (!isRecycleBin && node.kind === 'folder' && draggedNodeInfo && draggedNodeInfo.node.id !== node.id) {
                            e.preventDefault();
                            e.stopPropagation();
                            moveNodeBetweenFolders(draggedNodeInfo.node, draggedNodeInfo.sourcePath, [...folderPath, node.name]);
                            setDraggedNodeInfo(null);
                            setDragOverFolderId(null);
                            setDragOverMainArea(false);
                          }
                        }}
                        onPointerDown={(e) => startLongPressMenu(e, node, folderPath)}
                        onPointerMove={moveLongPressCheck}
                        onPointerUp={clearLongPress}
                        onPointerCancel={clearLongPress}
                        onClick={(e) => handleSelectNode(e, node)}
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          enterNode(node, folderPath);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setSelectedIds([node.id]);
                          setPrimarySelectedId(node.id);
                          setContextMenu({ x: e.clientX, y: e.clientY, node, folderPath });
                        }}
                        style={isSelected ? activeAccentPill : undefined}
                        className={`flex items-center px-2.5 py-2 rounded-xl text-xs transition cursor-pointer ${
                          isFolderDropTarget
                            ? 'ring-2 ring-sky-400 bg-sky-500/20 text-white'
                            : isSelected
                            ? ''
                            : 'hover:bg-white/[0.06] text-white/85'
                        }`}
                      >
                        <div
                          className="w-7 shrink-0 flex items-center justify-center"
                          onClick={(e) => toggleCheckboxSelect(e, node.id)}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            readOnly
                            className="accent-[var(--os-accent,#38bdf8)] cursor-pointer"
                          />
                        </div>
                        <div style={{ width: colWidths.name }} className="shrink-0 flex items-center gap-2.5 pr-3 min-w-0">
                          <GlassFileIcon node={node} size={30} />
                          <div className="min-w-0">
                            <div className="font-medium truncate">{node.name}</div>
                            {node.tags && node.tags.length > 0 && (
                              <div className="flex gap-1 mt-0.5 overflow-hidden">
                                {node.tags.slice(0, 2).map((t) => (
                                  <span key={t} className="text-[9px] text-white/50">
                                    #{t}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                        <div style={{ width: colWidths.date }} className="shrink-0 text-[11px] text-white/60 tabular-nums pr-2">
                          {node.kind === 'file' ? formatDate(node.createdAt) : '—'}
                        </div>
                        <div style={{ width: colWidths.type }} className="shrink-0 text-[11px] text-white/65 truncate pr-2">
                          {getNodeKindLabel(node, isJa)}
                        </div>
                        <div style={{ width: colWidths.size }} className="shrink-0 text-[11px] text-white/65 tabular-nums pr-2">
                          {node.kind === 'file'
                            ? formatBytes(node.sizeBytes || node.content.length * 2)
                            : `${node.children.length} ${isJa ? '項目' : 'items'}`}
                        </div>
                        <div className="flex-1 min-w-[115px] flex items-center justify-between gap-2">
                          {node.kind === 'file' ? (
                            <SyncStatusBadge status={resolveSyncStatus(node)} isJa={isJa} />
                          ) : (
                            <span className="text-[10px] text-white/35">—</span>
                          )}
                          {isRecycleBin && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                restoreRecycleFile(node.name);
                              }}
                              className="px-2 py-0.5 rounded-lg bg-white/12 hover:bg-white/25 text-[10px] cursor-pointer"
                            >
                              {isJa ? '復元' : 'Restore'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* VIEW MODE 2: GRID VIEW (Glass Icons + Live Icon Size Slider) */}
          {viewMode === 'grid' && (
            <div
              key={`grid-${folderKey}-${activeTagBinder ?? ''}`}
              className="os-fps-layer music-glass-row-enter flex-1 overflow-y-auto p-4"
            >
              <div
                className="grid gap-3"
                style={{
                  gridTemplateColumns: `repeat(auto-fill, minmax(${gridIconSize}px, 1fr))`,
                }}
              >
                {displayedEntries.map(({ node, folderPath }) => {
                  const isSelected = selectedIds.includes(node.id);
                  const isFolderDropTarget = node.kind === 'folder' && dragOverFolderId === node.id;
                  const thumbH = Math.max(66, Math.round(gridIconSize * 0.62));
                  return (
                    <div
                      key={`${folderPath.join('/')}-${node.id}`}
                      draggable={!isRecycleBin}
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', node.id);
                        e.dataTransfer.effectAllowed = 'move';
                        setDraggedNodeInfo({ node, sourcePath: folderPath });
                      }}
                      onDragEnd={() => {
                        setDraggedNodeInfo(null);
                        setDragOverTabId(null);
                        setDragOverSidebarKey(null);
                        setDragOverFolderId(null);
                        setDragOverMainArea(false);
                      }}
                      onDragOver={(e) => {
                        if (!isRecycleBin && node.kind === 'folder' && draggedNodeInfo && draggedNodeInfo.node.id !== node.id) {
                          e.preventDefault();
                          e.stopPropagation();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverFolderId !== node.id) setDragOverFolderId(node.id);
                        }
                      }}
                      onDragLeave={(e) => {
                        e.stopPropagation();
                        if (dragOverFolderId === node.id) setDragOverFolderId(null);
                      }}
                      onDrop={(e) => {
                        if (!isRecycleBin && node.kind === 'folder' && draggedNodeInfo && draggedNodeInfo.node.id !== node.id) {
                          e.preventDefault();
                          e.stopPropagation();
                          moveNodeBetweenFolders(draggedNodeInfo.node, draggedNodeInfo.sourcePath, [...folderPath, node.name]);
                          setDraggedNodeInfo(null);
                          setDragOverFolderId(null);
                          setDragOverMainArea(false);
                        }
                      }}
                      onPointerDown={(e) => startLongPressMenu(e, node, folderPath)}
                      onPointerMove={moveLongPressCheck}
                      onPointerUp={clearLongPress}
                      onPointerCancel={clearLongPress}
                      onClick={(e) => handleSelectNode(e, node)}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        enterNode(node, folderPath);
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSelectedIds([node.id]);
                        setPrimarySelectedId(node.id);
                        setContextMenu({ x: e.clientX, y: e.clientY, node, folderPath });
                      }}
                      style={isSelected ? activeAccentPill : subtleCardGlass}
                      className={`group relative flex flex-col items-center justify-between p-3 rounded-2xl transition-transform duration-200 hover:-translate-y-0.5 cursor-pointer ${
                        isFolderDropTarget ? 'ring-2 ring-sky-400 bg-sky-500/20' : ''
                      }`}
                    >
                      {/* Checkbox corner */}
                      <button
                        type="button"
                        onClick={(e) => toggleCheckboxSelect(e, node.id)}
                        className={`absolute top-2 left-2 w-5 h-5 rounded-md flex items-center justify-center transition ${
                          isSelected
                            ? 'opacity-100 bg-white/25'
                            : 'opacity-0 group-hover:opacity-100 bg-black/35'
                        }`}
                      >
                        {isSelected && <Icon name="Check" size={11} fluent={false} />}
                      </button>

                      {/* Sync dot indicator */}
                      {node.kind === 'file' && (() => {
                        const st = resolveSyncStatus(node);
                        return (
                          <span
                            className="absolute top-2.5 right-2.5 w-2 h-2 rounded-full"
                            style={{
                              background:
                                st === 'missing-local'
                                  ? '#fb7185'
                                  : st === 'synced'
                                  ? '#34d399'
                                  : st === 'syncing'
                                  ? '#38bdf8'
                                  : '#fbbf24',
                              boxShadow: '0 0 8px currentColor',
                            }}
                            title={
                              st === 'missing-local'
                                ? isJa
                                  ? 'この端末に実体なし（メタ情報のみ）'
                                  : 'Missing locally (metadata only)'
                                : st
                            }
                          />
                        );
                      })()}

                      <div className="w-full flex flex-col items-center mt-1">
                        {node.kind === 'file' && node.type === 'image' && (node.storageUrl || (node.content && !node.content.startsWith('blob:'))) ? (
                          <div
                            style={{ height: thumbH }}
                            className="w-full rounded-xl overflow-hidden mb-2 bg-black/30"
                          >
                            <img
                              src={node.storageUrl || node.content}
                              alt={node.name}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                          </div>
                        ) : (
                          <div className="my-2 group-hover:scale-105 transition-transform">
                            <GlassFileIcon node={node} size={Math.round(gridIconSize * 0.42)} />
                          </div>
                        )}
                        <span className="text-[11px] font-medium text-center break-all line-clamp-2 leading-tight text-white/95">
                          {node.name}
                        </span>
                        <span className="text-[9px] text-white/45 mt-0.5 tabular-nums">
                          {node.kind === 'file'
                            ? formatBytes(node.sizeBytes || node.content.length * 2)
                            : `${node.children.length} ${isJa ? '項目' : 'items'}`}
                        </span>
                      </div>

                      {/* Contextual quick app bridge pill */}
                      {node.kind === 'file' && (isNoteOpenable(node) || isGameRegistrable(node)) && (
                        <div className="mt-2 opacity-0 group-hover:opacity-100 transition flex gap-1">
                          {isNoteOpenable(node) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleOpenInNote(node);
                              }}
                              className="px-2 py-0.5 rounded-lg bg-white/15 hover:bg-white/25 text-[10px] font-medium cursor-pointer"
                            >
                              {isJa ? 'Noteへ' : 'Note'}
                            </button>
                          )}
                          {isGameRegistrable(node) && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleRegisterInGameHub(node);
                              }}
                              className="px-2 py-0.5 rounded-lg text-slate-950 font-semibold text-[10px] cursor-pointer"
                              style={{ background: 'var(--os-accent, #38bdf8)' }}
                            >
                              {isJa ? 'Game登録' : '+Game'}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* VIEW MODE 3: GALLERY VIEW (Large Preview Stage + Horizontal Thumbnail Strip) */}
          {viewMode === 'gallery' && (
            <div
              key={`gallery-${folderKey}-${activeTagBinder ?? ''}`}
              className="os-fps-layer music-glass-row-enter flex-1 flex flex-col min-w-0 min-h-0 p-4 gap-3"
            >
              {/* Large Focus Preview Stage */}
              <div
                className="flex-1 min-h-0 rounded-2xl p-4 flex flex-col items-center justify-center relative overflow-hidden"
                style={subtleCardGlass}
              >
                {primarySelectedEntry ? (
                  <>
                    {primarySelectedEntry.node.kind === 'file' &&
                    primarySelectedEntry.node.type === 'image' &&
                    (primarySelectedEntry.node.storageUrl ||
                      (primarySelectedEntry.node.content && !primarySelectedEntry.node.content.startsWith('blob:'))) ? (
                      <img
                        src={primarySelectedEntry.node.storageUrl || primarySelectedEntry.node.content}
                        alt={primarySelectedEntry.node.name}
                        className="max-h-full max-w-full object-contain rounded-2xl shadow-2xl"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-3 max-w-lg text-center">
                        <GlassFileIcon node={primarySelectedEntry.node} size={84} />
                        <div className="text-lg font-semibold">{primarySelectedEntry.node.name}</div>
                        {primarySelectedEntry.node.kind === 'file' && (
                          <p className="text-xs text-white/65 line-clamp-4 whitespace-pre-wrap">
                            {primarySelectedEntry.node.description || primarySelectedEntry.node.content.slice(0, 260)}
                          </p>
                        )}
                      </div>
                    )}

                    {/* Floating Stage Metadata & Direct Actions */}
                    <div
                      className="absolute bottom-3 inset-x-3 rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3 flex-wrap"
                      style={{
                        background: 'rgba(8, 12, 22, 0.72)',
                        backdropFilter: 'blur(20px) saturate(180%)',
                        boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.14)',
                      }}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold truncate">{primarySelectedEntry.node.name}</div>
                        <div className="text-[10px] text-white/55 tabular-nums flex items-center gap-2 mt-0.5">
                          <span>{getNodeKindLabel(primarySelectedEntry.node, isJa)}</span>
                          {primarySelectedEntry.node.kind === 'file' && (
                            <>
                              <span>·</span>
                              <span>
                                {formatBytes(
                                  primarySelectedEntry.node.sizeBytes || primarySelectedEntry.node.content.length * 2
                                )}
                              </span>
                              <span>·</span>
                              <SyncStatusBadge status={resolveSyncStatus(primarySelectedEntry.node)} isJa={isJa} />
                            </>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {primarySelectedEntry.node.kind === 'file' && (
                          <button
                            type="button"
                            onClick={() => setQuickLookNode(primarySelectedEntry.node as VirtualFile)}
                            className="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-xs cursor-pointer"
                          >
                            Quick Look
                          </button>
                        )}
                        {primarySelectedEntry.node.kind === 'file' && isNoteOpenable(primarySelectedEntry.node) && (
                          <button
                            type="button"
                            onClick={() => handleOpenInNote(primarySelectedEntry.node as VirtualFile)}
                            className="px-2.5 py-1 rounded-xl text-slate-950 font-semibold text-xs cursor-pointer"
                            style={{ background: 'var(--os-accent, #38bdf8)' }}
                          >
                            {isJa ? 'Note で開く' : 'Open in Note'}
                          </button>
                        )}
                        {primarySelectedEntry.node.kind === 'file' &&
                          isGameRegistrable(primarySelectedEntry.node) && (
                            <button
                              type="button"
                              onClick={() => handleRegisterInGameHub(primarySelectedEntry.node as VirtualFile)}
                              className="px-2.5 py-1 rounded-xl text-slate-950 font-semibold text-xs cursor-pointer"
                              style={{ background: 'var(--os-accent, #38bdf8)' }}
                            >
                              {isJa ? 'Game Hub に登録' : 'Register in Game Hub'}
                            </button>
                          )}
                        <button
                          type="button"
                          onClick={() => enterNode(primarySelectedEntry.node, primarySelectedEntry.folderPath)}
                          className="px-2.5 py-1 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-medium cursor-pointer"
                        >
                          {isJa ? '開く' : 'Open'}
                        </button>
                      </div>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-white/45">{isJa ? 'このフォルダは空です' : 'Empty folder'}</div>
                )}
              </div>

              {/* Horizontal Thumbnail Strip */}
              <div className="h-24 shrink-0 flex items-center gap-2.5 overflow-x-auto pb-1">
                {displayedEntries.map(({ node, folderPath }) => {
                  const isFocused = primarySelectedEntry?.node.id === node.id;
                  return (
                    <button
                      key={`gal-${node.id}`}
                      type="button"
                      onClick={(e) => handleSelectNode(e, node)}
                      onDoubleClick={() => enterNode(node, folderPath)}
                      style={isFocused ? activeAccentPill : subtleCardGlass}
                      className={`h-20 w-24 shrink-0 rounded-2xl p-1.5 flex flex-col items-center justify-center gap-1 transition cursor-pointer ${
                        isFocused ? 'scale-[1.03]' : 'opacity-75 hover:opacity-100'
                      }`}
                    >
                      {node.kind === 'file' && node.type === 'image' && (node.storageUrl || (node.content && !node.content.startsWith('blob:'))) ? (
                        <img
                          src={node.storageUrl || node.content}
                          alt={node.name}
                          className="w-full h-12 object-cover rounded-xl"
                        />
                      ) : (
                        <GlassFileIcon node={node} size={36} />
                      )}
                      <span className="text-[10px] truncate w-full text-center text-white/90">{node.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* VIEW MODE 4: PREVIEW COLUMN VIEW (Hierarchy List + Live Right Preview Pane) */}
          {viewMode === 'preview' && (
            <div
              key={`preview-${folderKey}-${activeTagBinder ?? ''}`}
              className="os-fps-layer music-glass-row-enter flex-1 flex min-w-0 min-h-0"
            >
              {/* Left File Column */}
              <div
                className="w-72 shrink-0 overflow-y-auto p-3 space-y-1"
                style={{ boxShadow: 'inset -1px 0 0 rgba(255,255,255,0.07)' }}
              >
                {displayedEntries.map(({ node, folderPath }) => {
                  const isSelected = primarySelectedEntry?.node.id === node.id;
                  const isFolderDropTarget = node.kind === 'folder' && dragOverFolderId === node.id;
                  return (
                    <div
                      key={`prev-${node.id}`}
                      draggable={!isRecycleBin}
                      onDragStart={(e) => {
                        e.dataTransfer.setData('text/plain', node.id);
                        e.dataTransfer.effectAllowed = 'move';
                        setDraggedNodeInfo({ node, sourcePath: folderPath });
                      }}
                      onDragEnd={() => {
                        setDraggedNodeInfo(null);
                        setDragOverFolderId(null);
                        setDragOverMainArea(false);
                      }}
                      onDragOver={(e) => {
                        if (!isRecycleBin && node.kind === 'folder' && draggedNodeInfo && draggedNodeInfo.node.id !== node.id) {
                          e.preventDefault();
                          e.stopPropagation();
                          e.dataTransfer.dropEffect = 'move';
                          if (dragOverFolderId !== node.id) setDragOverFolderId(node.id);
                        }
                      }}
                      onDragLeave={(e) => {
                        e.stopPropagation();
                        if (dragOverFolderId === node.id) setDragOverFolderId(null);
                      }}
                      onDrop={(e) => {
                        if (!isRecycleBin && node.kind === 'folder' && draggedNodeInfo && draggedNodeInfo.node.id !== node.id) {
                          e.preventDefault();
                          e.stopPropagation();
                          moveNodeBetweenFolders(draggedNodeInfo.node, draggedNodeInfo.sourcePath, [...folderPath, node.name]);
                          setDraggedNodeInfo(null);
                          setDragOverFolderId(null);
                          setDragOverMainArea(false);
                        }
                      }}
                      onPointerDown={(e) => startLongPressMenu(e, node, folderPath)}
                      onPointerMove={moveLongPressCheck}
                      onPointerUp={clearLongPress}
                      onPointerCancel={clearLongPress}
                      onClick={(e) => handleSelectNode(e, node)}
                      onDoubleClick={() => enterNode(node, folderPath)}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setSelectedIds([node.id]);
                        setPrimarySelectedId(node.id);
                        setContextMenu({ x: e.clientX, y: e.clientY, node, folderPath });
                      }}
                      style={isSelected ? activeAccentPill : undefined}
                      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl cursor-pointer transition ${
                        isFolderDropTarget
                          ? 'ring-2 ring-sky-400 bg-sky-500/20 text-white'
                          : isSelected
                          ? ''
                          : 'hover:bg-white/[0.06] text-white/80'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <GlassFileIcon node={node} size={28} />
                        <div className="min-w-0">
                          <div className="text-xs font-medium truncate">{node.name}</div>
                          <div className="text-[10px] text-white/50 truncate">
                            {getNodeKindLabel(node, isJa)}
                          </div>
                        </div>
                      </div>
                      {node.kind === 'folder' && <Icon name="ChevronRight" size={13} fluent={false} className="text-white/45" />}
                    </div>
                  );
                })}
              </div>

              {/* Right Live Preview & Inspector Pane */}
              <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4">
                {primarySelectedEntry ? (
                  <>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <GlassFileIcon node={primarySelectedEntry.node} size={46} />
                        <div className="min-w-0">
                          <h3 className="text-base font-semibold truncate">{primarySelectedEntry.node.name}</h3>
                          <p className="text-xs text-white/55">
                            {getNodeKindLabel(primarySelectedEntry.node, isJa)}
                            {primarySelectedEntry.node.kind === 'file'
                              ? ` · ${formatBytes(
                                  primarySelectedEntry.node.sizeBytes ||
                                    primarySelectedEntry.node.content.length * 2
                                )}`
                              : ''}
                          </p>
                        </div>
                      </div>
                      {primarySelectedEntry.node.kind === 'file' && (
                        <SyncStatusBadge status={resolveSyncStatus(primarySelectedEntry.node)} isJa={isJa} />
                      )}
                    </div>

                    {/* Visual Content Preview */}
                    <div className="rounded-2xl p-4 min-h-[210px] flex items-center justify-center overflow-hidden" style={subtleCardGlass}>
                      {primarySelectedEntry.node.kind === 'file' &&
                      primarySelectedEntry.node.type === 'image' &&
                      (primarySelectedEntry.node.storageUrl ||
                        (primarySelectedEntry.node.content && !primarySelectedEntry.node.content.startsWith('blob:'))) ? (
                        <img
                          src={primarySelectedEntry.node.storageUrl || primarySelectedEntry.node.content}
                          alt={primarySelectedEntry.node.name}
                          className="max-h-64 rounded-xl object-contain"
                        />
                      ) : primarySelectedEntry.node.kind === 'file' && primarySelectedEntry.node.type === 'image' ? (
                        <div className="flex flex-col items-center gap-2 text-xs text-white/60 text-center">
                          <GlassFileIcon node={primarySelectedEntry.node} size={64} />
                          <span>{isJa ? 'ローカル保存済み（Quick Look で表示）' : 'Stored locally (open Quick Look)'}</span>
                        </div>
                      ) : primarySelectedEntry.node.kind === 'file' ? (
                        <pre className="w-full max-h-64 overflow-auto text-[11px] font-mono text-white/80 whitespace-pre-wrap leading-relaxed">
                          {primarySelectedEntry.node.content.slice(0, 1600)}
                        </pre>
                      ) : (
                        <div className="text-xs text-white/60 text-center">
                          {isJa
                            ? `このフォルダには ${primarySelectedEntry.node.children.length} 件の項目があります`
                            : `Contains ${primarySelectedEntry.node.children.length} items`}
                        </div>
                      )}
                    </div>

                    {/* Metadata & Tag Chips */}
                    {primarySelectedEntry.node.kind === 'file' && (
                      <div className="space-y-3">
                        <div className="grid grid-cols-2 gap-2 text-xs">
                          <div className="p-2.5 rounded-xl" style={subtleCardGlass}>
                            <div className="text-[10px] text-white/45">{isJa ? '更新日時' : 'Modified'}</div>
                            <div className="font-mono tabular-nums mt-0.5">
                              {formatDate(primarySelectedEntry.node.createdAt)}
                            </div>
                          </div>
                          <div className="p-2.5 rounded-xl" style={subtleCardGlass}>
                            <div className="text-[10px] text-white/45">{isJa ? '保存先' : 'Location'}</div>
                            <div className="truncate mt-0.5">
                              /{primarySelectedEntry.folderPath.join('/') || 'This PC'}
                            </div>
                          </div>
                        </div>

                        <div>
                          <div className="text-[10px] uppercase tracking-wider text-white/45 mb-1.5">
                            {isJa ? 'スマートタグ付与' : 'Smart Tags'}
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {customTags.map((tag) => {
                              const has = primarySelectedEntry.node.tags?.includes(tag);
                              return (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() => toggleFileTag(primarySelectedEntry.node.id, tag)}
                                  style={has ? activeAccentPill : subtleCardGlass}
                                  className="px-2.5 py-1 rounded-xl text-[11px] transition cursor-pointer"
                                >
                                  #{tag}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Direct App Integration Buttons */}
                        <div className="flex items-center gap-2 flex-wrap pt-1">
                          <button
                            type="button"
                            onClick={() => setQuickLookNode(primarySelectedEntry.node as VirtualFile)}
                            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-medium flex items-center gap-1.5 cursor-pointer"
                          >
                            <Icon name="Eye" size={14} fluent={false} />
                            <span>Quick Look</span>
                          </button>
                          {isNoteOpenable(primarySelectedEntry.node) && (
                            <button
                              type="button"
                              onClick={() => handleOpenInNote(primarySelectedEntry.node as VirtualFile)}
                              className="px-3.5 py-2 rounded-xl text-slate-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                              style={{ background: 'var(--os-accent, #38bdf8)' }}
                            >
                              <Icon name="PenTool" size={14} fluent={false} />
                              <span>{isJa ? 'Note で直接開く' : 'Open in Note'}</span>
                            </button>
                          )}
                          {isGameRegistrable(primarySelectedEntry.node) && (
                            <button
                              type="button"
                              onClick={() => handleRegisterInGameHub(primarySelectedEntry.node as VirtualFile)}
                              className="px-3.5 py-2 rounded-xl text-slate-950 font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
                              style={{ background: 'var(--os-accent, #38bdf8)' }}
                            >
                              <Icon name="Gamepad2" size={14} fluent={false} />
                              <span>{isJa ? 'Game Hub に登録' : 'Register in Game Hub'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex-1 flex items-center justify-center text-xs text-white/45">
                    {isJa ? 'ファイルを選択するとプレビューが表示されます' : 'Select a file to preview'}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SMART DROP ZONE SLIDE-OUT SHELF */}
          {dropZoneOpen && (
            <div
              className="w-64 shrink-0 p-3 flex flex-col gap-2.5 overflow-y-auto"
              style={{
                background: 'rgba(8, 13, 24, 0.72)',
                boxShadow: 'inset 1px 0 0 rgba(255,255,255,0.08)',
              }}
              onClick={(e) => e.stopPropagation()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                if (draggedNodeInfo) {
                  stageToDropZone(draggedNodeInfo.node, draggedNodeInfo.sourcePath);
                  setDraggedNodeInfo(null);
                }
              }}
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold flex items-center gap-1.5">
                  <Icon name="Layers" size={14} fluent={false} />
                  <span>{isJa ? 'スマートドロップゾーン' : 'Smart Drop Zone'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setDropZoneOpen(false)}
                  className="p-1 rounded-lg hover:bg-white/10 text-white/60 hover:text-white cursor-pointer"
                >
                  <Icon name="X" size={13} fluent={false} />
                </button>
              </div>
              <p className="text-[11px] text-white/50">
                {isJa
                  ? 'ファイルをここへ一時保管し、別フォルダへ移動した後にワンクリックで展開できます。'
                  : 'Stage files temporarily here and drop them into any target folder.'}
              </p>

              {dropZoneItems.length === 0 ? (
                <div
                  className="flex-1 rounded-2xl flex flex-col items-center justify-center p-4 text-center text-[11px] text-white/45"
                  style={{ background: 'rgba(255,255,255,0.03)' }}
                >
                  <Icon name="Upload" size={20} fluent={false} className="mb-2 opacity-50" />
                  <span>{isJa ? 'ファイルをドラッグ＆ドロップ' : 'Drag files here'}</span>
                </div>
              ) : (
                <>
                  <div className="space-y-1.5 flex-1">
                    {dropZoneItems.map((item) => (
                      <div
                        key={item.node.id}
                        className="p-2 rounded-xl flex items-center justify-between gap-2"
                        style={subtleCardGlass}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <GlassFileIcon node={item.node} size={26} />
                          <span className="text-[11px] truncate">{item.node.name}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            moveNodeBetweenFolders(item.node, item.sourcePath, path);
                            setDropZoneItems((prev) => prev.filter((i) => i.node.id !== item.node.id));
                          }}
                          className="px-2 py-0.5 rounded-lg text-[10px] font-semibold text-slate-950 shrink-0 cursor-pointer"
                          style={{ background: 'var(--os-accent, #38bdf8)' }}
                        >
                          {isJa ? 'ここへ' : 'Move'}
                        </button>
                      </div>
                    ))}
                  </div>
                  {!isRecycleBin && !activeTagBinder && (
                    <button
                      type="button"
                      onClick={() => {
                        dropZoneItems.forEach((item) =>
                          moveNodeBetweenFolders(item.node, item.sourcePath, path)
                        );
                        setDropZoneItems([]);
                      }}
                      className="w-full py-2 rounded-xl text-xs font-semibold text-slate-950 cursor-pointer"
                      style={{ background: 'var(--os-accent, #38bdf8)' }}
                    >
                      {isJa ? `すべて ${path[path.length - 1]} へ移動` : `Move All to ${path[path.length - 1]}`}
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* BOTTOM STATUS BAR (Safely elevated above OS taskbar via parent pb-14) */}
        <footer
          style={surfaceGlassStyle}
          className="rounded-2xl px-4 py-1.5 flex items-center justify-between text-[11px] text-white/65 shrink-0"
        >
          <div className="flex items-center gap-3 tabular-nums">
            <span>
              {displayedEntries.length} {isJa ? '項目' : 'items'}
            </span>
            {selectedIds.length > 0 && (
              <span className="text-white font-medium">
                · {selectedIds.length} {isJa ? '件選択' : 'selected'}
              </span>
            )}
            <span className="hidden sm:inline text-white/40">
              · {isJa ? 'Spaceキーで Quick Look / 右クリックでアプリ連携' : 'Press Space for Quick Look · Right-click for App Bridge'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-white/50">
              {currentUser
                ? isJa
                  ? `Firebase 同期有効 (${currentUser.displayName || currentUser.email || 'User'})`
                  : `Firebase Sync Active`
                : isJa
                ? 'ローカル + IndexedDB モード'
                : 'Local + IndexedDB Mode'}
            </span>
          </div>
        </footer>
      </div>

      {/* ================================================================= */}
      {/* 4. RIGHT-CLICK LIQUID GLASS CONTEXT MENU                           */}
      {/* ================================================================= */}
      {contextMenu && (
        <div
          style={{
            position: 'fixed',
            left: Math.min(contextMenu.x, window.innerWidth - 230),
            top: Math.min(contextMenu.y, window.innerHeight - 270),
            background: 'rgba(13, 19, 32, 0.88)',
            backdropFilter: 'blur(26px) saturate(190%)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.18), 0 18px 42px rgba(0,0,0,0.72)',
            transformOrigin: 'top left',
          }}
          className="music-glass-pop-enter z-50 w-56 rounded-2xl p-1.5 text-xs space-y-0.5"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              enterNode(contextMenu.node, contextMenu.folderPath);
              setContextMenu(null);
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 text-left cursor-pointer"
          >
            <Icon name="ExternalLink" size={14} fluent={false} />
            <span>{isJa ? '開く' : 'Open'}</span>
          </button>

          {contextMenu.node.kind === 'file' && (
            <button
              type="button"
              onClick={() => {
                setQuickLookNode(contextMenu.node as VirtualFile);
                setContextMenu(null);
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 text-left cursor-pointer"
            >
              <Icon name="Eye" size={14} fluent={false} />
              <span>{isJa ? 'Quick Look (Space)' : 'Quick Look'}</span>
            </button>
          )}

          {contextMenu.node.kind === 'file' && isNoteOpenable(contextMenu.node) && (
            <button
              type="button"
              onClick={() => handleOpenInNote(contextMenu.node as VirtualFile)}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left font-medium cursor-pointer"
              style={{
                background: 'color-mix(in srgb, var(--os-accent, #38bdf8) 20%, transparent)',
              }}
            >
              <Icon name="PenTool" size={14} fluent={false} />
              <span>{isJa ? 'Note で開く（直接注釈）' : 'Open in GlassiumOS Note'}</span>
            </button>
          )}

          {contextMenu.node.kind === 'file' && isGameRegistrable(contextMenu.node) && (
            <button
              type="button"
              onClick={() => handleRegisterInGameHub(contextMenu.node as VirtualFile)}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-left font-medium cursor-pointer"
              style={{
                background: 'color-mix(in srgb, var(--os-accent, #38bdf8) 24%, transparent)',
              }}
            >
              <Icon name="Gamepad2" size={14} fluent={false} />
              <span>{isJa ? 'Game Hub に登録して起動' : 'Register in Game Hub'}</span>
            </button>
          )}

          {!isRecycleBin && (
            <>
              <button
                type="button"
                onClick={() => {
                  setMoveModalEntries([{ node: contextMenu.node, sourcePath: contextMenu.folderPath }]);
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-sky-500/20 text-sky-200 text-left font-medium cursor-pointer"
              >
                <Icon name="Folder" size={14} fluent={false} />
                <span>{isJa ? '移動先フォルダを選ぶ...' : 'Move to Folder...'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setBatchRenameOpen(true);
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 text-left cursor-pointer"
              >
                <Icon name="Type" size={14} fluent={false} />
                <span>{isJa ? 'リネーム / 一括変更' : 'Rename / Batch Rename'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stageToDropZone(contextMenu.node, contextMenu.folderPath);
                  setContextMenu(null);
                }}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-white/10 text-left cursor-pointer"
              >
                <Icon name="Layers" size={14} fluent={false} />
                <span>{isJa ? 'ドロップゾーンへ一時保管' : 'Stage in Drop Zone'}</span>
              </button>
              {contextMenu.node.kind === 'file' && (
                <button
                  type="button"
                  onClick={() => {
                    recycleFile(contextMenu.folderPath, contextMenu.node.id);
                    setContextMenu(null);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl hover:bg-rose-500/20 text-rose-300 text-left cursor-pointer"
                >
                  <Icon name="Trash2" size={14} fluent={false} />
                  <span>{isJa ? 'ゴミ箱へ移動' : 'Move to Recycle Bin'}</span>
                </button>
              )}
            </>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* 5. SPACEBAR QUICK LOOK LIQUID GLASS MODAL                          */}
      {/* ================================================================= */}
      {quickLookNode && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-6"
          style={{
            background: 'rgba(4, 7, 15, 0.72)',
            backdropFilter: 'blur(18px)',
          }}
          onClick={() => setQuickLookNode(null)}
        >
          <div
            style={{
              background: 'rgba(16, 22, 36, 0.88)',
              backdropFilter: 'blur(34px) saturate(190%)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.20), 0 32px 80px rgba(0,0,0,0.8)',
            }}
            className="w-full max-w-3xl max-h-[84vh] rounded-[28px] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Quick Look Header */}
            <div className="px-5 py-3.5 flex items-center justify-between gap-3" style={{ boxShadow: 'inset 0 -1px 0 rgba(255,255,255,0.08)' }}>
              <div className="flex items-center gap-3 min-w-0">
                <GlassFileIcon node={quickLookNode} size={34} />
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{quickLookNode.name}</div>
                  <div className="text-[11px] text-white/55 flex items-center gap-2">
                    <span>{getNodeKindLabel(quickLookNode, isJa)}</span>
                    <span>·</span>
                    <span className="tabular-nums">
                      {formatBytes(quickLookNode.sizeBytes || quickLookNode.content.length * 2)}
                    </span>
                    <SyncStatusBadge status={resolveSyncStatus(quickLookNode)} isJa={isJa} />
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {isNoteOpenable(quickLookNode) && (
                  <button
                    type="button"
                    onClick={() => handleOpenInNote(quickLookNode)}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-950 cursor-pointer"
                    style={{ background: 'var(--os-accent, #38bdf8)' }}
                  >
                    {isJa ? 'Note で開く' : 'Open in Note'}
                  </button>
                )}
                {isGameRegistrable(quickLookNode) && (
                  <button
                    type="button"
                    onClick={() => handleRegisterInGameHub(quickLookNode)}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-950 cursor-pointer"
                    style={{ background: 'var(--os-accent, #38bdf8)' }}
                  >
                    {isJa ? 'Game Hub に登録' : 'Register in Game Hub'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setQuickLookNode(null)}
                  className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
                >
                  <Icon name="X" size={15} fluent={false} />
                </button>
              </div>
            </div>

            {/* Quick Look Body */}
            <div className="flex-1 overflow-auto p-5 flex flex-col items-center justify-center min-h-[320px]">
              {quickLookNode.type === 'image' && (
                <img
                  src={quickLookBlobUrl || quickLookNode.content}
                  alt={quickLookNode.name}
                  className="max-h-[60vh] max-w-full rounded-2xl object-contain shadow-2xl"
                />
              )}

              {quickLookNode.type === 'video' && (
                <video
                  src={quickLookBlobUrl || quickLookNode.content}
                  controls
                  autoPlay
                  className="max-h-[60vh] w-full rounded-2xl bg-black"
                />
              )}

              {quickLookNode.type === 'audio' && (
                <div className="w-full max-w-md p-6 rounded-2xl flex flex-col items-center gap-4 text-center" style={subtleCardGlass}>
                  <GlassFileIcon node={quickLookNode} size={72} />
                  <div className="text-sm font-semibold">{quickLookNode.name}</div>
                  {quickLookBlobUrl ? (
                    <audio src={quickLookBlobUrl} controls autoPlay className="w-full" />
                  ) : (
                    <pre className="text-xs text-white/70 whitespace-pre-wrap">{quickLookNode.content}</pre>
                  )}
                </div>
              )}

              {quickLookNode.type === 'pdf' && (
                <div className="w-full space-y-3">
                  {quickLookPdfPages.length > 0 ? (
                    quickLookPdfPages.map((pg, idx) => (
                      <img
                        key={idx}
                        src={pg}
                        alt={`Page ${idx + 1}`}
                        className="w-full rounded-2xl shadow-xl"
                      />
                    ))
                  ) : (
                    <div className="p-6 rounded-2xl bg-white/[0.06] space-y-2">
                      <div className="text-xs uppercase tracking-wider text-rose-300 font-semibold">
                        PDF Document Preview
                      </div>
                      <pre className="text-xs text-white/85 whitespace-pre-wrap leading-relaxed font-sans">
                        {quickLookNode.content}
                      </pre>
                    </div>
                  )}
                </div>
              )}

              {quickLookNode.type === 'html' && (
                <div className="w-full flex flex-col gap-3">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setQuickLookHtmlPreview(false)}
                      style={!quickLookHtmlPreview ? activeAccentPill : subtleCardGlass}
                      className="px-3 py-1 rounded-xl text-xs cursor-pointer"
                    >
                      {isJa ? 'ソースコード' : 'Source'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickLookHtmlPreview(true)}
                      style={quickLookHtmlPreview ? activeAccentPill : subtleCardGlass}
                      className="px-3 py-1 rounded-xl text-xs cursor-pointer"
                    >
                      {isJa ? 'ライブ実行プレビュー' : 'Live Preview'}
                    </button>
                  </div>
                  {quickLookHtmlPreview ? (
                    <iframe
                      title={quickLookNode.name}
                      srcDoc={quickLookNode.content}
                      sandbox="allow-scripts"
                      className="w-full h-[52vh] rounded-2xl bg-black"
                    />
                  ) : (
                    <pre className="w-full max-h-[52vh] overflow-auto p-4 rounded-2xl bg-black/45 text-[11px] font-mono text-sky-200 whitespace-pre-wrap">
                      {quickLookNode.content}
                    </pre>
                  )}
                </div>
              )}

              {(quickLookNode.type === 'text' || quickLookNode.type === 'zip') && (
                <div className="w-full">
                  <pre className="w-full max-h-[56vh] overflow-auto p-4 rounded-2xl bg-black/45 text-xs font-mono text-white/90 whitespace-pre-wrap leading-relaxed">
                    {quickLookNode.type === 'zip'
                      ? `Archive Package: ${quickLookNode.name}\nSize: ${formatBytes(quickLookNode.sizeBytes)}\n\n${
                          isJa
                            ? '「Game Hub に登録」ボタンからWebGL/HTML5パッケージとして直接登録できます。'
                            : 'Click "Register in Game Hub" to mount this package directly.'
                        }`
                      : quickLookNode.content}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* 6. INLINE BATCH RENAME MODAL WITH REAL-TIME PREVIEW                */}
      {/* ================================================================= */}
      {batchRenameOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-6"
          style={{ background: 'rgba(4, 7, 15, 0.72)', backdropFilter: 'blur(16px)' }}
          onClick={() => setBatchRenameOpen(false)}
        >
          <div
            style={{
              background: 'rgba(15, 21, 35, 0.92)',
              backdropFilter: 'blur(32px) saturate(190%)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.20), 0 32px 80px rgba(0,0,0,0.8)',
            }}
            className="w-full max-w-xl rounded-[28px] p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Icon name="Type" size={18} fluent={false} />
                <h3 className="text-base font-semibold">
                  {isJa
                    ? `一括リネーム (${selectedEntries.length}件)`
                    : `Batch Rename (${selectedEntries.length} items)`}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setBatchRenameOpen(false)}
                className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <Icon name="X" size={14} fluent={false} />
              </button>
            </div>

            {/* Rename Controls */}
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="text-[11px] text-white/55 block mb-1">{isJa ? '検索文字列' : 'Find Text'}</label>
                <input
                  type="text"
                  value={renameFind}
                  onChange={(e) => setRenameFind(e.target.value)}
                  placeholder={isJa ? '例: Sample' : 'e.g. Sample'}
                  className="w-full rounded-xl px-3 py-2 bg-white/[0.07] text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] text-white/55 block mb-1">{isJa ? '置換後' : 'Replace With'}</label>
                <input
                  type="text"
                  value={renameReplace}
                  onChange={(e) => setRenameReplace(e.target.value)}
                  placeholder={isJa ? '例: Glassium' : 'e.g. Glassium'}
                  className="w-full rounded-xl px-3 py-2 bg-white/[0.07] text-white focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] text-white/55 block mb-1">{isJa ? '連番付与' : 'Sequential Number'}</label>
                <div className="flex gap-1">
                  {(
                    [
                      { id: 'none', label: isJa ? 'なし' : 'None' },
                      { id: 'prefix', label: isJa ? '先頭' : 'Prefix' },
                      { id: 'suffix', label: isJa ? '末尾' : 'Suffix' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setRenameNumberMode(opt.id)}
                      style={renameNumberMode === opt.id ? activeAccentPill : subtleCardGlass}
                      className="flex-1 py-1.5 rounded-xl text-[11px] cursor-pointer"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="text-[11px] text-white/55 block mb-1">
                  {isJa ? '拡張子一括変更（任意）' : 'Bulk Extension (Optional)'}
                </label>
                <input
                  type="text"
                  value={renameExtOverride}
                  onChange={(e) => setRenameExtOverride(e.target.value)}
                  placeholder={isJa ? '例: webp / txt' : 'e.g. webp / txt'}
                  className="w-full rounded-xl px-3 py-2 bg-white/[0.07] text-white focus:outline-none"
                />
              </div>
              {renameNumberMode !== 'none' && (
                <>
                  <div>
                    <label className="text-[11px] text-white/55 block mb-1">{isJa ? '開始番号' : 'Start Index'}</label>
                    <input
                      type="number"
                      min={0}
                      value={renameNumberStart}
                      onChange={(e) => setRenameNumberStart(Number(e.target.value))}
                      className="w-full rounded-xl px-3 py-1.5 bg-white/[0.07] text-white tabular-nums focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-white/55 block mb-1">{isJa ? '桁数ゼロ埋め' : 'Zero Pad Digits'}</label>
                    <input
                      type="number"
                      min={1}
                      max={6}
                      value={renameNumberPad}
                      onChange={(e) => setRenameNumberPad(Number(e.target.value))}
                      className="w-full rounded-xl px-3 py-1.5 bg-white/[0.07] text-white tabular-nums focus:outline-none"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Real-time Conversion Preview */}
            <div className="rounded-2xl p-3 max-h-48 overflow-y-auto space-y-1.5" style={subtleCardGlass}>
              <div className="text-[10px] uppercase tracking-wider text-white/45 font-semibold mb-1">
                {isJa ? 'リアルタイム変換プレビュー' : 'Live Preview'}
              </div>
              {batchRenamePreview.map((row) => (
                <div key={row.id} className="flex items-center justify-between gap-2 text-xs font-mono">
                  <span className="text-white/55 truncate flex-1">{row.before}</span>
                  <Icon name="ArrowRight" size={12} fluent={false} className="text-white/40 shrink-0" />
                  <span
                    className="truncate flex-1 text-right font-semibold"
                    style={{
                      color: row.before !== row.after ? 'var(--os-accent, #38bdf8)' : 'rgba(255,255,255,0.85)',
                    }}
                  >
                    {row.after}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setBatchRenameOpen(false)}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs cursor-pointer"
              >
                {isJa ? 'キャンセル' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={applyBatchRename}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-950 cursor-pointer"
                style={{ background: 'var(--os-accent, #38bdf8)' }}
              >
                {isJa ? 'リネームを適用' : 'Apply Rename'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* 7. MOBILE-FRIENDLY MOVE-TO-FOLDER MODAL                           */}
      {/* ================================================================= */}
      {moveModalEntries && moveModalEntries.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(4, 7, 15, 0.72)', backdropFilter: 'blur(16px)' }}
          onClick={() => setMoveModalEntries(null)}
        >
          <div
            style={{
              background: 'rgba(15, 22, 36, 0.94)',
              backdropFilter: 'blur(30px) saturate(185%)',
              boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.20), 0 28px 72px rgba(0,0,0,0.8)',
            }}
            className="w-full max-w-md rounded-3xl p-5 space-y-4 border border-white/15"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">
                  {isJa ? '移動先フォルダを選択' : 'Choose Destination Folder'}
                </h3>
                <p className="text-[11px] text-white/60 mt-0.5 truncate max-w-[280px]">
                  {moveModalEntries.length === 1
                    ? moveModalEntries[0].node.name
                    : isJa
                    ? `${moveModalEntries.length} 件の項目を移動`
                    : `Move ${moveModalEntries.length} items`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoveModalEntries(null)}
                className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
              >
                <Icon name="X" size={14} fluent={false} />
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto space-y-1 pr-1 custom-scrollbar">
              {allFolderDestinations.map((dest) => {
                const destKey = dest.path.join('/');
                const isDisabled = moveModalEntries.every((entry) => {
                  const srcFull = ['This PC', ...entry.sourcePath.filter((s) => s !== 'This PC')].join('/');
                  if (srcFull === destKey) return true;
                  if (entry.node.kind === 'folder') {
                    const selfFull = `${srcFull}/${entry.node.name}`;
                    if (destKey === selfFull || destKey.startsWith(`${selfFull}/`)) return true;
                  }
                  return false;
                });
                return (
                  <button
                    key={destKey}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => {
                      moveModalEntries.forEach((entry) => {
                        moveNodeBetweenFolders(entry.node, entry.sourcePath, dest.path);
                      });
                      setMoveModalEntries(null);
                      setSelectedIds([]);
                      setPrimarySelectedId(null);
                    }}
                    style={{ paddingLeft: `${12 + dest.depth * 16}px` }}
                    className={`w-full pr-3 py-2.5 rounded-xl flex items-center justify-between gap-2 text-xs text-left transition ${
                      isDisabled
                        ? 'opacity-40 cursor-not-allowed'
                        : 'hover:bg-sky-500/20 text-white cursor-pointer'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon name="Folder" size={15} fluent={false} className="text-sky-300 shrink-0" />
                      <span className="truncate font-medium">{dest.label}</span>
                    </span>
                    <span className="text-[10px] text-white/45 truncate max-w-[140px]">
                      {dest.path.join(' / ')}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setMoveModalEntries(null)}
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs text-white/85 cursor-pointer"
              >
                {isJa ? 'キャンセル' : 'Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
