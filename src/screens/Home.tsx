import { Button } from '@base-ui/react/button';
import { Tabs } from '@base-ui/react/tabs';
import type { Link } from '../device/device.ts';
import { BASIC_LIGHTS, type BasicLight, type Light } from '../light/light.ts';
import { remote } from '../remote.ts';
import { LightWindow } from './LightWindow.tsx';
import { lookOf } from './look.ts';
import { openScreen } from './navigation.ts';

const LISTS = Object.entries(BASIC_LIGHTS);

type Props = {
  light: Light | null;
  on: boolean;
  sweeping: boolean;
  body: Link;
  stand: Link;
  /** 써 온 베이스이고 직접 끊지 않았으면 true. 끊겨 있으면 알린다. */
  standWanted: boolean;
  /** 조명을 바꾸지 못했으면 true */
  unapplied: boolean;
};

const CONNECTING = { title: '연결하는 중', help: '잠시만 기다려 주세요', action: null };

/** 본체가 연결되어 있지 않을 때 조명 이름 자리에 보이는 말과 버튼. */
const APART: Record<Exclude<Link, 'on'>, { title: string; help: string; action: string | null }> = {
  off: { title: '본체를 연결해 주세요', help: '전원을 켜고 휴대폰을 가까이 두세요', action: '연결하기' },
  connecting: CONNECTING,
  retrying: { ...CONNECTING, title: '다시 연결하는 중' },
  lost: { title: '연결이 끊겼어요', help: '전원을 확인해 주세요', action: '다시 연결' },
};

const STAND_STATUS: Record<Link, string> = {
  on: '본체, 베이스 연결됨',
  connecting: '본체 연결됨, 베이스 연결하는 중',
  retrying: '본체 연결됨, 베이스 연결하는 중',
  off: '본체 연결됨',
  lost: '본체 연결됨',
};

export function Home({ light, on, sweeping, body, stand, standWanted, unapplied }: Props) {
  const apart = body === 'on' ? null : APART[body];
  const standApart = !apart && standWanted;
  return (
    <main className="screen">
      <div className="top">
        <p role="status">{apart ? '' : STAND_STATUS[stand]}</p>
        <Button className="icon" aria-label="설정" onClick={() => openScreen('settings')}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
            <circle cx="16" cy="7" r="3" />
            <circle cx="8" cy="17" r="3" />
          </svg>
        </Button>
      </div>
      {standApart && stand === 'lost' && (
        <Alert text="베이스 연결이 끊겼어요" action="다시 연결" onAct={() => remote.connect('stand')} />
      )}
      {standApart && stand === 'off' && (
        <Alert text="베이스를 연결해 주세요" action="연결하기" onAct={() => remote.connect('stand')} />
      )}
      {!apart && unapplied && <Alert text="조명을 바꾸지 못했어요" action="다시 적용" onAct={remote.reapply} />}
      <div className="now">
        <div className="now-text">
          <h1>{apart?.title ?? light?.name ?? '조명을 골라 주세요'}</h1>
          {apart ? <p>{apart.help}</p> : light && <p>{on ? `밝기 ${light.bright}%` : '꺼져 있어요'}</p>}
        </div>
        {!apart && light && (
          <Button className="power" data-on={on ? '' : undefined} onClick={on ? remote.turnOff : remote.turnBackOn}>
            {on ? '끄기' : '켜기'}
          </Button>
        )}
      </div>
      <LightWindow light={apart ? null : light} on={on} sweeping={sweeping} />
      {apart?.action && <Button className="primary" onClick={remote.connectAll}>{apart.action}</Button>}
      <Tabs.Root className="lights" defaultValue={light?.kind ?? LISTS[0][0]}>
        <Tabs.List className="tabs" aria-label="조명 목록">
          {LISTS.map(([name]) => <Tabs.Tab key={name} value={name}>{name}</Tabs.Tab>)}
        </Tabs.List>
        {LISTS.map(([name, lights]) => (
          <Tabs.Panel key={name} value={name} className="panel">
            <p className="count">{lights.length}개</p>
            <div className="list">
              {lights.map((item) => <LightRow key={item.name} light={item} on={!apart && on && item.name === light?.name} />)}
            </div>
          </Tabs.Panel>
        ))}
      </Tabs.Root>
    </main>
  );
}

function Alert({ text, action, onAct }: { text: string; action: string; onAct: () => void }) {
  return (
    <div className="alert" role="alert">
      <span>{text}</span>
      <Button onClick={onAct}>{action}</Button>
    </div>
  );
}

function LightRow({ light, on }: { light: BasicLight; on: boolean }) {
  return (
    <Button className="light" aria-pressed={on} onClick={() => remote.turnOn(light)}>
      <span className="dot" style={{ background: lookOf(light).dot }} />
      <span className="name">{light.name}</span>
    </Button>
  );
}
