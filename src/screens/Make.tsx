import { Button } from '@base-ui/react/button';
import { useEffect, useRef, useState } from 'react';
import { BASIC_LIGHTS, COLORS, EFFECT_NAMES, MIXES, TARGETS, type Effect, type Light, type MadeLight, type Mix } from '../light/light.ts';
import { remote } from '../remote.ts';
import { LightWindow } from './LightWindow.tsx';
import { lookOf } from './look.ts';
import { goBack } from './navigation.ts';

const KINDS = ['한 가지 색', '여러 색'] as const;
// 투톤과 일렉트로는 켤 때 점점 차오르는 기본 조명이라, 만들 때는 고를 수 없다.
const MIX_LIGHTS = BASIC_LIGHTS['여러 색'].filter((light) => light.kind === '여러 색' && light.mix < 200);

/** 화면에서 고른 것. 종류를 바꿔도 다른 종류에서 고른 것이 남는다. */
type Form = Pick<Light, 'speed' | 'direction' | 'bright' | 'target'> & {
  kind: (typeof KINDS)[number];
  color: string;
  effect: Effect;
  mix: Mix;
  /** 직접 쓴 이름. 비어 있으면 저절로 붙는 이름을 쓴다. */
  typed: string;
};

const colorName = (color: string) => Object.entries(COLORS).find(([, hex]) => hex === color)?.[0];

const autoName = ({ kind, color, effect, mix }: Form) =>
  kind === '한 가지 색' ? `${colorName(color) ?? '내 색'} ${effect}` : MIXES[mix].name;

function lightFrom(form: Form): MadeLight {
  const { kind, color, effect, mix, speed, direction, bright, target, typed } = form;
  const common = { name: typed.trim() || autoName(form), speed, direction, bright, target };
  return kind === '한 가지 색' ? { ...common, kind, color, effect } : { ...common, kind, mix };
}

export function Make() {
  const [form, setForm] = useState<Form>(() => ({
    kind: '한 가지 색', color: COLORS.블루, effect: '브리딩', mix: 1,
    speed: 88, direction: 0, bright: remote.getState().light?.bright ?? 80, target: '함께', typed: '',
  }));
  const pick = (change: Partial<Form>) => setForm((before) => ({ ...before, ...change }));
  const light = lightFrom(form);
  const { kind, color, effect, mix, speed, direction, bright, target, typed } = form;

  useEffect(() => remote.preview(lightFrom(form)), [form]);
  // 뒤로 버튼이든 휴대폰의 뒤로 가기든, 화면을 떠나면 만들기 전 조명으로 돌아간다. 저장했으면 돌아갈 것이 없다.
  useEffect(() => remote.stopPreview, []);

  // 뒤로 가는 사이에 한 번 더 눌러 두 개가 저장되지 않게 한다.
  const saved = useRef(false);
  function save() {
    if (saved.current) return;
    saved.current = true;
    remote.saveNew(light);
    goBack();
  }

  return (
    <main className="screen make">
      <div className="bar">
        <Button className="icon" aria-label="뒤로" onClick={goBack}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Button>
        <h1>조명 만들기</h1>
      </div>
      <NameField auto={autoName(form)} typed={typed} bright={bright} onType={(name) => pick({ typed: name })} />
      <LightWindow light={light} on sweeping={false} onBright={(value) => pick({ bright: value })} />
      <Segments label="조명 종류" names={KINDS} picked={kind} onPick={(name) => pick({ kind: name })} />
      <section className="choices" aria-label="조명 모양">
        {kind === '한 가지 색' ? (
          <>
            <div className="colors">
              {Object.entries(COLORS).map(([name, hex]) => (
                <Button key={name} className="color" aria-label={name} aria-pressed={hex === color} onClick={() => pick({ color: hex })}>
                  <span style={{ background: hex }} />
                </Button>
              ))}
              <div className="color" data-picked={colorName(color) ? undefined : ''}>
                <input
                  type="color"
                  aria-label="직접 고르기"
                  value={color.toLowerCase()}
                  onChange={(event) => pick({ color: event.target.value.toUpperCase() })}
                />
                <span />
              </div>
            </div>
            <div className="effects">
              {EFFECT_NAMES.map((name) => (
                <Button key={name} className="chip" aria-pressed={name === effect} onClick={() => pick({ effect: name })}>{name}</Button>
              ))}
            </div>
          </>
        ) : MIX_LIGHTS.map((item) => item.kind === '여러 색' && (
          <Button key={item.mix} className="light" aria-pressed={item.mix === mix} onClick={() => pick({ mix: item.mix })}>
            <span className="dot" style={{ background: lookOf(item).dot }} />
            <span className="name">{item.name}</span>
          </Button>
        ))}
        {!(kind === '한 가지 색' && effect === '솔리드') && (
          <div className="moving">
            <span aria-hidden="true">속도</span>
            <input
              className="pace"
              type="range"
              aria-label="속도"
              min="1"
              max="100"
              value={speed}
              onChange={(event) => pick({ speed: Number(event.target.value) })}
            />
            <Button className="chip" aria-pressed={direction === 1} onClick={() => pick({ direction: direction ? 0 : 1 })}>반대로</Button>
          </div>
        )}
        <Segments label="어디에 켤까요" names={TARGETS} picked={target} onPick={(name) => pick({ target: name })} />
      </section>
      <Button className="primary" onClick={save}>저장</Button>
    </main>
  );
}

/** 손대지 않으면 고른 것을 따라 이름이 바뀌고, 직접 쓰면 그 이름이 남는다. */
function NameField({ auto, typed, bright, onType }: { auto: string; typed: string; bright: number; onType: (name: string) => void }) {
  // 다 지우고 새로 쓰는 동안 저절로 붙은 이름이 끼어들지 않게 한다.
  const [emptied, setEmptied] = useState(false);
  return (
    <div className="title">
      <input
        aria-label="조명 이름"
        maxLength={20}
        placeholder={auto}
        value={typed || (emptied ? '' : auto)}
        onChange={({ target: { value } }) => {
          setEmptied(!value);
          onType(value);
        }}
        onBlur={() => setEmptied(false)}
      />
      <p>밝기 {bright}%</p>
    </div>
  );
}

function Segments<T extends string>({ label, names, picked, onPick }: {
  label: string; names: readonly T[]; picked: T; onPick: (name: T) => void;
}) {
  return (
    <div className="tabs" role="group" aria-label={label}>
      {names.map((name) => (
        <Button key={name} aria-pressed={name === picked} onClick={() => onPick(name)}>{name}</Button>
      ))}
    </div>
  );
}
