const KEY = 'power';

export const loadPower = () => localStorage.getItem(KEY) !== 'off';

export function savePower(on: boolean) {
  localStorage.setItem(KEY, on ? 'on' : 'off');
}
