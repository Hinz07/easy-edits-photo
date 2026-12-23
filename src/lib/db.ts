import Dexie, { type Table } from 'dexie';
import type {
  AssetRecord,
  CustomFontRecord,
  Project,
  UserSettings,
} from '@/types/project';

class LayerMorphDatabase extends Dexie {
  projects!: Table<Project, string>;
  assets!: Table<AssetRecord, string>;
  customFonts!: Table<CustomFontRecord, string>;
  settings!: Table<UserSettings, string>;

  constructor() {
    super('LayerMorphStudioDB');
    this.version(1).stores({
      projects: 'id, updatedAt, createdAt',
      assets: 'id, projectId, createdAt',
      customFonts: 'id, familyName, createdAt',
      settings: 'id',
    });
  }
}

export const db = new LayerMorphDatabase();

export const DEFAULT_USER_SETTINGS: UserSettings = {
  id: 'default',
  language: 'th',
  aiProvider: 'gemini',
  geminiApiKey: '',
  geminiVisionModel: 'gemini-2.5-flash',
  geminiImageModel: 'gemini-2.5-flash-image-preview',
  snapEnabled: true,
};

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function loadSettingsFromDb(): Promise<UserSettings> {
  try {
    const existing = await db.settings.get('default');
    if (!existing) {
      await db.settings.put(DEFAULT_USER_SETTINGS);
      return DEFAULT_USER_SETTINGS;
    }
    return { ...DEFAULT_USER_SETTINGS, ...existing };
  } catch {
    return DEFAULT_USER_SETTINGS;
  }
}

export async function saveSettingsToDb(settings: UserSettings): Promise<void> {
  await db.settings.put({ ...settings, id: 'default' });
}

export async function listProjectsFromDb(): Promise<Project[]> {
  return db.projects.orderBy('updatedAt').reverse().toArray();
}

export async function getProjectFromDb(projectId: string): Promise<Project | undefined> {
  return db.projects.get(projectId);
}

export async function saveProjectToDb(project: Project): Promise<void> {
  await db.projects.put(project);
}

export async function saveAssetToDb(asset: AssetRecord): Promise<void> {
  await db.assets.put(asset);
}

export async function getAssetFromDb(assetId: string): Promise<AssetRecord | undefined> {
  return db.assets.get(assetId);
}

export async function getProjectAssetsFromDb(projectId: string): Promise<AssetRecord[]> {
  return db.assets.where('projectId').equals(projectId).toArray();
}

export async function deleteProjectWithAssetsFromDb(projectId: string): Promise<void> {
  await db.transaction('rw', db.projects, db.assets, async () => {
    await db.projects.delete(projectId);
    await db.assets.where('projectId').equals(projectId).delete();
  });
}

export async function duplicateProjectInDb(
  sourceProjectId: string,
  newName: string
): Promise<Project | null> {
  const source = await db.projects.get(sourceProjectId);
  if (!source) return null;

  const newProjectId = generateId('proj');
  const sourceAssets = await getProjectAssetsFromDb(sourceProjectId);
  const assetIdMap = new Map<string, string>();
  const now = Date.now();

  const clonedAssets: AssetRecord[] = sourceAssets.map((a) => {
    const nextAssetId = generateId('asset');
    assetIdMap.set(a.id, nextAssetId);
    return {
      ...a,
      id: nextAssetId,
      projectId: newProjectId,
      createdAt: now,
    };
  });

  const clonedLayers = source.layers.map((layer) => {
    const nextId = generateId('layer');
    if (layer.type === 'background' || layer.type === 'image') {
      return {
        ...layer,
        id: nextId,
        assetId: assetIdMap.get(layer.assetId) ?? layer.assetId,
        adjustments: {
          ...layer.adjustments,
          selectiveSwaps: layer.adjustments.selectiveSwaps.map((s) => ({ ...s })),
        },
      };
    }
    if (layer.type === 'color-zone') {
      return {
        ...layer,
        id: nextId,
        points: layer.points.map((p) => ({ ...p })),
      };
    }
    return { ...layer, id: nextId };
  });

  const clonedProject: Project = {
    ...source,
    id: newProjectId,
    name: newName,
    sourceAssetId: source.sourceAssetId
      ? (assetIdMap.get(source.sourceAssetId) ?? source.sourceAssetId)
      : undefined,
    layers: clonedLayers,
    createdAt: now,
    updatedAt: now,
  };

  await db.transaction('rw', db.projects, db.assets, async () => {
    if (clonedAssets.length > 0) {
      await db.assets.bulkPut(clonedAssets);
    }
    await db.projects.put(clonedProject);
  });

  return clonedProject;
}

export async function saveCustomFontToDb(font: CustomFontRecord): Promise<void> {
  await db.customFonts.put(font);
}

export async function listCustomFontsFromDb(): Promise<CustomFontRecord[]> {
  return db.customFonts.orderBy('createdAt').reverse().toArray();
}

export async function deleteCustomFontFromDb(fontId: string): Promise<void> {
  await db.customFonts.delete(fontId);
}
