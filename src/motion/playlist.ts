import type { BasicLight, Effect } from '../light/light.ts';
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

/** 위의 시간은 기본 조명의 속도 88일 때다. 가장 느린 1에서 약 4.6배로 늘어난다고 본다. */
const slowness = (speed: number) => Math.max(1, (1.8 - speed * 0.016) / (1.8 - 88 * 0.016));

function dwellOf(light: BasicLight) {
  if (light.kind === '여러 색') return MIX_MS * slowness(light.speed);
  const ms = EFFECT_MS[light.effect];
  return light.effect === '솔리드' ? ms : ms * slowness(light.speed);
}

/** 조명을 차례로 켜고, 끝까지 가면 처음으로 돌아가 끝없이 돈다. lights가 비어 있으면 안 된다. */
export function* playlist<T extends BasicLight>(lights: T[], show: (light: T) => void): Generator<Step> {
  const startedAt = performance.now();
  let at = 0;
  for (;;) {
    for (const light of lights) {
      yield { at, run: () => show(light) };
      // 타이머가 늦게 깨어도 밀린 조명을 몰아서 넘기지 않게, 정말로 켠 때부터 잰다.
      at = performance.now() - startedAt + dwellOf(light);
    }
  }
}
