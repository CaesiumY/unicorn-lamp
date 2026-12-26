import { readLight, type SavedLight } from '../light/light.ts';
import { readStored } from './stored.ts';

const KEY = 'saved-lights';

const isSaved = (light: ReturnType<typeof readLight>): light is SavedLight => light?.id !== undefined;

/** 내 조명을 저장한 순서대로 읽는다. 읽을 수 없는 것은 건너뛴다. */
export function loadSavedLights(): SavedLight[] {
  const stored = readStored(KEY);
  return Array.isArray(stored) ? stored.map(readLight).filter(isSaved) : [];
}

export function storeSavedLights(lights: SavedLight[]) {
  localStorage.setItem(KEY, JSON.stringify(lights));
}
