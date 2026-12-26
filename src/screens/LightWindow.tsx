import { useRef, useState, type PointerEvent } from 'react';
import type { Light } from '../light/light.ts';
import { lookOf } from './look.ts';

// 가장 어두울 때도 손잡이가 보이도록 빛을 이만큼 남긴다.
const GRIP_ROOM = 34;
const SLOP = 8;

type Drag = { id: number; x: number; y: number; bright: number; room: number; moving: boolean };

type Props = {
  light: Light | null;
  on: boolean;
  sweeping: boolean;
  /** 연출이 도는 중이면 몇 번째로 튼 것인지 */
  showing?: number;
  onBright: (bright: number) => void;
};

/** 지금 조명의 색과 움직임이 보이고, 옆으로 밀면 민 만큼 밝기가 바뀌는 큰 창. 끄면 아래에서 위로 어두워진다. */
export function LightWindow({ light, on, sweeping, showing = 0, onBright }: Props) {
  const drag = useRef<Drag | null>(null);
  const [held, setHeld] = useState(false);

  function grab(event: PointerEvent<HTMLDivElement>) {
    if (!light || !on || drag.current) return;
    const { pointerId: id, clientX: x, clientY: y, currentTarget } = event;
    drag.current = { id, x, y, bright: light.bright, room: currentTarget.offsetWidth - GRIP_ROOM, moving: false };
    currentTarget.setPointerCapture(id);
  }

  function move({ pointerId, clientX, clientY }: PointerEvent) {
    const from = drag.current;
    if (from?.id !== pointerId) return;
    if (!from.moving) {
      const dx = clientX - from.x;
      const dy = clientY - from.y;
      if (Math.hypot(dx, dy) < SLOP) return;
      // 위아래로 스친 것이면 손을 뗄 때까지 무시한다.
      if (Math.abs(dy) > Math.abs(dx)) {
        drag.current = null;
        return;
      }
      from.moving = true;
      from.x += Math.sign(dx) * SLOP;
      setHeld(true);
    }
    const bright = from.bright + ((clientX - from.x) / from.room) * 99;
    onBright(Math.round(Math.max(1, Math.min(100, bright))));
  }

  function drop({ pointerId }: PointerEvent) {
    if (drag.current?.id !== pointerId) return;
    drag.current = null;
    setHeld(false);
  }

  const at = light ? (light.bright - 1) / 99 : 0;
  return (
    <div
      className="window"
      data-lit={light && on ? '' : undefined}
      data-sweeping={sweeping ? '' : undefined}
      data-held={held ? '' : undefined}
      onPointerDown={grab}
      onPointerMove={move}
      onPointerUp={drop}
      onPointerCancel={drop}
    >
      {light && (
        <>
          <div
            className="fill"
            aria-hidden="true"
            style={{
              opacity: 0.55 + 0.45 * light.bright / 100,
              clipPath: `inset(0 calc((100% - ${GRIP_ROOM}px) * ${1 - at}) ${on ? 0 : 100}% 0 round 32px)`,
            }}
          >
            <Glow light={light} showing={showing} />
          </div>
          <input
            className="bright"
            aria-label="밝기"
            type="range"
            min="1"
            max="100"
            disabled={!on}
            value={light.bright}
            onChange={(event) => onBright(Number(event.target.value))}
          />
          <div className="grip" aria-hidden="true" style={{ transform: `translateX(${at * 100}%)` }} />
          <div className="ring" aria-hidden="true" />
        </>
      )}
    </div>
  );
}

function glowKey(light: Light) {
  if (light.kind === '연출') return light.name;
  return light.kind === '한 가지 색' ? light.color + light.effect : light.mix;
}

/** 조명이 바뀌면 앞 조명 위로 새 조명이 서서히 나타난다. 연출은 기기에서 도는 동안에만 움직인다. */
function Glow({ light, showing }: { light: Light; showing: number }) {
  const [shown, setShown] = useState<{ now: Light; before?: Light }>({ now: light });
  if (glowKey(shown.now) !== glowKey(light)) setShown({ now: light, before: shown.now });
  const still = light.kind === '연출' && !showing;
  return [shown.before, light].map((layer) => {
    if (!layer) return null;
    const { under, glow, width = '100%', move, lines } = lookOf(layer);
    return (
      <div key={glowKey(layer)} className="glow-layer" style={{ background: under }}>
        {/* 같은 연출을 다시 누르면 key가 바뀌어 움직임이 처음부터 돈다. */}
        <div
          key={layer === light ? showing : 0}
          className="glow"
          style={{ width, background: glow, animation: layer === light && !still ? move : 'none' }}
        />
        {lines && <div className="glow-lines" style={{ background: lines }} />}
      </div>
    );
  });
}
