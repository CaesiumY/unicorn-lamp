import { readLight, type Light } from '../light/light.ts';
import { readStored } from './stored.ts';

const KEY = 'last-light';

/** 마지막에 켠 조명. 없으면 null */
export const loadLastLight = () => readLight(readStored(KEY));

export function saveLastLight(light: Light | null) {
  localStorage.setItem(KEY, JSON.stringify(light));
}
