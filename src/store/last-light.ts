import type { Light } from '../light/light.ts';

const KEY = 'last-light';

export function loadLastLight(): Light | null {
  return JSON.parse(localStorage.getItem(KEY) ?? 'null');
}

export function saveLastLight(light: Light) {
  localStorage.setItem(KEY, JSON.stringify(light));
}
