import { PACE, SHOWS, type BasicLight, type Effect } from '../light/light.ts';
import type { Step } from './motion.ts';

/**
 * 이어서 재생에서 조명 하나를 켜 두는 시간(ms). 움직임이 한 번은 끝나야 한다.
 * 실물에서 한 바퀴를 재지 못해 시안의 움직임으로 짐작했으니, 실물을 보며 여기만 고친다.
 */
const EFFECT_MS: Record<Effect, number> = {
  솔리드: 4000, 라이즈: 4000, 브리딩: 4000, 플로우: 4000, 스택: 4000, 코멧: 4800,
  스트로브: 6000, 체이스: 6000, 커튼: 6000, 마퀴: 8000,
};
const MIX_MS = 8000;
// 연출이 끝난 뒤 마지막 모습을 보여 주는 시간.
const SHOW_REST_MS = 2000;

/** 위의 시간은 기본 조명의 속도일 때다. 가장 느린 1에서 약 4.6배로 늘어난다고 본다. */
const slowness = (speed: number) => Math.max(1, (1.8 - speed * 0.016) / (1.8 - PACE.speed * 0.016));

function dwellOf(light: BasicLight) {
  if (light.kind === '연출') return SHOWS[light.name].lasts + SHOW_REST_MS;
  if (light.kind === '여러 색') return MIX_MS * slowness(light.speed);
  const ms = EFFECT_MS[light.effect];
  return light.effect === '솔리드' ? ms : ms * slowness(light.speed);
}

/**
 * 조명을 차례로 켜고, 끝까지 가면 처음으로 돌아가 playing이 false가 될 때까지 돈다. lights가 비어 있으면 안 된다.
 * begin은 조명을 켜고, 이어서 할 걸음이 있으면 준다.
 */
export function* playlist(lights: BasicLight[], begin: (light: BasicLight) => Step[], playing: () => boolean): Generator<Step> {
  const startedAt = performance.now();
  for (;;) {
    for (const light of lights) {
      // 타이머가 늦게 깨어도 밀린 조명을 몰아서 넘기지 않게, 정말로 켠 때부터 잰다.
      const from = performance.now() - startedAt;
      for (const { at, run } of begin(light)) yield { at: from + at, run };
      if (!playing()) return;
      yield { at: from + dwellOf(light), run() {} };
    }
  }
}
