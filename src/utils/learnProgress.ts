import { LearnLevel, LearnProgressState } from '../types/learn';

export const LEARN_PROGRESS_KEY = 'tricard_v4_learn_progress';

export function createEmptyProgress(): LearnProgressState {
  return {
    version: 1,
    completedIds: [],
    lastLevelId: null,
  };
}

export function isLevelUnlocked(
  levelIndex: number,
  completedIds: ReadonlySet<string>,
  levels: readonly LearnLevel[]
): boolean {
  if (levelIndex <= 0) return true;
  if (levelIndex >= levels.length) return false;
  const prev = levels[levelIndex - 1];
  return prev !== undefined && completedIds.has(prev.id);
}

export function getHighestUnlockedIndex(
  progress: LearnProgressState,
  levels: readonly LearnLevel[]
): number {
  const done = new Set(progress.completedIds);
  let highest = 0;
  for (let i = 0; i < levels.length; i++) {
    if (isLevelUnlocked(i, done, levels)) highest = i;
    else break;
  }
  return highest;
}

export function markLevelComplete(
  progress: LearnProgressState,
  levelId: string
): LearnProgressState {
  if (progress.completedIds.includes(levelId)) {
    return { ...progress, lastLevelId: levelId };
  }
  return {
    version: 1,
    completedIds: [...progress.completedIds, levelId],
    lastLevelId: levelId,
  };
}

/** Validate untrusted JSON from localStorage before trusting any IDs or shapes */
export function parseLearnProgress(
  raw: string | null,
  validLevelIds: ReadonlySet<string>
): LearnProgressState {
  if (!raw) return createEmptyProgress();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return createEmptyProgress();
    const obj = parsed as Record<string, unknown>;
    if (obj.version !== 1 || !Array.isArray(obj.completedIds)) {
      return createEmptyProgress();
    }
    const seen = new Set<string>();
    const completedIds: string[] = [];
    for (const item of obj.completedIds) {
      if (typeof item === 'string' && validLevelIds.has(item) && !seen.has(item)) {
        seen.add(item);
        completedIds.push(item);
      }
    }
    const lastLevelId =
      typeof obj.lastLevelId === 'string' && validLevelIds.has(obj.lastLevelId)
        ? obj.lastLevelId
        : null;
    return { version: 1, completedIds, lastLevelId };
  } catch {
    return createEmptyProgress();
  }
}

export function loadLearnProgress(validLevelIds: ReadonlySet<string>): LearnProgressState {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return createEmptyProgress();
    return parseLearnProgress(window.localStorage.getItem(LEARN_PROGRESS_KEY), validLevelIds);
  } catch {
    return createEmptyProgress();
  }
}

export function saveLearnProgress(progress: LearnProgressState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(LEARN_PROGRESS_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}
