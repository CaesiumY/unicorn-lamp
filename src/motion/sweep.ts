import type { Step } from './motion.ts';

const FOOT_TO_HEAD = [6, 1, 5, 2, 4, 3, 8, 7, 16, 12, 9, 14, 10, 15, 11, 13, 17];
const HEAD_TO_FOOT = [...FOOT_TO_HEAD].reverse();
const SWEEP_MS = 2000;

type Sweep = {
  /** LED를 하나씩 바꾸기 전의 바탕 */
  start: () => void;
  change: (led: number) => void;
  end: () => void;
};

/** LED 17개를 2초 동안 순서대로 하나씩 바꾼다. */
export function sweep(direction: 'footToHead' | 'headToFoot', { start, change, end }: Sweep): Step[] {
  const order = direction === 'footToHead' ? FOOT_TO_HEAD : HEAD_TO_FOOT;
  return [
    { at: 0, run: start },
    ...order.map((led, i) => ({ at: (i * SWEEP_MS) / order.length, run: () => change(led) })),
    { at: SWEEP_MS, run: end },
  ];
}
