import type { Light } from '../light/light.ts';

const dark = (color: string) => `color-mix(in srgb, ${color} 24%, black)`;

/** 목록에서 조명을 알아보게 하는 동그라미의 배경. */
export function dotOf({ color, effect }: Light) {
  switch (effect) {
    case '솔리드': return color;
    case '브리딩': return `radial-gradient(circle, ${color} 30%, ${dark(color)} 78%)`;
    case '플로우': return `linear-gradient(90deg, ${color}, ${dark(color)})`;
  }
}
