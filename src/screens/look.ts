import { MIXES, PACE, SHOWS, type BasicLight, type Effect, type Mix, type ShowName } from '../light/light.ts';

type Look = {
  /** 목록에서 조명을 알아보게 하는 동그라미의 배경 */
  dot: string;
  /** 빛 창의 바탕과, 그 위에서 움직이는 빛 */
  under: string;
  glow: string;
  width?: string;
  move?: string;
  /** 빛 위에 덮는 칸막이 */
  lines?: string;
};

const BLACK = '#17171C';
const RISE = 'stack 1.6s linear 1';

function oneColor(c: string, effect: Effect): Look {
  const deep = `color-mix(in srgb, ${c} 24%, black)`;
  switch (effect) {
    case '솔리드': return { dot: c, under: c, glow: c };
    case '라이즈': return { dot: c, under: BLACK, glow: c, move: RISE };
    case '브리딩': return {
      dot: `radial-gradient(circle, ${c} 30%, ${deep} 78%)`,
      under: BLACK, glow: c, move: 'breathe 4s ease-in-out infinite',
    };
    case '스트로브': return {
      dot: `linear-gradient(90deg, ${c} 50%, ${deep} 50%)`,
      under: BLACK, glow: c, move: 'blink 1.4s linear infinite',
    };
    case '코멧': return {
      dot: `linear-gradient(90deg, ${deep} 8%, ${c} 66%, #FFFFFF 78%, ${deep} 79%)`,
      under: deep, glow: `linear-gradient(90deg, transparent, ${c} 82%, #FFFFFF)`,
      width: '40%', move: 'comet 2.4s linear infinite',
    };
    case '플로우': return {
      dot: `linear-gradient(90deg, ${c}, ${deep})`,
      under: c, glow: `linear-gradient(90deg, ${c}, ${deep}, ${c}) 0 0 / 200% 100%`, move: 'flow 4s linear infinite',
    };
    case '스택': return {
      dot: `linear-gradient(90deg, ${c} 27%, ${deep} 27% 34%, ${c} 34% 61%, ${deep} 61%)`,
      under: deep, glow: c, move: 'stack 4s steps(8) infinite',
      lines: `repeating-linear-gradient(90deg, transparent 0 calc(12.5% - 3px), ${deep} calc(12.5% - 3px) 12.5%)`,
    };
    case '마퀴': return {
      dot: `repeating-linear-gradient(90deg, ${c} 0 25%, ${deep} 25% 50%)`,
      under: deep, glow: `repeating-linear-gradient(90deg, ${c} 0 12.5%, ${deep} 12.5% 25%) 0 0 / 200% 100%`,
      move: 'flow 8s linear infinite',
    };
    case '체이스': return {
      dot: `linear-gradient(90deg, ${deep} 40%, ${c} 40% 62%, ${deep} 62%)`,
      under: deep, glow: c, width: '18%', move: 'chase 2s linear infinite',
    };
    case '커튼': return {
      dot: `linear-gradient(90deg, ${deep} 24%, ${c} 24% 76%, ${deep} 76%)`,
      under: deep, glow: c, move: 'curtain 3s ease-in-out infinite',
    };
  }
}

const BLINK = 'blink 1.4s linear infinite';
const MIX_MOVES: Partial<Record<Mix, string>> = {
  3: BLINK, 12: BLINK, 13: BLINK, 4: 'flow 8s steps(6) infinite', 203: RISE, 206: RISE,
};

function manyColors(mix: Mix): Look {
  const { colors } = MIXES[mix];
  const ring = [...colors, colors[0]].join(', ');
  const move = MIX_MOVES[mix] ?? 'flow 8s linear infinite';
  return {
    dot: `conic-gradient(${ring})`,
    under: move === RISE ? BLACK : colors[0],
    glow: `linear-gradient(90deg, ${ring}) 0 0 / 200% 100%`,
    move,
  };
}

const SHOW_LOOKS: Record<ShowName, Look> = {
  'NT-D': {
    dot: 'radial-gradient(circle, #FF2338 30%, #3D0810 78%)',
    under: BLACK, glow: SHOWS['NT-D'].color, move: `spread ${SHOWS['NT-D'].lasts}ms ease-in-out 1`,
  },
  각성: {
    dot: 'linear-gradient(90deg, #FF2338, #2BD964)',
    under: SHOWS.각성.color, glow: SHOWS.각성.color, move: `awaken ${SHOWS.각성.lasts}ms ease-in-out 1`,
  },
  '시스템 부트': {
    dot: 'linear-gradient(180deg, #FFFFFF 40%, #3A3A44)',
    under: BLACK, glow: SHOWS['시스템 부트'].color, move: `boot ${SHOWS['시스템 부트'].lasts}ms linear 1`,
  },
};

/** 기본 조명의 속도를 1배로 보고, 가장 느리면 약 3배로 늘린다. 실물의 빠르기를 재서 맞춘 것은 아니다. */
function paced(move: string, { speed, direction }: BasicLight) {
  const slower = 1 + (PACE.speed - speed) / 44;
  const timed = move.replace(/([\d.]+)s/, (_, seconds) => `${(seconds * slower).toFixed(2)}s`);
  return direction ? `${timed} reverse` : timed;
}

/** 조명이 화면에서 어떻게 보이는지. 움직임의 이름은 app.css에 있다. */
export function lookOf(light: BasicLight): Look {
  if (light.kind === '연출') return SHOW_LOOKS[light.name];
  const look = light.kind === '한 가지 색' ? oneColor(light.color, light.effect) : manyColors(light.mix);
  return { ...look, move: look.move && paced(look.move, light) };
}

/** 목록과 종류의 화면 이름. 저장된 조명과 백업 파일에는 원래 이름이 그대로 쓰인다. */
export const shownName = (name: string) => (name === '한 가지 색' ? '단색' : name);
