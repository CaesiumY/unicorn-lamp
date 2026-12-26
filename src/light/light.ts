import type { Command } from '../device/queue.ts';

const EFFECTS = { 솔리드: 1, 브리딩: 2, 스트로브: 3, 코멧: 4, 플로우: 5, 스택: 6, 마퀴: 7, 체이스: 8, 커튼: 9 };

/** 라이즈는 본체에 들어 있는 "점점 켜지는" 조명이고, 아래 네 색에만 있다. */
export type Effect = keyof typeof EFFECTS | '라이즈';

/** 조명을 만들 때 고를 수 있는 효과. */
export const EFFECT_NAMES = Object.keys(EFFECTS) as (keyof typeof EFFECTS)[];

export const COLORS = {
  화이트: '#FFFFFF', '웜 화이트': '#FFD9A8', 레드: '#FF2338', 오렌지: '#FF7A1A', 옐로: '#FFD02B',
  라임: '#9BEB34', 그린: '#2BD964', 민트: '#2EE6A6', 시안: '#25C4F5', 블루: '#2B5BFF',
  바이올렛: '#A44BFF', 마젠타: '#F03BE0', 핑크: '#FF6FA8',
};

const RISES: Record<string, number> = {
  [COLORS.레드]: 201, [COLORS.그린]: 202, [COLORS.블루]: 204, [COLORS.옐로]: 205,
};

/** 점점 켜지는 조명으로 켤 수 있는 색인지. */
export const canRise = (color: string) => color in RISES;

const ALL = ['#FF2338', '#FFB300', '#2BD964', '#19C8F0', '#2B5BFF', '#B13BFF'];
const RGB = ['#FF2338', '#2BD964', '#2B5BFF'];
const VIOLET = ['#A44BFF', '#2B5BFF', '#FF6FA8'];
const GOLD = ['#FFD02B', '#25C4F5', '#A44BFF'];

/** 본체에 들어 있는 여러 색 조명의 번호와 화면에 보일 색. 6번은 매우 빠르게 깜빡여서 넣지 않는다. */
export const MIXES = {
  1: { name: '레인보우 페이드', colors: ALL },
  2: { name: '레인보우 시머', colors: ALL },
  3: { name: '레인보우 스트로브', colors: ALL },
  4: { name: '레인보우 점프', colors: ALL },
  5: { name: '레인보우 스파클', colors: ALL },
  7: { name: '트라이컬러 체이스', colors: RGB },
  8: { name: '트라이컬러 퍼플', colors: VIOLET },
  9: { name: '트라이컬러 옐로', colors: GOLD },
  10: { name: '트라이컬러 페이드', colors: RGB },
  11: { name: '트라이컬러 크로스', colors: VIOLET },
  12: { name: '트라이컬러 스트로브', colors: RGB },
  13: { name: '트라이컬러 플래시', colors: VIOLET },
  14: { name: '트라이컬러 레드', colors: RGB },
  15: { name: '트라이컬러 시안', colors: GOLD },
  203: { name: '투톤', colors: ['#FF2338', '#2BD964'] },
  206: { name: '일렉트로', colors: ALL },
};

export type Mix = keyof typeof MIXES;

/** 연출의 마지막 색과 걸리는 시간(ms). 끝나면 17개가 모두 이 색으로 남는다. */
export const SHOWS = {
  'NT-D': { color: '#FF2338', lasts: 2400 },
  각성: { color: '#2BD964', lasts: 3000 },
  '시스템 부트': { color: '#FFFFFF', lasts: 2400 },
};

export type ShowName = keyof typeof SHOWS;

type Common = { name: string; speed: number; direction: 0 | 1 };
type OneColor = Common & {
  kind: '한 가지 색';
  /** 화면에 보이는 색, #RRGGBB */
  color: string;
  effect: Effect;
};
type ManyColors = Common & { kind: '여러 색'; mix: Mix };
type Show = Common & { kind: '연출'; name: ShowName };

/** 자기 밝기가 없어서, 켜면 지금 밝기를 이어받는다. */
export type BasicLight = OneColor | ManyColors | Show;
export const TARGETS = ['함께', '본체만', '베이스만'] as const;
export type Light = BasicLight & {
  bright: number;
  /** 켤 곳 */
  target: (typeof TARGETS)[number];
  /** 내 조명에만 있다. 이름은 겹칠 수 있어서 이것으로 구별한다. */
  id?: string;
};
/** 만들어 저장할 수 있는 조명. 연출은 만들 수 없다. */
export type MadeLight = Exclude<Light, { kind: '연출' }>;
export type SavedLight = MadeLight & { id: string };

/** 기본 조명은 이름이 겹치지 않고, 내 조명은 이름이 겹칠 수 있다. */
export const idOf = (light: BasicLight | Light) => ('id' in light && light.id) || light.name;

/** 한 번도 밝기를 고르지 않았을 때의 밝기 */
export const FIRST_BRIGHT = 80;
/** 실물에서 확인한 속도와 방향. 기본 조명은 모두 이 값이다. */
export const PACE = { speed: 88, direction: 0 } as const;

/** 한 가지 색 조명에 저절로 붙는 이름. 점점 켜지는 조명은 색 이름만 쓴다. */
export const oneColorName = (color: string, effect: Effect) => (effect === '라이즈' ? color : `${color} ${effect}`);

const one = (color: keyof typeof COLORS, effect: Effect): BasicLight => ({
  name: oneColorName(color, effect),
  kind: '한 가지 색', color: COLORS[color], effect, ...PACE,
});

const MANY_COLORS = Object.entries(MIXES).map(([mix, { name }]): ManyColors =>
  ({ name, kind: '여러 색', mix: Number(mix) as Mix, ...PACE }));

/** 투톤과 일렉트로는 여러 색이지만, 켤 때 점점 차오르고 명령은 한 가지 색 쪽에 있다. */
const isRisingMix = (mix: Mix) => mix > 200;

/** 조명을 만들 때 고를 수 있는 여러 색 조명. */
export const MAKEABLE_MIXES = MANY_COLORS.filter(({ mix }) => !isRisingMix(mix));

export const BASIC_LIGHTS: Record<BasicLight['kind'], BasicLight[]> = {
  '한 가지 색': [
    one('블루', '브리딩'), one('화이트', '솔리드'), one('레드', '플로우'), one('그린', '브리딩'),
    one('시안', '스택'), one('바이올렛', '코멧'),
    one('레드', '라이즈'), one('그린', '라이즈'), one('블루', '라이즈'), one('옐로', '라이즈'),
    one('레드', '브리딩'), one('웜 화이트', '솔리드'), one('핑크', '커튼'), one('오렌지', '마퀴'),
    one('민트', '체이스'), one('블루', '스트로브'),
  ],
  '여러 색': MANY_COLORS,
  연출: (Object.keys(SHOWS) as ShowName[]).map((name) => ({ name, kind: '연출', ...PACE })),
};

/** 노랑과 주황은 실물에서 초록이 강해 보여, 보낼 때만 초록을 줄인다. 정도는 실물을 보며 고친다. */
const YELLOW_GREEN = 0.75;

export function grb(color: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const yellowish = r >= g && g > b;
  return [yellowish ? Math.round(b + (g - b) * YELLOW_GREEN) : g, r, b];
}

const COUNT = 17;
const SOLID = 1;
// 멈춘 색이라 속도는 상관없지만, 실물에서 확인한 값을 그대로 쓴다.
const SPEED = 100;

export const BLACK = '#000000';

/**
 * LED 17개를 한꺼번에 한 색으로 칠한다. 앞의 두 명령은 LED를 따로 바꾸는 상태를 연다.
 * 조명 명령(02)을 보내면 그 상태가 닫혀서, ledCommand를 쓰기 전에 다시 보내야 한다.
 */
export const paintCommands = (color: string, bright: number): Command[] => [
  [0x55, 0xaa, 0x09, 0x01, 0, 0, 0],
  [0x55, 0xaa, 0x0a, 0x01, 1, 0, 0],
  [0x55, 0xaa, 0x08, 0x37, ...Array(COUNT).fill(grb(color)).flat(), SOLID, bright, SPEED, 1, 0, 0],
];

function lookBytes(light: Light) {
  if (light.kind === '한 가지 색') {
    const { color, effect } = light;
    return [1, effect === '라이즈' ? RISES[color] ?? EFFECTS.솔리드 : EFFECTS[effect], ...grb(color)];
  }
  if (light.kind === '연출') return [1, EFFECTS.솔리드, ...grb(SHOWS[light.name].color)];
  if (isRisingMix(light.mix)) return [1, light.mix, ...grb(MIXES[light.mix].colors[0])];
  return [3, light.mix, 0, 0, 0];
}

/** 조명 하나를 통째로 켜는 명령들. 연출이면 마지막 모습을 켠다. */
export function lightCommands(light: Light): Command[] {
  // 검은색 조명 명령으로는 머리가 꺼지지 않는다.
  if (light.kind === '한 가지 색' && light.color === BLACK) return paintCommands(BLACK, light.bright);
  return [[0x55, 0xaa, 0x02, 0x0b, ...lookBytes(light), 0, 0, 0, light.bright, light.speed, light.direction, 0, 0]];
}

/** 앞 조명에서 다음 조명으로 바꾸는 명령. 밝기, 속도, 방향만 다르면 그것만 보내 움직임이 처음으로 돌아가지 않게 한다. */
export function changeCommands(from: Light | null, to: Light): Command[] {
  if (!from || String(lookBytes(from)) !== String(lookBytes(to))) return lightCommands(to);
  return ([[0x03, 'bright'], [0x04, 'speed'], [0x05, 'direction']] as const)
    .filter(([, key]) => from[key] !== to[key])
    .map(([kind, key]) => [0x55, 0xaa, kind, 0x01, to[key], 0, 0]);
}

const within = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) && Number(value) >= min && Number(value) <= max;

/** 휴대폰에 저장된 값처럼 믿을 수 없는 값을 조명으로 읽는다. 조명이 아니면 null */
export function readLight(value: unknown): Light | null {
  if (typeof value !== 'object' || value === null) return null;
  const { name, kind, color, effect, mix, speed, direction, bright, target = '함께', id } = value as Record<string, unknown>;
  const where = TARGETS.find((known) => known === target);
  if (typeof name !== 'string' || !where || !within(speed, 1, 100) || !within(bright, 1, 100)) return null;
  if (direction !== 0 && direction !== 1) return null;
  const common = { name, speed, direction, bright, target: where, ...(typeof id === 'string' && { id }) } as const;
  if (kind === '한 가지 색' && typeof color === 'string' && /^#[0-9A-F]{6}$/i.test(color)) {
    const known = [...EFFECT_NAMES, '라이즈' as const].find((each) => each === effect);
    return known ? { ...common, kind, color, effect: known } : null;
  }
  if (kind === '여러 색' && typeof mix === 'number' && Object.hasOwn(MIXES, mix)) return { ...common, kind, mix: mix as Mix };
  // 연출은 언제나 양쪽에 켜고, 내 조명이 될 수 없다.
  if (kind === '연출' && Object.hasOwn(SHOWS, name)) {
    return { name: name as ShowName, kind, speed, direction, bright, target: '함께' };
  }
  return null;
}
