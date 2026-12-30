import { CircuitComponent, CircuitProject, CircuitWire } from '../types/circuit';
import { DEFAULT_ARDUINO_CODE } from '../sim/arduino';

export const CURRENT_PROJECT_KEY = 'tricard_v4_project';
export const SAVED_PROJECTS_KEY = 'tricard_v4_saved_projects';

const MAX_SAVED_PROJECTS = 30;

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getBrowserStorage(): StorageLike | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

/** Validate and clean an untrusted project object, dropping malformed entries and dangling wires */
export function sanitizeProject(raw: unknown): CircuitProject | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.components) || !Array.isArray(obj.wires)) return null;

  const components: CircuitComponent[] = [];
  const compIds = new Set<string>();
  for (const item of obj.components) {
    if (!item || typeof item !== 'object') continue;
    const c = item as Record<string, unknown>;
    if (typeof c.id !== 'string' || !c.id || typeof c.type !== 'string' || !c.type) continue;
    if (compIds.has(c.id)) continue;
    compIds.add(c.id);
    components.push({
      id: c.id,
      type: c.type,
      label: typeof c.label === 'string' && c.label.trim() ? c.label : c.type,
      x: typeof c.x === 'number' && Number.isFinite(c.x) ? c.x : 0,
      y: typeof c.y === 'number' && Number.isFinite(c.y) ? c.y : 0,
      rotation: typeof c.rotation === 'number' && Number.isFinite(c.rotation) ? c.rotation : 0,
      showLabel: typeof c.showLabel === 'boolean' ? c.showLabel : undefined,
      locked: typeof c.locked === 'boolean' ? c.locked : undefined,
      props: c.props && typeof c.props === 'object' ? (c.props as CircuitComponent['props']) : {},
      runtime: c.runtime && typeof c.runtime === 'object' ? (c.runtime as CircuitComponent['runtime']) : undefined,
    });
  }

  const wires: CircuitWire[] = [];
  for (const item of obj.wires) {
    if (!item || typeof item !== 'object') continue;
    const w = item as Record<string, unknown>;
    const from = w.from as Record<string, unknown> | undefined;
    const to = w.to as Record<string, unknown> | undefined;
    if (typeof w.id !== 'string' || !w.id || !from || !to) continue;
    if (typeof from.compId !== 'string' || typeof from.pinId !== 'string') continue;
    if (typeof to.compId !== 'string' || typeof to.pinId !== 'string') continue;
    if (!compIds.has(from.compId) || !compIds.has(to.compId)) continue;
    const bends = Array.isArray(w.bends)
      ? (w.bends.filter(
          (b): b is [number, number] =>
            Array.isArray(b) &&
            b.length === 2 &&
            typeof b[0] === 'number' &&
            Number.isFinite(b[0]) &&
            typeof b[1] === 'number' &&
            Number.isFinite(b[1])
        ) as [number, number][])
      : [];
    wires.push({
      id: w.id,
      from: { compId: from.compId, pinId: from.pinId },
      to: { compId: to.compId, pinId: to.pinId },
      color: typeof w.color === 'string' && w.color ? w.color : '#b78aff',
      thickness: typeof w.thickness === 'number' && Number.isFinite(w.thickness) ? w.thickness : 2,
      bends,
      autoRoute: typeof w.autoRoute === 'boolean' ? w.autoRoute : undefined,
      flipBend: typeof w.flipBend === 'boolean' ? w.flipBend : undefined,
      reverseArrow: typeof w.reverseArrow === 'boolean' ? w.reverseArrow : undefined,
      straight: typeof w.straight === 'boolean' ? w.straight : undefined,
    });
  }

  const envObj = obj.environment && typeof obj.environment === 'object' ? (obj.environment as Record<string, unknown>) : {};
  return {
    version: 4,
    id: typeof obj.id === 'string' && obj.id ? obj.id : `proj_${Date.now()}`,
    name: typeof obj.name === 'string' && obj.name.trim() ? obj.name : 'Untitled',
    description: typeof obj.description === 'string' ? obj.description : undefined,
    components,
    wires,
    annotations: Array.isArray(obj.annotations) ? (obj.annotations as CircuitProject['annotations']) : [],
    environment: {
      temperatureC: typeof envObj.temperatureC === 'number' && Number.isFinite(envObj.temperatureC) ? envObj.temperatureC : 25,
      lightLux: typeof envObj.lightLux === 'number' && Number.isFinite(envObj.lightLux) ? envObj.lightLux : 100,
    },
    arduinoCode: typeof obj.arduinoCode === 'string' ? obj.arduinoCode : DEFAULT_ARDUINO_CODE,
    scopeChannels: Array.isArray(obj.scopeChannels) ? (obj.scopeChannels as CircuitProject['scopeChannels']) : [],
    updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now(),
  };
}

export function parseProjectJson(raw: string | null): CircuitProject | null {
  if (!raw) return null;
  try {
    return sanitizeProject(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function parseSavedProjects(raw: string | null): CircuitProject[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const out: CircuitProject[] = [];
    for (const item of parsed) {
      const p = sanitizeProject(item);
      if (p && !seen.has(p.id)) {
        seen.add(p.id);
        out.push(p);
      }
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return [];
  }
}

export function saveCurrentProject(project: CircuitProject, storage: StorageLike | null = getBrowserStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(CURRENT_PROJECT_KEY, JSON.stringify({ ...project, updatedAt: Date.now() }));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

export function loadCurrentProject(storage: StorageLike | null = getBrowserStorage()): CircuitProject | null {
  if (!storage) return null;
  try {
    return parseProjectJson(storage.getItem(CURRENT_PROJECT_KEY));
  } catch {
    return null;
  }
}

export function listSavedProjects(storage: StorageLike | null = getBrowserStorage()): CircuitProject[] {
  if (!storage) return [];
  try {
    return parseSavedProjects(storage.getItem(SAVED_PROJECTS_KEY));
  } catch {
    return [];
  }
}

export function saveProjectToLibrary(
  project: CircuitProject,
  storage: StorageLike | null = getBrowserStorage()
): CircuitProject[] {
  const stamped: CircuitProject = { ...project, updatedAt: Date.now() };
  const existing = listSavedProjects(storage).filter((p) => p.id !== stamped.id);
  const next = [stamped, ...existing].slice(0, MAX_SAVED_PROJECTS);
  if (storage) {
    try {
      storage.setItem(SAVED_PROJECTS_KEY, JSON.stringify(next));
      storage.setItem(CURRENT_PROJECT_KEY, JSON.stringify(stamped));
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  }
  return next;
}

export function deleteSavedProject(
  projectId: string,
  storage: StorageLike | null = getBrowserStorage()
): CircuitProject[] {
  const next = listSavedProjects(storage).filter((p) => p.id !== projectId);
  if (storage) {
    try {
      storage.setItem(SAVED_PROJECTS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota or privacy-mode errors
    }
  }
  return next;
}
