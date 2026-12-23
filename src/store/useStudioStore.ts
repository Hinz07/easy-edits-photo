'use client';

import { create } from 'zustand';
import type {
  AssetRecord,
  CanvasToolMode,
  ColorZoneLayer,
  ColorZonePoint,
  CustomFontRecord,
  ImageLayer,
  Layer,
  Project,
  TextLayer,
  UserSettings,
  ZonePresetPosition,
} from '@/types/project';
import { createDefaultAdjustments } from '@/types/project';
import {
  DEFAULT_USER_SETTINGS,
  deleteProjectWithAssetsFromDb,
  duplicateProjectInDb,
  generateId,
  getAssetFromDb,
  getProjectFromDb,
  listProjectsFromDb,
  loadSettingsFromDb,
  saveAssetToDb,
  saveProjectToDb,
  saveSettingsToDb,
} from '@/lib/db';
import { initStoredCustomFonts, mapStyleCategoryToFont, uploadAndInstallCustomFont } from '@/lib/fonts';
import {
  blobToDataUrl,
  createThumbnailFromCanvas,
  dataUrlToBlob,
  disposeCanvas,
  loadImageFromBlob,
  prepareWorkingImageProxy,
} from '@/lib/memoryGuard';
import { renderProjectToOffscreenCanvas } from '@/lib/exporter';
import {
  extractRegionFromImage,
  patchRegionsOnImage,
  type RegionExtractInput,
} from '@/lib/imageProcessor';
import {
  runLocalAutoDecompose,
  type LocalDecomposeSensitivity,
} from '@/lib/localAutoDecompose';
import {
  expandPointToTextLineRect,
  recognizeTextInRegion,
} from '@/lib/localOcr';
import { createDemoProjectInDb } from '@/lib/demoProject';
import { getAIProvider } from '@/lib/aiProvider';
import { AnalyzeResponseSchema, ImageEditResponseSchema, type AnalyzeResponse } from '@/types/ai';
import { th } from '@/i18n/th';
import { en } from '@/i18n/en';

const MAX_HISTORY_STEPS = 40;
const AUTO_SAVE_DELAY_MS = 800;

export type SaveStatus = 'saved' | 'saving' | 'unsaved';
export type DesktopInspectorTab = 'layout' | 'color' | 'typography' | 'ai';
export type MobileSheetTab =
  | null
  | 'layers'
  | 'typography'
  | 'color'
  | 'zones'
  | 'ai'
  | 'layout';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

export interface AiProgressState {
  open: boolean;
  mode?: 'ai' | 'local' | 'ocr-tap';
  step: 'ocr' | 'analyze' | 'inpaint' | 'assemble' | 'restyle' | 'done' | 'error';
  detailMessage?: string;
  errorMessage?: string;
}

interface StudioState {
  initialized: boolean;
  view: 'bridge' | 'dashboard' | 'workspace';
  projects: Project[];
  activeProject: Project | null;
  selectedLayerId: string | null;
  selectedZonePointId: string | null;
  editingTextLayerId: string | null;

  historyPast: Project[];
  historyFuture: Project[];
  saveStatus: SaveStatus;

  settings: UserSettings;
  customFonts: CustomFontRecord[];

  toolMode: CanvasToolMode;
  extractFeather: number;
  extractTolerance: number;
  localDecomposeSensitivity: LocalDecomposeSensitivity;
  activeSwapIdForEyedropper: string | null;

  inspectorTab: DesktopInspectorTab;
  mobileSheet: MobileSheetTab;
  colorScope: 'layer' | 'canvas';

  stageScale: number;
  stagePos: { x: number; y: number };
  fitRequestNonce: number;

  exportModalOpen: boolean;
  canvaModalOpen: boolean;
  settingsModalOpen: boolean;
  aiProgress: AiProgressState;
  toasts: ToastItem[];
  assetVersion: number;

  // Lifecycle & Settings
  initialize: () => Promise<void>;
  updateSettings: (partial: Partial<UserSettings>) => Promise<void>;
  pushToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;

  // Navigation & Projects
  goToBridge: () => Promise<void>;
  goToDashboard: () => Promise<void>;
  openProject: (projectId: string) => Promise<void>;
  createProjectFromImageFile: (file: File) => Promise<Project | null>;
  createBlankProject: () => Promise<Project>;
  createAndOpenDemoProject: () => Promise<void>;
  renameProject: (projectId: string, name: string) => Promise<void>;
  duplicateProject: (projectId: string) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  registerImportedProject: (project: Project) => Promise<void>;
  recoverLastSavedState: () => Promise<void>;
  refreshActiveProjectThumbnail: (thumbnailDataUrl: string) => void;

  // Undo / Redo & History
  undo: () => void;
  redo: () => void;

  // Selection & UI controls
  selectLayer: (layerId: string | null) => void;
  selectZonePoint: (pointId: string | null) => void;
  setEditingTextLayerId: (layerId: string | null) => void;
  setToolMode: (mode: CanvasToolMode) => void;
  setExtractFeather: (val: number) => void;
  setExtractTolerance: (val: number) => void;
  setLocalDecomposeSensitivity: (val: LocalDecomposeSensitivity) => void;
  startEyedropperForSwap: (swapId: string) => void;
  setInspectorTab: (tab: DesktopInspectorTab) => void;
  setMobileSheet: (sheet: MobileSheetTab) => void;
  setColorScope: (scope: 'layer' | 'canvas') => void;
  setStageView: (scale: number, pos: { x: number; y: number }) => void;
  requestZoomFit: () => void;
  setExportModalOpen: (open: boolean) => void;
  setCanvaModalOpen: (open: boolean) => void;
  setSettingsModalOpen: (open: boolean) => void;
  closeAiProgress: () => void;

  // Layer Mutations
  mutateActiveProject: (
    updater: (project: Project) => Project,
    options?: { recordHistory?: boolean; immediateSave?: boolean }
  ) => void;
  snapshotForHistory: () => void;
  updateLayer: <T extends Layer>(
    layerId: string,
    patch: Partial<T>,
    recordHistory?: boolean
  ) => void;
  addTextLayer: (initialText?: string, pos?: { x: number; y: number; width?: number; fill?: string }) => string | null;
  addColorZoneLayer: () => string | null;
  addOverlayImageFile: (file: File) => Promise<void>;
  duplicateLayer: (layerId: string) => void;
  deleteLayer: (layerId: string) => void;
  reorderLayersByIds: (orderedIdsBottomToTop: string[]) => void;
  moveLayerOrder: (layerId: string, direction: 'up' | 'down' | 'front' | 'back') => void;
  alignLayerToCanvas: (
    layerId: string,
    align: 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom'
  ) => void;
  flipLayer: (layerId: string, axis: 'x' | 'y') => void;
  fitLayerToCanvas: (layerId: string) => void;

  // Color Zone Point Helpers
  addColorZonePoint: (layerId: string, preset: ZonePresetPosition) => void;
  updateColorZonePoint: (
    layerId: string,
    pointId: string,
    patch: Partial<ColorZonePoint>,
    recordHistory?: boolean
  ) => void;
  deleteColorZonePoint: (layerId: string, pointId: string) => void;

  // Custom Fonts
  uploadCustomFont: (file: File) => Promise<void>;

  // Dual-Engine Operations
  applyManualRegionExtract: (input: RegionExtractInput) => Promise<boolean>;
  applyCoverAndReplaceText: (rect: { x: number; y: number; width: number; height: number }) => Promise<boolean>;
  extractAndEditTextAtCanvasTarget: (
    target:
      | { mode: 'point'; x: number; y: number; targetLayerId?: string }
      | { mode: 'rect'; x: number; y: number; width: number; height: number; targetLayerId?: string }
  ) => Promise<boolean>;
  replaceImageLayerWithEditableText: (layerId: string) => void;
  runLocalAutoDecomposeAction: (sensitivityOverride?: LocalDecomposeSensitivity) => Promise<void>;
  runAiAutoDecompose: () => Promise<void>;
  runAiRestyleSelectedLayer: (prompt: string, preserveGeometry: boolean) => Promise<void>;
}

// Runtime image cache (lives in memory outside Zustand serialization, cleanly invalidated)
const imageCache = new Map<string, HTMLImageElement>();
const imageLoadingPromises = new Map<string, Promise<HTMLImageElement | null>>();

export async function loadCachedAssetImage(assetId: string): Promise<HTMLImageElement | null> {
  const existing = imageCache.get(assetId);
  if (existing) return existing;

  const inflight = imageLoadingPromises.get(assetId);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      const record = await getAssetFromDb(assetId);
      if (!record) return null;
      const img = await loadImageFromBlob(record.blob);
      imageCache.set(assetId, img);
      return img;
    } catch {
      return null;
    } finally {
      imageLoadingPromises.delete(assetId);
    }
  })();

  imageLoadingPromises.set(assetId, promise);
  return promise;
}

export function getCachedAssetImageSync(assetId: string): HTMLImageElement | null {
  return imageCache.get(assetId) ?? null;
}

export function clearCachedAssetImage(assetId: string): void {
  imageCache.delete(assetId);
}

let autoSaveTimer: ReturnType<typeof setTimeout> | null = null;

function cloneProject(p: Project): Project {
  return structuredClone(p);
}

function getDict(lang: 'th' | 'en') {
  return lang === 'th' ? th : en;
}

function normalizeZIndices(layers: Layer[]): Layer[] {
  return layers.map((l, idx) => ({ ...l, zIndex: idx }));
}

function presetCoords(preset: ZonePresetPosition): { nx: number; ny: number; color: string } {
  switch (preset) {
    case 'top-left':
      return { nx: 0.1, ny: 0.1, color: '#F59E0B' };
    case 'top-right':
      return { nx: 0.9, ny: 0.1, color: '#EC4899' };
    case 'bottom-left':
      return { nx: 0.1, ny: 0.9, color: '#6366F1' };
    case 'bottom-right':
      return { nx: 0.9, ny: 0.9, color: '#0EA5E9' };
    case 'center':
      return { nx: 0.5, ny: 0.5, color: '#FDE68A' };
    default:
      return { nx: 0.5, ny: 0.35, color: '#38BDF8' };
  }
}

export const useStudioStore = create<StudioState>((set, get) => {
  const scheduleAutoSave = (immediate = false) => {
    if (autoSaveTimer) {
      clearTimeout(autoSaveTimer);
      autoSaveTimer = null;
    }

    const performSave = async () => {
      const current = get().activeProject;
      if (!current) return;
      set({ saveStatus: 'saving' });
      try {
        const stamped: Project = { ...current, updatedAt: Date.now() };
        await saveProjectToDb(stamped);
        set((state) => ({
          saveStatus: 'saved',
          activeProject:
            state.activeProject?.id === stamped.id
              ? { ...state.activeProject, updatedAt: stamped.updatedAt }
              : state.activeProject,
          projects: [
            stamped,
            ...state.projects.filter((p) => p.id !== stamped.id),
          ].sort((a, b) => b.updatedAt - a.updatedAt),
        }));
      } catch {
        set({ saveStatus: 'unsaved' });
      }
    };

    if (immediate) {
      void performSave();
    } else {
      set({ saveStatus: 'unsaved' });
      autoSaveTimer = setTimeout(() => {
        void performSave();
      }, AUTO_SAVE_DELAY_MS);
    }
  };

  return {
    initialized: false,
    view: 'bridge',
    projects: [],
    activeProject: null,
    selectedLayerId: null,
    selectedZonePointId: null,
    editingTextLayerId: null,

    historyPast: [],
    historyFuture: [],
    saveStatus: 'saved',

    settings: DEFAULT_USER_SETTINGS,
    customFonts: [],

    toolMode: 'select',
    extractFeather: 3,
    extractTolerance: 36,
    localDecomposeSensitivity: 'balanced',
    activeSwapIdForEyedropper: null,

    inspectorTab: 'layout',
    mobileSheet: null,
    colorScope: 'layer',

    stageScale: 0.6,
    stagePos: { x: 0, y: 0 },
    fitRequestNonce: 0,

    exportModalOpen: false,
    canvaModalOpen: false,
    settingsModalOpen: false,
    aiProgress: { open: false, step: 'analyze' },
    toasts: [],
    assetVersion: 0,

    initialize: async () => {
      if (get().initialized) return;
      const [settings, projects, customFonts] = await Promise.all([
        loadSettingsFromDb(),
        listProjectsFromDb(),
        initStoredCustomFonts(),
      ]);
      set({
        initialized: true,
        settings,
        projects,
        customFonts,
      });
    },

    updateSettings: async (partial) => {
      const next: UserSettings = { ...get().settings, ...partial, id: 'default' };
      set({ settings: next });
      await saveSettingsToDb(next);
    },

    pushToast: (message, tone = 'info') => {
      const id = generateId('toast');
      set((s) => ({ toasts: [...s.toasts.slice(-3), { id, message, tone }] }));
      setTimeout(() => {
        set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
      }, 3600);
    },

    dismissToast: (id) => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    },

    goToBridge: async () => {
      const current = get().activeProject;
      if (current) {
        await saveProjectToDb({ ...current, updatedAt: Date.now() });
      }
      const projects = await listProjectsFromDb();
      set({
        view: 'bridge',
        projects,
        toolMode: 'select',
        editingTextLayerId: null,
        mobileSheet: null,
      });
    },

    goToDashboard: async () => {
      const current = get().activeProject;
      if (current) {
        let thumbnailDataUrl = current.thumbnailDataUrl;
        try {
          const { canvas } = await renderProjectToOffscreenCanvas(current, 1);
          thumbnailDataUrl = await createThumbnailFromCanvas(canvas, 420);
          disposeCanvas(canvas);
        } catch {
          // Keep previous thumbnail if rendering fails
        }
        await saveProjectToDb({ ...current, thumbnailDataUrl, updatedAt: Date.now() });
      }
      const projects = await listProjectsFromDb();
      set({
        view: 'dashboard',
        projects,
        toolMode: 'select',
        editingTextLayerId: null,
        mobileSheet: null,
      });
    },

    openProject: async (projectId) => {
      const proj = await getProjectFromDb(projectId);
      if (!proj) return;
      const firstEditable =
        [...proj.layers].reverse().find((l) => l.visible) ?? proj.layers[0] ?? null;

      set({
        activeProject: cloneProject(proj),
        selectedLayerId: firstEditable?.id ?? null,
        selectedZonePointId: null,
        editingTextLayerId: null,
        view: 'workspace',
        historyPast: [],
        historyFuture: [],
        saveStatus: 'saved',
        toolMode: 'select',
        mobileSheet: null,
        fitRequestNonce: get().fitRequestNonce + 1,
      });
    },

    createProjectFromImageFile: async (file) => {
      const dict = getDict(get().settings.language);
      try {
        const prepared = await prepareWorkingImageProxy(file);
        const projectId = generateId('proj');
        const assetId = generateId('asset');
        const now = Date.now();

        const asset: AssetRecord = {
          id: assetId,
          projectId,
          mimeType: prepared.mimeType,
          width: prepared.width,
          height: prepared.height,
          blob: prepared.blob,
          createdAt: now,
        };
        await saveAssetToDb(asset);

        const cleanName = file.name.replace(/\.[^.]+$/, '').trim() || dict.layers.defaultNames.background;
        const bgLayer: ImageLayer = {
          id: generateId('layer'),
          name: dict.layers.defaultNames.background,
          type: 'background',
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: 'source-over',
          x: 0,
          y: 0,
          width: prepared.width,
          height: prepared.height,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          zIndex: 0,
          assetId,
          naturalWidth: prepared.width,
          naturalHeight: prepared.height,
          adjustments: createDefaultAdjustments(),
        };

        const project: Project = {
          id: projectId,
          name: cleanName,
          width: prepared.width,
          height: prepared.height,
          backgroundColor: '#111319',
          sourceAssetId: assetId,
          thumbnailDataUrl: prepared.thumbnailDataUrl,
          globalMood: createDefaultAdjustments(),
          layers: [bgLayer],
          createdAt: now,
          updatedAt: now,
          schemaVersion: 1,
        };

        await saveProjectToDb(project);
        const projects = await listProjectsFromDb();

        set({
          projects,
          activeProject: cloneProject(project),
          selectedLayerId: bgLayer.id,
          view: 'workspace',
          historyPast: [],
          historyFuture: [],
          saveStatus: 'saved',
          inspectorTab: 'ai',
          toolMode: 'select',
          fitRequestNonce: get().fitRequestNonce + 1,
        });

        get().pushToast(dict.toast.projectCreated, 'success');
        return project;
      } catch {
        get().pushToast(dict.errors.invalidImage, 'error');
        return null;
      }
    },

    createBlankProject: async () => {
      const dict = getDict(get().settings.language);
      const now = Date.now();
      const projectId = generateId('proj');
      const headlineLayer: TextLayer = {
        id: generateId('layer'),
        name: dict.layers.defaultNames.newText,
        type: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: 140,
        y: 540,
        width: 800,
        height: 150,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        zIndex: 0,
        text: get().settings.language === 'th' ? 'เริ่มต้นออกแบบเลย์เอาต์ของคุณ' : 'Start Designing Your Layout',
        fontFamily: 'Prompt',
        fontSize: 64,
        fontWeight: '700',
        fontStyle: 'normal',
        fill: '#FFFFFF',
        align: 'center',
        letterSpacing: 0,
        lineHeight: 1.5,
        strokeColor: '#000000',
        strokeWidth: 0,
        shadowEnabled: false,
        shadowColor: 'rgba(0,0,0,0.5)',
        shadowBlur: 12,
        shadowOffsetX: 0,
        shadowOffsetY: 4,
        badgeEnabled: false,
        badgeColor: '#F59E0B',
        badgeOpacity: 0.9,
        badgePaddingX: 24,
        badgePaddingY: 12,
        badgeRadius: 16,
      };

      const project: Project = {
        id: projectId,
        name: dict.dashboard.newBlankCanvas,
        width: 1080,
        height: 1350,
        backgroundColor: '#161B26',
        globalMood: createDefaultAdjustments(),
        layers: [headlineLayer],
        createdAt: now,
        updatedAt: now,
        schemaVersion: 1,
      };

      await saveProjectToDb(project);
      const projects = await listProjectsFromDb();
      set({
        projects,
        activeProject: cloneProject(project),
        selectedLayerId: headlineLayer.id,
        view: 'workspace',
        historyPast: [],
        historyFuture: [],
        saveStatus: 'saved',
        fitRequestNonce: get().fitRequestNonce + 1,
      });
      return project;
    },

    createAndOpenDemoProject: async () => {
      const dict = getDict(get().settings.language);
      const demo = await createDemoProjectInDb(dict);
      const projects = await listProjectsFromDb();
      const headline = demo.layers.find((l) => l.type === 'text') ?? demo.layers[0];
      set({
        projects,
        activeProject: cloneProject(demo),
        selectedLayerId: headline?.id ?? null,
        view: 'workspace',
        historyPast: [],
        historyFuture: [],
        saveStatus: 'saved',
        inspectorTab: 'typography',
        toolMode: 'select',
        fitRequestNonce: get().fitRequestNonce + 1,
      });
      get().pushToast(dict.toast.projectCreated, 'success');
    },

    renameProject: async (projectId, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const existing = await getProjectFromDb(projectId);
      if (!existing) return;
      const updated: Project = { ...existing, name: trimmed, updatedAt: Date.now() };
      await saveProjectToDb(updated);
      set((s) => ({
        projects: s.projects.map((p) => (p.id === projectId ? updated : p)),
        activeProject:
          s.activeProject?.id === projectId
            ? { ...s.activeProject, name: trimmed, updatedAt: updated.updatedAt }
            : s.activeProject,
      }));
    },

    duplicateProject: async (projectId) => {
      const dict = getDict(get().settings.language);
      const source = get().projects.find((p) => p.id === projectId);
      const suffix = get().settings.language === 'th' ? ' (สำเนา)' : ' (Copy)';
      const cloned = await duplicateProjectInDb(projectId, `${source?.name ?? 'Project'}${suffix}`);
      if (!cloned) return;
      const projects = await listProjectsFromDb();
      set({ projects });
      get().pushToast(dict.toast.projectDuplicated, 'success');
    },

    deleteProject: async (projectId) => {
      const dict = getDict(get().settings.language);
      await deleteProjectWithAssetsFromDb(projectId);
      const projects = await listProjectsFromDb();
      set((s) => ({
        projects,
        activeProject: s.activeProject?.id === projectId ? null : s.activeProject,
        view: s.activeProject?.id === projectId ? 'dashboard' : s.view,
      }));
      get().pushToast(dict.toast.projectDeleted, 'info');
    },

    registerImportedProject: async (project) => {
      const dict = getDict(get().settings.language);
      const projects = await listProjectsFromDb();
      set({
        projects,
        activeProject: cloneProject(project),
        selectedLayerId: project.layers[project.layers.length - 1]?.id ?? null,
        view: 'workspace',
        historyPast: [],
        historyFuture: [],
        saveStatus: 'saved',
        fitRequestNonce: get().fitRequestNonce + 1,
      });
      get().pushToast(dict.toast.projectImported, 'success');
    },

    recoverLastSavedState: async () => {
      const dict = getDict(get().settings.language);
      const activeId = get().activeProject?.id;
      if (activeId) {
        const persisted = await getProjectFromDb(activeId);
        if (persisted) {
          set({
            activeProject: cloneProject(persisted),
            toolMode: 'select',
            editingTextLayerId: null,
            saveStatus: 'saved',
          });
          get().pushToast(dict.toast.recoveredState, 'success');
          return;
        }
      }
      await get().goToDashboard();
      get().pushToast(dict.toast.recoveredState, 'info');
    },

    refreshActiveProjectThumbnail: (thumbnailDataUrl) => {
      if (!thumbnailDataUrl) return;
      set((s) => {
        if (!s.activeProject) return s;
        return {
          activeProject: { ...s.activeProject, thumbnailDataUrl },
        };
      });
      scheduleAutoSave(false);
    },

    snapshotForHistory: () => {
      const current = get().activeProject;
      if (!current) return;
      set((s) => ({
        historyPast: [...s.historyPast.slice(-(MAX_HISTORY_STEPS - 1)), cloneProject(current)],
        historyFuture: [],
      }));
    },

    mutateActiveProject: (updater, options) => {
      const recordHistory = options?.recordHistory ?? true;
      const immediateSave = options?.immediateSave ?? false;
      const current = get().activeProject;
      if (!current) return;

      const next = updater(cloneProject(current));
      set((s) => ({
        activeProject: next,
        historyPast: recordHistory
          ? [...s.historyPast.slice(-(MAX_HISTORY_STEPS - 1)), cloneProject(current)]
          : s.historyPast,
        historyFuture: recordHistory ? [] : s.historyFuture,
      }));
      scheduleAutoSave(immediateSave);
    },

    undo: () => {
      const { historyPast, activeProject, historyFuture } = get();
      if (historyPast.length === 0 || !activeProject) return;
      const previous = historyPast[historyPast.length - 1];
      set({
        activeProject: cloneProject(previous),
        historyPast: historyPast.slice(0, -1),
        historyFuture: [cloneProject(activeProject), ...historyFuture.slice(0, MAX_HISTORY_STEPS - 1)],
      });
      scheduleAutoSave(false);
    },

    redo: () => {
      const { historyFuture, activeProject, historyPast } = get();
      if (historyFuture.length === 0 || !activeProject) return;
      const next = historyFuture[0];
      set({
        activeProject: cloneProject(next),
        historyPast: [...historyPast.slice(-(MAX_HISTORY_STEPS - 1)), cloneProject(activeProject)],
        historyFuture: historyFuture.slice(1),
      });
      scheduleAutoSave(false);
    },

    selectLayer: (layerId) => {
      const project = get().activeProject;
      const target = project?.layers.find((l) => l.id === layerId);
      let nextTab = get().inspectorTab;
      if (target?.type === 'text') nextTab = 'typography';
      else if (target?.type === 'color-zone') nextTab = 'color';

      set({
        selectedLayerId: layerId,
        selectedZonePointId:
          target?.type === 'color-zone' ? (target.points[0]?.id ?? null) : null,
        inspectorTab: nextTab,
      });
    },

    selectZonePoint: (pointId) => set({ selectedZonePointId: pointId }),
    setEditingTextLayerId: (layerId) => set({ editingTextLayerId: layerId }),
    setToolMode: (mode) =>
      set({
        toolMode: mode,
        activeSwapIdForEyedropper: mode === 'eyedropper-swap' ? get().activeSwapIdForEyedropper : null,
      }),
    setExtractFeather: (val) => set({ extractFeather: val }),
    setExtractTolerance: (val) => set({ extractTolerance: val }),
    setLocalDecomposeSensitivity: (val) => set({ localDecomposeSensitivity: val }),
    startEyedropperForSwap: (swapId) =>
      set({ toolMode: 'eyedropper-swap', activeSwapIdForEyedropper: swapId }),
    setInspectorTab: (tab) => set({ inspectorTab: tab }),
    setMobileSheet: (sheet) => set({ mobileSheet: sheet }),
    setColorScope: (scope) => set({ colorScope: scope }),
    setStageView: (scale, pos) => set({ stageScale: scale, stagePos: pos }),
    requestZoomFit: () => set((s) => ({ fitRequestNonce: s.fitRequestNonce + 1 })),
    setExportModalOpen: (open) => set({ exportModalOpen: open }),
    setCanvaModalOpen: (open) => set({ canvaModalOpen: open }),
    setSettingsModalOpen: (open) => set({ settingsModalOpen: open }),
    closeAiProgress: () =>
      set((s) => ({ aiProgress: { ...s.aiProgress, open: false } })),

    updateLayer: (layerId, patch, recordHistory = true) => {
      get().mutateActiveProject(
        (project) => ({
          ...project,
          layers: project.layers.map((layer) =>
            layer.id === layerId ? ({ ...layer, ...patch } as Layer) : layer
          ),
        }),
        { recordHistory }
      );
    },

    addTextLayer: (initialText, pos) => {
      const project = get().activeProject;
      if (!project) return null;
      const dict = getDict(get().settings.language);
      const id = generateId('layer');
      const w = pos?.width ?? Math.round(project.width * 0.62);
      const x = pos?.x ?? Math.round((project.width - w) / 2);
      const y = pos?.y ?? Math.round(project.height * 0.42);
      const fontSize = Math.max(28, Math.round(project.width * 0.055));

      const newLayer: TextLayer = {
        id,
        name: initialText?.slice(0, 24) || dict.layers.defaultNames.newText,
        type: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x,
        y,
        width: w,
        height: Math.round(fontSize * 1.9),
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        zIndex: project.layers.length,
        text: initialText || (get().settings.language === 'th' ? 'พิมพ์ข้อความใหม่ที่นี่' : 'Type your new text'),
        fontFamily: 'Prompt',
        fontSize,
        fontWeight: '700',
        fontStyle: 'normal',
        fill: pos?.fill || '#FFFFFF',
        align: 'center',
        letterSpacing: 0,
        lineHeight: 1.5,
        strokeColor: '#000000',
        strokeWidth: 0,
        shadowEnabled: true,
        shadowColor: 'rgba(0,0,0,0.45)',
        shadowBlur: 10,
        shadowOffsetX: 0,
        shadowOffsetY: 3,
        badgeEnabled: false,
        badgeColor: '#F59E0B',
        badgeOpacity: 0.92,
        badgePaddingX: 22,
        badgePaddingY: 12,
        badgeRadius: 18,
      };

      get().mutateActiveProject((p) => ({
        ...p,
        layers: normalizeZIndices([...p.layers, newLayer]),
      }));
      set({ selectedLayerId: id, inspectorTab: 'typography' });
      return id;
    },

    addColorZoneLayer: () => {
      const project = get().activeProject;
      if (!project) return null;
      const dict = getDict(get().settings.language);
      const id = generateId('layer');
      const ptId = generateId('zone');

      const zoneLayer: ColorZoneLayer = {
        id,
        name: dict.layers.defaultNames.colorZone,
        type: 'color-zone',
        visible: true,
        locked: false,
        opacity: 0.85,
        blendMode: 'soft-light',
        x: 0,
        y: 0,
        width: project.width,
        height: project.height,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        zIndex: project.layers.length,
        points: [
          {
            id: ptId,
            label: dict.zones.positions['top-left'],
            presetPosition: 'top-left',
            nx: 0.14,
            ny: 0.14,
            radius: 0.72,
            color: '#F59E0B',
            intensity: 0.65,
            temperature: 25,
            enabled: true,
          },
        ],
      };

      // Place color zone right above background or below text layers for realistic lighting
      get().mutateActiveProject((p) => {
        const firstTextIdx = p.layers.findIndex((l) => l.type === 'text');
        const nextLayers = [...p.layers];
        if (firstTextIdx >= 0) {
          nextLayers.splice(firstTextIdx, 0, zoneLayer);
        } else {
          nextLayers.push(zoneLayer);
        }
        return { ...p, layers: normalizeZIndices(nextLayers) };
      });

      set({ selectedLayerId: id, selectedZonePointId: ptId, inspectorTab: 'color' });
      return id;
    },

    addOverlayImageFile: async (file) => {
      const project = get().activeProject;
      if (!project) return;
      const dict = getDict(get().settings.language);
      try {
        const prepared = await prepareWorkingImageProxy(file);
        const assetId = generateId('asset');
        await saveAssetToDb({
          id: assetId,
          projectId: project.id,
          mimeType: prepared.mimeType,
          width: prepared.width,
          height: prepared.height,
          blob: prepared.blob,
          createdAt: Date.now(),
        });

        const fitScale = Math.min(
          1,
          (project.width * 0.6) / prepared.width,
          (project.height * 0.6) / prepared.height
        );
        const w = Math.round(prepared.width * fitScale);
        const h = Math.round(prepared.height * fitScale);
        const id = generateId('layer');

        const imgLayer: ImageLayer = {
          id,
          name: file.name.replace(/\.[^.]+$/, '') || dict.layers.defaultNames.overlayImage,
          type: 'image',
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: 'source-over',
          x: Math.round((project.width - w) / 2),
          y: Math.round((project.height - h) / 2),
          width: w,
          height: h,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          zIndex: project.layers.length,
          assetId,
          naturalWidth: prepared.width,
          naturalHeight: prepared.height,
          adjustments: createDefaultAdjustments(),
        };

        get().mutateActiveProject((p) => ({
          ...p,
          layers: normalizeZIndices([...p.layers, imgLayer]),
        }));
        set({ selectedLayerId: id, inspectorTab: 'layout' });
      } catch {
        get().pushToast(dict.errors.invalidImage, 'error');
      }
    },

    duplicateLayer: (layerId) => {
      const project = get().activeProject;
      if (!project) return;
      const target = project.layers.find((l) => l.id === layerId);
      if (!target) return;

      const copy = structuredClone(target);
      copy.id = generateId('layer');
      copy.name = `${target.name} (${get().settings.language === 'th' ? 'สำเนา' : 'Copy'})`;
      copy.locked = false;
      if (copy.type !== 'color-zone') {
        copy.x += 24;
        copy.y += 24;
      }
      if (copy.type === 'background') {
        copy.type = 'image';
      }

      get().mutateActiveProject((p) => {
        const idx = p.layers.findIndex((l) => l.id === layerId);
        const next = [...p.layers];
        next.splice(idx + 1, 0, copy);
        return { ...p, layers: normalizeZIndices(next) };
      });
      set({ selectedLayerId: copy.id });
    },

    deleteLayer: (layerId) => {
      get().mutateActiveProject((p) => ({
        ...p,
        layers: normalizeZIndices(p.layers.filter((l) => l.id !== layerId)),
      }));
      if (get().selectedLayerId === layerId) {
        const remaining = get().activeProject?.layers ?? [];
        set({ selectedLayerId: remaining[remaining.length - 1]?.id ?? null });
      }
    },

    reorderLayersByIds: (orderedIdsBottomToTop) => {
      get().mutateActiveProject((p) => {
        const byId = new Map(p.layers.map((l) => [l.id, l]));
        const reordered: Layer[] = [];
        for (const id of orderedIdsBottomToTop) {
          const item = byId.get(id);
          if (item) reordered.push(item);
        }
        // Keep any missing layers safely
        for (const layer of p.layers) {
          if (!orderedIdsBottomToTop.includes(layer.id)) {
            reordered.push(layer);
          }
        }
        return { ...p, layers: normalizeZIndices(reordered) };
      });
    },

    moveLayerOrder: (layerId, direction) => {
      get().mutateActiveProject((p) => {
        const sorted = [...p.layers].sort((a, b) => a.zIndex - b.zIndex);
        const idx = sorted.findIndex((l) => l.id === layerId);
        if (idx < 0) return p;

        const [item] = sorted.splice(idx, 1);
        if (direction === 'up') sorted.splice(Math.min(sorted.length, idx + 1), 0, item);
        else if (direction === 'down') sorted.splice(Math.max(0, idx - 1), 0, item);
        else if (direction === 'front') sorted.push(item);
        else sorted.unshift(item);

        return { ...p, layers: normalizeZIndices(sorted) };
      });
    },

    alignLayerToCanvas: (layerId, align) => {
      const project = get().activeProject;
      if (!project) return;
      const layer = project.layers.find((l) => l.id === layerId);
      if (!layer || layer.locked) return;
      const w = layer.width * Math.abs(layer.scaleX || 1);
      const h = layer.height * Math.abs(layer.scaleY || 1);

      const patch: Partial<Layer> = {};
      if (align === 'left') patch.x = 0;
      else if (align === 'center-h') patch.x = Math.round((project.width - w) / 2);
      else if (align === 'right') patch.x = Math.round(project.width - w);
      else if (align === 'top') patch.y = 0;
      else if (align === 'center-v') patch.y = Math.round((project.height - h) / 2);
      else if (align === 'bottom') patch.y = Math.round(project.height - h);

      get().updateLayer(layerId, patch, true);
    },

    flipLayer: (layerId, axis) => {
      const project = get().activeProject;
      const layer = project?.layers.find((l) => l.id === layerId);
      if (!layer || layer.locked) return;
      if (axis === 'x') {
        const nextScaleX = -(layer.scaleX || 1);
        const shift = layer.width * (layer.scaleX || 1);
        get().updateLayer(layerId, { scaleX: nextScaleX, x: layer.x + shift }, true);
      } else {
        const nextScaleY = -(layer.scaleY || 1);
        const shift = layer.height * (layer.scaleY || 1);
        get().updateLayer(layerId, { scaleY: nextScaleY, y: layer.y + shift }, true);
      }
    },

    fitLayerToCanvas: (layerId) => {
      const project = get().activeProject;
      const layer = project?.layers.find((l) => l.id === layerId);
      if (!project || !layer || layer.locked) return;
      get().updateLayer(
        layerId,
        {
          x: 0,
          y: 0,
          width: project.width,
          height: project.height,
          scaleX: 1,
          scaleY: 1,
          rotation: 0,
        },
        true
      );
    },

    addColorZonePoint: (layerId, preset) => {
      const dict = getDict(get().settings.language);
      const { nx, ny, color } = presetCoords(preset);
      const ptId = generateId('zone');
      const newPoint: ColorZonePoint = {
        id: ptId,
        label: dict.zones.positions[preset],
        presetPosition: preset,
        nx,
        ny,
        radius: 0.65,
        color,
        intensity: 0.6,
        temperature: 0,
        enabled: true,
      };
      get().mutateActiveProject((p) => ({
        ...p,
        layers: p.layers.map((l) =>
          l.id === layerId && l.type === 'color-zone'
            ? { ...l, points: [...l.points, newPoint] }
            : l
        ),
      }));
      set({ selectedZonePointId: ptId });
    },

    updateColorZonePoint: (layerId, pointId, patch, recordHistory = true) => {
      get().mutateActiveProject(
        (p) => ({
          ...p,
          layers: p.layers.map((l) =>
            l.id === layerId && l.type === 'color-zone'
              ? {
                  ...l,
                  points: l.points.map((pt) =>
                    pt.id === pointId ? { ...pt, ...patch } : pt
                  ),
                }
              : l
          ),
        }),
        { recordHistory }
      );
    },

    deleteColorZonePoint: (layerId, pointId) => {
      get().mutateActiveProject((p) => ({
        ...p,
        layers: p.layers.map((l) =>
          l.id === layerId && l.type === 'color-zone'
            ? { ...l, points: l.points.filter((pt) => pt.id !== pointId) }
            : l
        ),
      }));
      if (get().selectedZonePointId === pointId) {
        set({ selectedZonePointId: null });
      }
    },

    uploadCustomFont: async (file) => {
      const dict = getDict(get().settings.language);
      try {
        const record = await uploadAndInstallCustomFont(file);
        set((s) => ({
          customFonts: [record, ...s.customFonts.filter((f) => f.id !== record.id)],
        }));
        const selected = get().activeProject?.layers.find((l) => l.id === get().selectedLayerId);
        if (selected?.type === 'text') {
          get().updateLayer<TextLayer>(selected.id, { fontFamily: record.familyName }, true);
        }
        get().pushToast(dict.toast.fontUploaded, 'success');
      } catch {
        get().pushToast(dict.errors.invalidFont, 'error');
      }
    },

    applyManualRegionExtract: async (input) => {
      const project = get().activeProject;
      if (!project) return false;
      const dict = getDict(get().settings.language);

      // Pick selected image layer or fallback to background layer
      const selected = project.layers.find((l) => l.id === get().selectedLayerId);
      const targetLayer =
        selected && (selected.type === 'image' || selected.type === 'background')
          ? selected
          : project.layers.find(
              (l): l is ImageLayer => l.type === 'background' || l.type === 'image'
            );

      if (!targetLayer) {
        get().pushToast(dict.errors.noSourceImage, 'warning');
        return false;
      }

      const sourceImg = await loadCachedAssetImage(targetLayer.assetId);
      if (!sourceImg) return false;

      // Convert canvas coordinates into image pixel coordinates of targetLayer
      const scaleToImgX = sourceImg.naturalWidth / Math.max(1, targetLayer.width * Math.abs(targetLayer.scaleX || 1));
      const scaleToImgY = sourceImg.naturalHeight / Math.max(1, targetLayer.height * Math.abs(targetLayer.scaleY || 1));

      let localInput: RegionExtractInput;
      if (input.mode === 'rect') {
        localInput = {
          mode: 'rect',
          x: (input.x - targetLayer.x) * scaleToImgX,
          y: (input.y - targetLayer.y) * scaleToImgY,
          width: input.width * scaleToImgX,
          height: input.height * scaleToImgY,
          feather: input.feather,
        };
      } else if (input.mode === 'lasso') {
        localInput = {
          mode: 'lasso',
          points: input.points.map((pt) => ({
            x: (pt.x - targetLayer.x) * scaleToImgX,
            y: (pt.y - targetLayer.y) * scaleToImgY,
          })),
          feather: input.feather,
        };
      } else {
        localInput = {
          mode: 'magic',
          startX: (input.startX - targetLayer.x) * scaleToImgX,
          startY: (input.startY - targetLayer.y) * scaleToImgY,
          tolerance: input.tolerance,
          feather: input.feather,
        };
      }

      const extracted = await extractRegionFromImage(sourceImg, localInput);
      if (!extracted) return false;

      const now = Date.now();
      const extractedAssetId = generateId('asset');
      const patchedAssetId = generateId('asset');

      await Promise.all([
        saveAssetToDb({
          id: extractedAssetId,
          projectId: project.id,
          mimeType: 'image/png',
          width: extracted.bounds.width,
          height: extracted.bounds.height,
          blob: extracted.extractedBlob,
          createdAt: now,
        }),
        saveAssetToDb({
          id: patchedAssetId,
          projectId: project.id,
          mimeType: 'image/png',
          width: sourceImg.naturalWidth,
          height: sourceImg.naturalHeight,
          blob: extracted.patchedBaseBlob,
          createdAt: now,
        }),
      ]);

      const newLayerId = generateId('layer');
      const canvasX = targetLayer.x + extracted.bounds.x / scaleToImgX;
      const canvasY = targetLayer.y + extracted.bounds.y / scaleToImgY;
      const canvasW = extracted.bounds.width / scaleToImgX;
      const canvasH = extracted.bounds.height / scaleToImgY;

      const extractedLayer: ImageLayer = {
        id: newLayerId,
        name: `${dict.layers.defaultNames.extractedObject} ${project.layers.filter((l) => l.type === 'image').length + 1}`,
        type: 'image',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: Math.round(canvasX),
        y: Math.round(canvasY),
        width: Math.max(12, Math.round(canvasW)),
        height: Math.max(12, Math.round(canvasH)),
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        zIndex: targetLayer.zIndex + 1,
        assetId: extractedAssetId,
        naturalWidth: extracted.bounds.width,
        naturalHeight: extracted.bounds.height,
        adjustments: createDefaultAdjustments(),
      };

      get().mutateActiveProject((p) => {
        const updatedLayers = p.layers.map((l) =>
          l.id === targetLayer.id && (l.type === 'background' || l.type === 'image')
            ? { ...l, assetId: patchedAssetId }
            : l
        );
        const targetIdx = updatedLayers.findIndex((l) => l.id === targetLayer.id);
        updatedLayers.splice(targetIdx + 1, 0, extractedLayer);
        return { ...p, layers: normalizeZIndices(updatedLayers) };
      });

      set((s) => ({
        selectedLayerId: newLayerId,
        toolMode: 'select',
        assetVersion: s.assetVersion + 1,
      }));
      get().pushToast(dict.toast.layerExtracted, 'success');
      return true;
    },

    applyCoverAndReplaceText: async (rect) => {
      return get().extractAndEditTextAtCanvasTarget({
        mode: 'rect',
        x: rect.x,
        y: rect.y,
        width: rect.width,
        height: rect.height,
      });
    },

    extractAndEditTextAtCanvasTarget: async (target) => {
      const project = get().activeProject;
      if (!project) return false;
      const dict = getDict(get().settings.language);

      // Find the topmost visible image/background layer containing the tap/rect
      const probeX = target.mode === 'point' ? target.x : target.x + target.width / 2;
      const probeY = target.mode === 'point' ? target.y : target.y + target.height / 2;

      const sortedImageLayers = [...project.layers]
        .filter((l): l is ImageLayer => l.visible && (l.type === 'image' || l.type === 'background'))
        .sort((a, b) => b.zIndex - a.zIndex);

      const targetLayer =
        (target.targetLayerId
          ? sortedImageLayers.find((l) => l.id === target.targetLayerId)
          : undefined) ??
        sortedImageLayers.find(
          (l) =>
            probeX >= l.x &&
            probeX <= l.x + l.width * Math.abs(l.scaleX || 1) &&
            probeY >= l.y &&
            probeY <= l.y + l.height * Math.abs(l.scaleY || 1)
        ) ??
        sortedImageLayers[sortedImageLayers.length - 1];

      if (!targetLayer) {
        get().pushToast(dict.errors.noSourceImage, 'warning');
        return false;
      }

      const sourceImg = await loadCachedAssetImage(targetLayer.assetId);
      if (!sourceImg) return false;

      const layerW = Math.max(1, targetLayer.width * Math.abs(targetLayer.scaleX || 1));
      const layerH = Math.max(1, targetLayer.height * Math.abs(targetLayer.scaleY || 1));
      const scaleToImgX = sourceImg.naturalWidth / layerW;
      const scaleToImgY = sourceImg.naturalHeight / layerH;

      set({ aiProgress: { open: true, mode: 'ocr-tap', step: 'ocr' } });

      try {
        // 1. Determine image-space crop rectangle (auto-expand single tap into full text line!)
        let imgCrop: { x: number; y: number; width: number; height: number };
        if (target.mode === 'point') {
          const px = Math.max(0, Math.min(sourceImg.naturalWidth - 1, (target.x - targetLayer.x) * scaleToImgX));
          const py = Math.max(0, Math.min(sourceImg.naturalHeight - 1, (target.y - targetLayer.y) * scaleToImgY));
          imgCrop = expandPointToTextLineRect(sourceImg, px, py);
        } else {
          imgCrop = {
            x: Math.max(0, (target.x - targetLayer.x) * scaleToImgX),
            y: Math.max(0, (target.y - targetLayer.y) * scaleToImgY),
            width: Math.max(16, target.width * scaleToImgX),
            height: Math.max(12, target.height * scaleToImgY),
          };
        }

        // 2. Run on-device Thai+English OCR on that exact region
        let recognized = null;
        try {
          recognized = await recognizeTextInRegion(sourceImg, imgCrop);
        } catch {
          recognized = null;
        }

        // If user simply double-tapped an empty area with no text detected at all, avoid damaging the background
        if (!recognized && target.mode === 'point') {
          set({ aiProgress: { open: false, mode: 'ocr-tap', step: 'done' } });
          get().pushToast(dict.toast.ocrNoTextAtTap, 'warning');
          return false;
        }

        // 3. Erase the original baked-in text cleanly from the image layer!
        set({ aiProgress: { open: true, mode: 'ocr-tap', step: 'inpaint' } });
        const eraseRect = recognized ? recognized.bounds : imgCrop;
        const pad = Math.max(4, Math.round(eraseRect.height * 0.14));
        const paddedErase = {
          x: Math.max(0, eraseRect.x - pad),
          y: Math.max(0, eraseRect.y - pad),
          width: Math.min(sourceImg.naturalWidth - Math.max(0, eraseRect.x - pad), eraseRect.width + pad * 2),
          height: Math.min(sourceImg.naturalHeight - Math.max(0, eraseRect.y - pad), eraseRect.height + pad * 2),
        };

        const { patchedBlob, suggestedTextColor } = await patchRegionsOnImage(sourceImg, [paddedErase]);

        const patchedAssetId = generateId('asset');
        await saveAssetToDb({
          id: patchedAssetId,
          projectId: project.id,
          mimeType: 'image/png',
          width: sourceImg.naturalWidth,
          height: sourceImg.naturalHeight,
          blob: patchedBlob,
          createdAt: Date.now(),
        });

        // 4. Spawn true native editable TextLayer pre-filled with the exact original text & color!
        const newTextId = generateId('layer');
        const canvasX = targetLayer.x + eraseRect.x / scaleToImgX;
        const canvasY = targetLayer.y + eraseRect.y / scaleToImgY;
        const canvasW = Math.max(120, Math.round((eraseRect.width / scaleToImgX) * 1.12));
        const canvasH = Math.max(48, Math.round((eraseRect.height / scaleToImgY) * 1.25));

        const recognizedText =
          recognized?.text ||
          (get().settings.language === 'th' ? 'ข้อความใหม่' : 'New Text');
        const fontSize = recognized
          ? Math.max(14, Math.min(220, Math.round(recognized.fontSize / scaleToImgY)))
          : Math.max(20, Math.min(120, Math.round(canvasH * 0.55)));

        const textLayer: TextLayer = {
          id: newTextId,
          name: recognizedText.slice(0, 26),
          type: 'text',
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: 'source-over',
          x: Math.round(canvasX),
          y: Math.round(Math.max(0, canvasY - fontSize * 0.12)),
          width: canvasW,
          height: canvasH,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          zIndex: project.layers.length,
          text: recognizedText,
          fontFamily: recognized?.fontFamily ?? 'Prompt',
          fontSize,
          fontWeight: recognized?.fontWeight ?? '700',
          fontStyle: 'normal',
          fill: recognized?.fill ?? suggestedTextColor,
          align: recognized?.align ?? 'left',
          letterSpacing: 0,
          lineHeight: 1.5,
          strokeColor: '#000000',
          strokeWidth: 0,
          shadowEnabled: false,
          shadowColor: 'rgba(0,0,0,0.45)',
          shadowBlur: 8,
          shadowOffsetX: 0,
          shadowOffsetY: 2,
          badgeEnabled: false,
          badgeColor: '#000000',
          badgeOpacity: 0.7,
          badgePaddingX: 16,
          badgePaddingY: 8,
          badgeRadius: 12,
        };

        get().mutateActiveProject(
          (p) => ({
            ...p,
            layers: normalizeZIndices([
              ...p.layers.map((l) =>
                l.id === targetLayer.id && (l.type === 'background' || l.type === 'image')
                  ? { ...l, assetId: patchedAssetId }
                  : l
              ),
              textLayer,
            ]),
          }),
          { recordHistory: true, immediateSave: true }
        );

        set((s) => ({
          selectedLayerId: newTextId,
          editingTextLayerId: newTextId,
          toolMode: 'select',
          inspectorTab: 'typography',
          assetVersion: s.assetVersion + 1,
          aiProgress: { open: false, mode: 'ocr-tap', step: 'done' },
        }));

        get().pushToast(dict.toast.ocrExtractedText, 'success');
        return true;
      } catch {
        set({ aiProgress: { open: false, mode: 'ocr-tap', step: 'done' } });
        get().pushToast(dict.toast.ocrNoTextAtTap, 'warning');
        return false;
      }
    },

    replaceImageLayerWithEditableText: (layerId) => {
      const project = get().activeProject;
      if (!project) return;
      const target = project.layers.find((l) => l.id === layerId);
      if (!target || (target.type !== 'image' && target.type !== 'background')) return;

      const dict = getDict(get().settings.language);
      const newTextId = generateId('layer');
      const estFontSize = Math.max(18, Math.min(120, Math.round(target.height * 0.52)));
      const textLayer: TextLayer = {
        id: newTextId,
        name: dict.layers.defaultNames.newText,
        type: 'text',
        visible: true,
        locked: false,
        opacity: 1,
        blendMode: 'source-over',
        x: Math.round(target.x),
        y: Math.round(target.y),
        width: Math.max(120, Math.round(target.width)),
        height: Math.max(52, Math.round(target.height)),
        rotation: target.rotation || 0,
        scaleX: 1,
        scaleY: 1,
        zIndex: project.layers.length,
        text: get().settings.language === 'th' ? 'พิมพ์ข้อความใหม่ที่นี่' : 'Type new text here',
        fontFamily: 'Prompt',
        fontSize: estFontSize,
        fontWeight: '700',
        fontStyle: 'normal',
        fill: '#FFFFFF',
        align: 'left',
        letterSpacing: 0,
        lineHeight: 1.5,
        strokeColor: '#000000',
        strokeWidth: 0,
        shadowEnabled: true,
        shadowColor: 'rgba(0,0,0,0.45)',
        shadowBlur: 8,
        shadowOffsetX: 0,
        shadowOffsetY: 2,
        badgeEnabled: false,
        badgeColor: '#000000',
        badgeOpacity: 0.75,
        badgePaddingX: 16,
        badgePaddingY: 8,
        badgeRadius: 12,
      };

      get().mutateActiveProject((p) => ({
        ...p,
        layers: normalizeZIndices([
          ...p.layers.map((l) => (l.id === layerId ? { ...l, visible: false } : l)),
          textLayer,
        ]),
      }));

      set({
        selectedLayerId: newTextId,
        editingTextLayerId: newTextId,
        inspectorTab: 'typography',
      });
      get().pushToast(dict.toast.textReplaced, 'success');
    },

    runLocalAutoDecomposeAction: async (sensitivityOverride) => {
      const project = get().activeProject;
      if (!project) return;
      const { settings } = get();
      const dict = getDict(settings.language);
      const sensitivity = sensitivityOverride ?? get().localDecomposeSensitivity;

      const baseLayer = project.layers.find(
        (l): l is ImageLayer => l.type === 'background' || l.type === 'image'
      );
      const sourceAssetId = project.sourceAssetId || baseLayer?.assetId;
      if (!sourceAssetId) {
        get().pushToast(dict.errors.noSourceImage, 'warning');
        return;
      }

      const assetRecord = await getAssetFromDb(sourceAssetId);
      if (!assetRecord) {
        get().pushToast(dict.errors.noSourceImage, 'warning');
        return;
      }

      set({ aiProgress: { open: true, mode: 'local', step: 'ocr' } });

      try {
        const sourceImg = await loadImageFromBlob(assetRecord.blob);
        const result = await runLocalAutoDecompose(sourceImg, sensitivity, (stage) => {
          set({ aiProgress: { open: true, mode: 'local', step: stage } });
        });

        if (result.elements.length === 0 && result.textBlocks.length === 0) {
          set({ aiProgress: { open: false, mode: 'local', step: 'done' } });
          get().pushToast(dict.toast.localDecomposeEmpty, 'warning');
          return;
        }

        const now = Date.now();
        const cleanBgAssetId = generateId('asset');
        await saveAssetToDb({
          id: cleanBgAssetId,
          projectId: project.id,
          mimeType: 'image/png',
          width: sourceImg.naturalWidth,
          height: sourceImg.naturalHeight,
          blob: result.cleanBackgroundBlob,
          createdAt: now,
        });

        const scaleToCanvasX = project.width / Math.max(1, sourceImg.naturalWidth);
        const scaleToCanvasY = project.height / Math.max(1, sourceImg.naturalHeight);

        const cleanBgLayer: ImageLayer = {
          id: generateId('layer'),
          name: dict.layers.defaultNames.autoCleanBg,
          type: 'background',
          visible: true,
          locked: false,
          opacity: 1,
          blendMode: 'source-over',
          x: 0,
          y: 0,
          width: project.width,
          height: project.height,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          zIndex: 0,
          assetId: cleanBgAssetId,
          naturalWidth: sourceImg.naturalWidth,
          naturalHeight: sourceImg.naturalHeight,
          adjustments: createDefaultAdjustments(),
        };

        const zoneLayer: ColorZoneLayer = {
          id: generateId('layer'),
          name: dict.layers.defaultNames.colorZone,
          type: 'color-zone',
          visible: true,
          locked: false,
          opacity: 0.25,
          blendMode: 'soft-light',
          x: 0,
          y: 0,
          width: project.width,
          height: project.height,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          zIndex: 1,
          points: [
            {
              id: generateId('zone'),
              label: dict.zones.positions['top-left'],
              presetPosition: 'top-left',
              nx: 0.12,
              ny: 0.12,
              radius: 0.68,
              color: result.cornerColors.topLeft,
              intensity: 0.35,
              temperature: 12,
              enabled: true,
            },
            {
              id: generateId('zone'),
              label: dict.zones.positions['bottom-right'],
              presetPosition: 'bottom-right',
              nx: 0.88,
              ny: 0.88,
              radius: 0.68,
              color: result.cornerColors.bottomRight,
              intensity: 0.3,
              temperature: -12,
              enabled: true,
            },
          ],
        };

        let objIdx = 0;
        let panelIdx = 0;
        const liftedLayers: ImageLayer[] = [];

        for (const el of result.elements) {
          const elAssetId = generateId('asset');
          await saveAssetToDb({
            id: elAssetId,
            projectId: project.id,
            mimeType: 'image/png',
            width: el.bounds.width,
            height: el.bounds.height,
            blob: el.blob,
            createdAt: now,
          });

          const name =
            el.kind === 'panel'
              ? `${dict.layers.defaultNames.autoPanel} ${++panelIdx}`
              : `${dict.layers.defaultNames.autoObject} ${++objIdx}`;

          liftedLayers.push({
            id: generateId('layer'),
            name,
            type: 'image',
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: 'source-over',
            x: Math.round(el.bounds.x * scaleToCanvasX),
            y: Math.round(el.bounds.y * scaleToCanvasY),
            width: Math.max(16, Math.round(el.bounds.width * scaleToCanvasX)),
            height: Math.max(16, Math.round(el.bounds.height * scaleToCanvasY)),
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            zIndex: 2 + liftedLayers.length,
            assetId: elAssetId,
            naturalWidth: el.bounds.width,
            naturalHeight: el.bounds.height,
            adjustments: createDefaultAdjustments(),
          });
        }

        // Convert every recognized OCR text line into a TRUE native editable TextLayer!
        const recognizedTextLayers: TextLayer[] = result.textBlocks.map((tb, idx) => {
          const fontSize = Math.max(12, Math.min(220, Math.round(tb.fontSize * scaleToCanvasY)));
          const bx = Math.round(tb.bounds.x * scaleToCanvasX);
          const by = Math.round(Math.max(0, tb.bounds.y * scaleToCanvasY - fontSize * 0.14));
          const bw = Math.max(100, Math.round(tb.bounds.width * scaleToCanvasX * 1.14));
          const bh = Math.max(42, Math.round(tb.bounds.height * scaleToCanvasY * 1.28));
          return {
            id: generateId('layer'),
            name: tb.text.slice(0, 26),
            type: 'text',
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: 'source-over',
            x: bx,
            y: by,
            width: bw,
            height: bh,
            rotation: 0,
            scaleX: 1,
            scaleY: 1,
            zIndex: 20 + idx,
            text: tb.text,
            fontFamily: tb.fontFamily,
            fontSize,
            fontWeight: tb.fontWeight,
            fontStyle: 'normal',
            fill: tb.fill,
            align: tb.align,
            letterSpacing: 0,
            lineHeight: 1.5,
            strokeColor: '#000000',
            strokeWidth: 0,
            shadowEnabled: false,
            shadowColor: 'rgba(0,0,0,0.45)',
            shadowBlur: 8,
            shadowOffsetX: 0,
            shadowOffsetY: 2,
            badgeEnabled: false,
            badgeColor: '#000000',
            badgeOpacity: 0.75,
            badgePaddingX: 16,
            badgePaddingY: 8,
            badgeRadius: 12,
          };
        });

        const nextLayers = normalizeZIndices([
          cleanBgLayer,
          zoneLayer,
          ...liftedLayers,
          ...recognizedTextLayers,
        ]);

        get().mutateActiveProject(
          (p) => ({
            ...p,
            sourceAssetId: p.sourceAssetId || sourceAssetId,
            layers: nextLayers,
          }),
          { recordHistory: true, immediateSave: true }
        );

        const defaultSelect =
          recognizedTextLayers[0]?.id ??
          liftedLayers[liftedLayers.length - 1]?.id ??
          cleanBgLayer.id;

        set((s) => ({
          selectedLayerId: defaultSelect,
          inspectorTab: recognizedTextLayers.length > 0 ? 'typography' : 'layout',
          toolMode: 'select',
          mobileSheet: null,
          assetVersion: s.assetVersion + 1,
          aiProgress: { open: true, mode: 'local', step: 'done' },
        }));

        const totalCreated = liftedLayers.length + recognizedTextLayers.length;
        get().pushToast(
          `${dict.toast.localDecomposeDone} (${liftedLayers.length} ${dict.layers.types.image} • ${recognizedTextLayers.length} ${dict.layers.types.text})`,
          'success'
        );

        if (totalCreated > 0) {
          setTimeout(() => {
            if (get().aiProgress.step === 'done' && get().aiProgress.mode === 'local') {
              get().closeAiProgress();
            }
          }, 900);
        }
      } catch {
        set({ aiProgress: { open: false, mode: 'local', step: 'done' } });
        get().pushToast(dict.toast.localDecomposeEmpty, 'error');
      }
    },

    runAiAutoDecompose: async () => {
      const project = get().activeProject;
      if (!project) return;
      const { settings } = get();
      const dict = getDict(settings.language);

      const baseLayer = project.layers.find(
        (l): l is ImageLayer => l.type === 'background' || l.type === 'image'
      );
      if (!baseLayer) {
        get().pushToast(dict.errors.noSourceImage, 'warning');
        return;
      }

      const assetRecord = await getAssetFromDb(baseLayer.assetId);
      if (!assetRecord) {
        get().pushToast(dict.errors.noSourceImage, 'warning');
        return;
      }

      set({ aiProgress: { open: true, mode: 'ai', step: 'analyze' } });

      try {
        const dataUrl = await blobToDataUrl(assetRecord.blob);
        const mimeType = assetRecord.mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png';
        const isStaticMode = process.env.NEXT_PUBLIC_STATIC_MODE === 'true';
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (settings.geminiApiKey.trim()) {
          headers['x-ai-api-key'] = settings.geminiApiKey.trim();
        }

        // Step 1: Analyze structure + Thai/EN OCR
        let analysis: AnalyzeResponse;
        if (isStaticMode) {
          const clientKey = settings.geminiApiKey.trim();
          if (!clientKey) {
            set({
              aiProgress: {
                open: true,
                step: 'error',
                errorMessage: dict.ai.noApiKeyNotice,
              },
            });
            return;
          }
          analysis = await getAIProvider().analyzeImage({
            apiKey: clientKey,
            imageBase64: dataUrl,
            mimeType,
            width: project.width,
            height: project.height,
            model: settings.geminiVisionModel,
          });
        } else {
          const analyzeRes = await fetch('/api/ai/analyze', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              imageBase64: dataUrl,
              mimeType,
              width: project.width,
              height: project.height,
              model: settings.geminiVisionModel,
            }),
          });

          if (!analyzeRes.ok) {
            const errJson = (await analyzeRes.json().catch(() => ({}))) as {
              messageTh?: string;
              messageEn?: string;
            };
            const msg =
              settings.language === 'th'
                ? errJson.messageTh || dict.ai.progress.fallbackDesc
                : errJson.messageEn || dict.ai.progress.fallbackDesc;
            set({ aiProgress: { open: true, step: 'error', errorMessage: msg } });
            return;
          }

          const rawAnalysis: unknown = await analyzeRes.json();
          const parsedAnalysis = AnalyzeResponseSchema.safeParse(rawAnalysis);
          if (!parsedAnalysis.success) {
            set({
              aiProgress: {
                open: true,
                step: 'error',
                errorMessage: dict.ai.progress.fallbackDesc,
              },
            });
            return;
          }
          analysis = parsedAnalysis.data;
        }

        // Step 2: Clean Background & Text Removal (AI Inpaint with graceful local patch fallback)
        set({ aiProgress: { open: true, step: 'inpaint' } });
        const sourceImg = await loadImageFromBlob(assetRecord.blob);
        let cleanBgBlob: Blob = assetRecord.blob;

        if (analysis.textElements.length > 0) {
          let aiInpaintSucceeded = false;
          try {
            if (isStaticMode && settings.geminiApiKey.trim()) {
              const editResult = await getAIProvider().inpaintImage({
                apiKey: settings.geminiApiKey.trim(),
                imageBase64: dataUrl,
                mimeType,
                regions: analysis.textElements.map((te) => ({
                  bbox: te.bbox,
                  kind: 'text',
                  label: te.text,
                })),
                model: settings.geminiImageModel,
              });
              cleanBgBlob = await dataUrlToBlob(
                `data:${editResult.mimeType};base64,${editResult.imageBase64}`
              );
              aiInpaintSucceeded = true;
            } else {
              const inpaintRes = await fetch('/api/ai/inpaint', {
                method: 'POST',
                headers,
                body: JSON.stringify({
                  imageBase64: dataUrl,
                  mimeType,
                  regions: analysis.textElements.map((te) => ({
                    bbox: te.bbox,
                    kind: 'text',
                    label: te.text,
                  })),
                  model: settings.geminiImageModel,
                }),
              });

              if (inpaintRes.ok) {
                const rawEdit: unknown = await inpaintRes.json();
                const validEdit = ImageEditResponseSchema.safeParse(rawEdit);
                if (validEdit.success) {
                  cleanBgBlob = await dataUrlToBlob(
                    `data:${validEdit.data.mimeType};base64,${validEdit.data.imageBase64}`
                  );
                  aiInpaintSucceeded = true;
                }
              }
            }
          } catch {
            aiInpaintSucceeded = false;
          }

          if (!aiInpaintSucceeded) {
            // Seamless local edge-sampled fallback so user still gets a clean base background!
            const textRects = analysis.textElements.map((te) => {
              const [ymin, xmin, ymax, xmax] = te.bbox;
              return {
                x: (xmin / 1000) * sourceImg.naturalWidth,
                y: (ymin / 1000) * sourceImg.naturalHeight,
                width: Math.max(8, ((xmax - xmin) / 1000) * sourceImg.naturalWidth),
                height: Math.max(8, ((ymax - ymin) / 1000) * sourceImg.naturalHeight),
              };
            });
            const localPatch = await patchRegionsOnImage(sourceImg, textRects);
            cleanBgBlob = localPatch.patchedBlob;
          }
        }

        // Step 3: Assemble Layer Stack (Background -> Color Zone -> Visual Objects -> Native Text)
        set({ aiProgress: { open: true, step: 'assemble' } });

        const cleanBgAssetId = generateId('asset');
        await saveAssetToDb({
          id: cleanBgAssetId,
          projectId: project.id,
          mimeType: 'image/png',
          width: project.width,
          height: project.height,
          blob: cleanBgBlob,
          createdAt: Date.now(),
        });

        const cleanBgImg = await loadImageFromBlob(cleanBgBlob);
        const extractedObjectLayers: ImageLayer[] = [];
        let workingBaseForObjects = cleanBgImg;
        let finalBgAssetId = cleanBgAssetId;

        for (const ve of analysis.visualElements.slice(0, 4)) {
          const [ymin, xmin, ymax, xmax] = ve.bbox;
          const bwRatio = (xmax - xmin) / 1000;
          const bhRatio = (ymax - ymin) / 1000;
          // Skip full-frame boxes that are really just the background
          if (bwRatio > 0.9 && bhRatio > 0.9) continue;
          if (bwRatio < 0.05 || bhRatio < 0.05) continue;

          const ex = await extractRegionFromImage(workingBaseForObjects, {
            mode: 'rect',
            x: (xmin / 1000) * workingBaseForObjects.naturalWidth,
            y: (ymin / 1000) * workingBaseForObjects.naturalHeight,
            width: bwRatio * workingBaseForObjects.naturalWidth,
            height: bhRatio * workingBaseForObjects.naturalHeight,
            feather: 4,
          });

          if (ex) {
            const objAssetId = generateId('asset');
            const nextBgId = generateId('asset');
            await Promise.all([
              saveAssetToDb({
                id: objAssetId,
                projectId: project.id,
                mimeType: 'image/png',
                width: ex.bounds.width,
                height: ex.bounds.height,
                blob: ex.extractedBlob,
                createdAt: Date.now(),
              }),
              saveAssetToDb({
                id: nextBgId,
                projectId: project.id,
                mimeType: 'image/png',
                width: workingBaseForObjects.naturalWidth,
                height: workingBaseForObjects.naturalHeight,
                blob: ex.patchedBaseBlob,
                createdAt: Date.now(),
              }),
            ]);

            workingBaseForObjects = await loadImageFromBlob(ex.patchedBaseBlob);
            finalBgAssetId = nextBgId;

            extractedObjectLayers.push({
              id: generateId('layer'),
              name: settings.language === 'th' ? ve.labelTh : ve.labelEn,
              type: 'image',
              visible: true,
              locked: false,
              opacity: 1,
              blendMode: 'source-over',
              x: Math.round((xmin / 1000) * project.width),
              y: Math.round((ymin / 1000) * project.height),
              width: Math.max(16, Math.round(bwRatio * project.width)),
              height: Math.max(16, Math.round(bhRatio * project.height)),
              rotation: 0,
              scaleX: 1,
              scaleY: 1,
              zIndex: ve.zOrder,
              assetId: objAssetId,
              naturalWidth: ex.bounds.width,
              naturalHeight: ex.bounds.height,
              adjustments: createDefaultAdjustments(),
            });
          }
        }

        const newBgLayer: ImageLayer = {
          ...baseLayer,
          assetId: finalBgAssetId,
          zIndex: 0,
        };

        const zoneLayer: ColorZoneLayer = {
          id: generateId('layer'),
          name: dict.layers.defaultNames.colorZone,
          type: 'color-zone',
          visible: true,
          locked: false,
          opacity: 0.7,
          blendMode: 'soft-light',
          x: 0,
          y: 0,
          width: project.width,
          height: project.height,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          zIndex: 1,
          points: [
            {
              id: generateId('zone'),
              label: dict.zones.positions['top-left'],
              presetPosition: 'top-left',
              nx: 0.12,
              ny: 0.12,
              radius: 0.65,
              color: analysis.colorMood.dominantColors[1] || '#F59E0B',
              intensity: 0.25,
              temperature: analysis.colorMood.temperature === 'warm' ? 20 : analysis.colorMood.temperature === 'cool' ? -20 : 0,
              enabled: true,
            },
          ],
        };

        const textLayers: TextLayer[] = analysis.textElements.map((te, idx) => {
          const [ymin, xmin, ymax, xmax] = te.bbox;
          const bx = Math.round((xmin / 1000) * project.width);
          const by = Math.round((ymin / 1000) * project.height);
          const bw = Math.max(80, Math.round(((xmax - xmin) / 1000) * project.width));
          const bh = Math.max(40, Math.round(((ymax - ymin) / 1000) * project.height));
          return {
            id: generateId('layer'),
            name: te.text.slice(0, 26),
            type: 'text',
            visible: true,
            locked: false,
            opacity: 1,
            blendMode: 'source-over',
            x: bx,
            y: by,
            width: bw,
            height: bh,
            rotation: te.rotation || 0,
            scaleX: 1,
            scaleY: 1,
            zIndex: 10 + idx,
            text: te.text,
            fontFamily: mapStyleCategoryToFont(te.styleCategory),
            fontSize: Math.max(14, Math.min(240, Math.round(te.fontSize))),
            fontWeight: te.fontWeight,
            fontStyle: 'normal',
            fill: te.color,
            align: te.align,
            letterSpacing: 0,
            lineHeight: 1.5,
            strokeColor: '#000000',
            strokeWidth: 0,
            shadowEnabled: false,
            shadowColor: 'rgba(0,0,0,0.45)',
            shadowBlur: 8,
            shadowOffsetX: 0,
            shadowOffsetY: 2,
            badgeEnabled: false,
            badgeColor: '#000000',
            badgeOpacity: 0.75,
            badgePaddingX: 16,
            badgePaddingY: 8,
            badgeRadius: 14,
          };
        });

        const assembledLayers = normalizeZIndices([
          newBgLayer,
          zoneLayer,
          ...extractedObjectLayers,
          ...textLayers,
        ]);

        get().mutateActiveProject(
          (p) => ({
            ...p,
            layers: assembledLayers,
          }),
          { recordHistory: true, immediateSave: true }
        );

        set((s) => ({
          selectedLayerId: textLayers[0]?.id ?? extractedObjectLayers[0]?.id ?? newBgLayer.id,
          assetVersion: s.assetVersion + 1,
          aiProgress: { open: true, step: 'done' },
        }));

        get().pushToast(dict.toast.aiDecomposeDone, 'success');
        setTimeout(() => {
          if (get().aiProgress.step === 'done') {
            get().closeAiProgress();
          }
        }, 1400);
      } catch {
        set({
          aiProgress: {
            open: true,
            step: 'error',
            errorMessage: dict.ai.progress.fallbackDesc,
          },
        });
      }
    },

    runAiRestyleSelectedLayer: async (prompt, preserveGeometry) => {
      const project = get().activeProject;
      if (!project) return;
      const { settings, selectedLayerId } = get();
      const dict = getDict(settings.language);

      const selected = project.layers.find((l) => l.id === selectedLayerId);
      const targetLayer =
        selected && (selected.type === 'image' || selected.type === 'background')
          ? selected
          : project.layers.find(
              (l): l is ImageLayer => l.type === 'background' || l.type === 'image'
            );

      if (!targetLayer) {
        get().pushToast(dict.errors.noSourceImage, 'warning');
        return;
      }

      const assetRecord = await getAssetFromDb(targetLayer.assetId);
      if (!assetRecord) {
        get().pushToast(dict.errors.noSourceImage, 'warning');
        return;
      }

      set({ aiProgress: { open: true, mode: 'ai', step: 'restyle' } });

      try {
        const dataUrl = await blobToDataUrl(assetRecord.blob);
        const mimeType = assetRecord.mimeType === 'image/jpeg' ? 'image/jpeg' : 'image/png';
        const isStaticMode = process.env.NEXT_PUBLIC_STATIC_MODE === 'true';

        let restyledData: { imageBase64: string; mimeType: string };
        if (isStaticMode) {
          const clientKey = settings.geminiApiKey.trim();
          if (!clientKey) {
            set({
              aiProgress: {
                open: true,
                step: 'error',
                errorMessage: dict.ai.noApiKeyNotice,
              },
            });
            return;
          }
          restyledData = await getAIProvider().restyleImage({
            apiKey: clientKey,
            imageBase64: dataUrl,
            mimeType,
            prompt: prompt.trim(),
            preserveGeometry,
            model: settings.geminiImageModel,
          });
        } else {
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (settings.geminiApiKey.trim()) {
            headers['x-ai-api-key'] = settings.geminiApiKey.trim();
          }

          const res = await fetch('/api/ai/restyle', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              imageBase64: dataUrl,
              mimeType,
              prompt: prompt.trim(),
              preserveGeometry,
              model: settings.geminiImageModel,
            }),
          });

          if (!res.ok) {
            const errJson = (await res.json().catch(() => ({}))) as {
              messageTh?: string;
              messageEn?: string;
            };
            const msg =
              settings.language === 'th'
                ? errJson.messageTh || dict.ai.progress.fallbackDesc
                : errJson.messageEn || dict.ai.progress.fallbackDesc;
            set({ aiProgress: { open: true, step: 'error', errorMessage: msg } });
            return;
          }

          const raw: unknown = await res.json();
          const valid = ImageEditResponseSchema.safeParse(raw);
          if (!valid.success) {
            set({
              aiProgress: { open: true, step: 'error', errorMessage: dict.ai.progress.fallbackDesc },
            });
            return;
          }
          restyledData = valid.data;
        }

        const restyledBlob = await dataUrlToBlob(
          `data:${restyledData.mimeType};base64,${restyledData.imageBase64}`
        );
        const nextAssetId = generateId('asset');
        await saveAssetToDb({
          id: nextAssetId,
          projectId: project.id,
          mimeType: restyledData.mimeType,
          width: targetLayer.naturalWidth,
          height: targetLayer.naturalHeight,
          blob: restyledBlob,
          createdAt: Date.now(),
        });

        get().mutateActiveProject(
          (p) => ({
            ...p,
            layers: p.layers.map((l) =>
              l.id === targetLayer.id && (l.type === 'background' || l.type === 'image')
                ? { ...l, assetId: nextAssetId }
                : l
            ),
          }),
          { recordHistory: true, immediateSave: true }
        );

        set((s) => ({
          assetVersion: s.assetVersion + 1,
          aiProgress: { open: true, step: 'done' },
        }));
        get().pushToast(dict.toast.aiRestyleDone, 'success');
        setTimeout(() => {
          if (get().aiProgress.step === 'done') {
            get().closeAiProgress();
          }
        }, 1200);
      } catch {
        set({
          aiProgress: {
            open: true,
            step: 'error',
            errorMessage: dict.ai.progress.fallbackDesc,
          },
        });
      }
    },
  };
});
