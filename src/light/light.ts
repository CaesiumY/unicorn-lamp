import type { Command } from '../device/queue.ts';

const EFFECTS = { 솔리드: 1, 브리딩: 2, 플로우: 5 };

export type Effect = keyof typeof EFFECTS;

export type Light = {
  name: string;
  /** 화면에 보이는 색, #RRGGBB */
  color: string;
  effect: Effect;
  bright: number;
  speed: number;
  direction: 0 | 1;
};

// 실물에서 확인한 속도와 방향.
const basic = (name: string, color: string, effect: Effect): Light =>
  ({ name, color, effect, bright: 80, speed: 88, direction: 0 });

/** 기본 조명 */
export const BASIC_LIGHTS = [
  basic('블루 브리딩', '#2B5BFF', '브리딩'),
  basic('화이트 솔리드', '#FFFFFF', '솔리드'),
  basic('레드 플로우', '#FF2338', '플로우'),
];

export function lightCommand({ color, effect, bright, speed, direction }: Light): Command {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return [0x55, 0xaa, 0x02, 0x0b, 0x01, EFFECTS[effect], g, r, b, 0, 0, 0, bright, speed, direction, 0, 0];
}
