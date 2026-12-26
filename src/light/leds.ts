import type { Command } from '../device/queue.ts';
import { grb, MIXES, SHOWS, type Light } from './light.ts';

const COUNT = 17;
const SOLID = 1;
// 멈춘 색이라 속도는 상관없지만, 실물에서 확인한 값을 그대로 쓴다.
const SPEED = 100;

export const BLACK = '#000000';

/** 본체에 든 조명은 LED마다의 색을 알 수 없어서, 순서대로 끄고 켤 때 이 색으로 대신한다. */
export function mainColor(light: Light) {
  if (light.kind === '연출') return SHOWS[light.name].color;
  return light.kind === '한 가지 색' ? light.color : MIXES[light.mix].colors[0];
}

/**
 * LED 17개를 한꺼번에 한 색으로 칠한다. 앞의 두 명령은 LED를 따로 바꾸는 상태를 연다.
 * 조명 명령(02)을 보내면 그 상태가 닫혀서, ledCommand를 쓰기 전에 다시 보내야 한다.
 */
export const paintCommands = (color: string, bright: number): Command[] => [
  [0x55, 0xaa, 0x09, 0x01, 0, 0, 0],
  [0x55, 0xaa, 0x0a, 0x01, 1, 0, 0],
  [0x55, 0xaa, 0x08, 0x37, ...Array(COUNT).fill(grb(color)).flat(), SOLID, bright, SPEED, 1, 0, 0],
];

/** LED 하나의 색을 바꾼다. */
export const ledCommand = (led: number, color: string): Command => [0x55, 0xaa, 0x07, 0x05, led, 1, ...grb(color), 0, 0];
