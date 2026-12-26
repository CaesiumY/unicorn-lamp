import { readLight, type Light } from '../light/light.ts';
import { readStored } from './stored.ts';

const KEY = 'last-light';
const APART_KEY = 'last-light-apart';

/** 마지막에 켠 조명과, 그것을 한쪽에만 켰을 때 다른 쪽에 켜져 있던 조명. */
type LastLight = { light: Light | null; apart: Light | null };

export const loadLastLight = (): LastLight =>
  ({ light: readLight(readStored(KEY)), apart: readLight(readStored(APART_KEY)) });

export function saveLastLight({ light, apart }: LastLight) {
  localStorage.setItem(KEY, JSON.stringify(light));
  localStorage.setItem(APART_KEY, JSON.stringify(apart));
}
