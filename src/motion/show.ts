import { BLACK } from '../light/leds.ts';
import { SHOWS, type ShowName } from '../light/light.ts';
import type { Step } from './motion.ts';

type Change = { at: number; leds: number[]; color: string };

const HEAD = [17];
const NECK = [13];
const SHOULDERS = [15, 11];
const CHEST = [14, 10];
const BELLY = [9];
const FOREARMS = [16, 12];
const WAIST = [8, 7];
const THIGHS = [4, 3];
const KNEES = [5, 2];
const FEET = [6, 1];

/** 줄마다 beat만큼 늦게 시작해, 먼저 via 색으로 바뀌고 한 박자 뒤에 color가 된다. */
const wave = (rows: number[][], { from, beat, via, color }: { from: number; beat: number; via: string; color: string }): Change[] =>
  rows.flatMap((leds, i) => [
    { at: from + i * beat, leds, color: via },
    { at: from + (i + 1) * beat, leds, color },
  ]);

// 한 박자는 그 사이의 LED 명령이 20ms 간격으로 모두 나갈 만큼 길어야 한다.
const CHANGES: Record<ShowName, { first: string; changes: Change[] }> = {
  // 가슴에서 가까운 곳부터 어두운 빨강이 번지고 곧 밝아진다.
  'NT-D': {
    first: BLACK,
    changes: wave(
      [CHEST, [...SHOULDERS, ...NECK, ...BELLY], [...HEAD, ...FOREARMS, ...WAIST], THIGHS, KNEES, FEET],
      { from: 150, beat: 300, via: '#5C0A12', color: SHOWS['NT-D'].color },
    ),
  },
  // 온몸이 붉게 머물다가, 옅은 빛이 발에서 머리로 지나간 자리가 초록이 된다.
  각성: {
    first: '#FF2338',
    changes: wave(
      [FEET, KNEES, THIGHS, WAIST, BELLY, FOREARMS, CHEST, SHOULDERS, NECK, HEAD],
      { from: 700, beat: 200, via: '#D6FFE3', color: SHOWS.각성.color },
    ),
  },
  // 머리가 한 번 깜빡인 뒤, 머리부터 발까지 대기 불이 들어오고 밝아진다.
  '시스템 부트': {
    first: BLACK,
    changes: [
      { at: 150, leds: HEAD, color: '#3A3A44' },
      { at: 350, leds: HEAD, color: BLACK },
      ...wave(
        [HEAD, NECK, SHOULDERS, CHEST, FOREARMS, BELLY, WAIST, THIGHS, KNEES, FEET],
        { from: 500, beat: 160, via: '#3A3A44', color: SHOWS['시스템 부트'].color },
      ),
    ],
  },
};

type Stage = {
  /** 17개를 모두 처음 색으로 */
  start: (color: string) => void;
  change: (led: number, color: string) => void;
  end: () => void;
};

/** 연출 하나의 걸음. 마지막 걸음은 SHOWS의 lasts에 있다. */
export function show(name: ShowName, { start, change, end }: Stage): Step[] {
  const { first, changes } = CHANGES[name];
  return [
    { at: 0, run: () => start(first) },
    ...changes.toSorted((a, b) => a.at - b.at)
      .map(({ at, leds, color }) => ({ at, run: () => leds.forEach((led) => change(led, color)) })),
    { at: SHOWS[name].lasts, run: end },
  ];
}
