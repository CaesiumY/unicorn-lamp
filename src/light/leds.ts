import type { Command } from '../device/queue.ts';
import { grb, MIXES, SHOWS, type Light } from './light.ts';

/** 기기에 든 조명은 LED마다의 색을 알 수 없어서, 순서대로 끄고 켤 때 이 색으로 대신한다. */
export function mainColor(light: Light) {
  if (light.kind === '연출') return SHOWS[light.name].color;
  return light.kind === '한 가지 색' ? light.color : MIXES[light.mix].colors[0];
}

/** LED 하나의 색을 바꾼다. */
export const ledCommand = (led: number, color: string): Command => [0x55, 0xaa, 0x07, 0x05, led, 1, ...grb(color), 0, 0];
