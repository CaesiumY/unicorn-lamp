import { Button } from '@base-ui/react/button';
import { Tabs } from '@base-ui/react/tabs';
import type { ReactNode } from 'react';
import type { Link } from '../device/device.ts';
import { BASIC_LIGHTS, idOf, type BasicLight, type Light, type SavedLight } from '../light/light.ts';
import { remote, type Gadget } from '../remote.ts';
import type { TimerState } from '../timer/timer.ts';
import { LightWindow } from './LightWindow.tsx';
import { lookOf, shownName } from './look.ts';
import { openScreen } from './navigation.ts';
import { timeLeft } from './time.ts';

export const MINE = '내 조명';

type Props = {
  light: Light | null;
  on: boolean;
  sweeping: boolean;
  timer: TimerState | null;
  showing: number;
  playing: boolean;
  saved: SavedLight[];
  body: Link;
  stand: Link;
  /** 써 온 기기를 찾는 창을 고르지 않고 닫았으면 true */
  notPicked: Record<Gadget, boolean>;
  /** 써 온 베이스이고 직접 끊지 않았으면 true. 끊겨 있으면 알린다. */
  standWanted: boolean;
  /** 조명을 바꾸지 못했으면 true */
  unapplied: boolean;
  /** 보고 있는 목록. 아직 고르지 않았으면 null */
  list: string | null;
  onList: (list: string) => void;
};

const CONNECTING = { title: '연결하는 중', help: '잠시만 기다려 주세요', action: null };

/** 본체가 연결되어 있지 않을 때 조명 이름 자리에 보이는 말과 버튼. */
const UNLINKED: Record<Exclude<Link, 'on'>, { title: string; help: string; action: string | null }> = {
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

export function Home(props: Props) {
  const { light, on, sweeping, showing, playing, timer, saved, body, stand, notPicked, standWanted, unapplied, list, onList } = props;
  const lists: [string, (BasicLight | SavedLight)[]][] = [...Object.entries(BASIC_LIGHTS), [MINE, saved]];
  const unlinked = body === 'on' ? null : UNLINKED[body];
  const standMissing = !unlinked && standWanted;
  // 다른 기기로 바꾼 사람은 옛 기기를 아무리 찾아도 연결할 수 없다.
  const maybeNew = body === 'lost' || notPicked.body;
  return (
    <main className="screen">
      <div className="top">
        <p role="status">{unlinked ? '' : STAND_STATUS[stand]}</p>
        {(timer || !unlinked) && (
          <Button className="timer" aria-label={timer ? `타이머 ${timeLeft(timer.left)}` : undefined} onClick={() => openScreen('timer')}>
            {timer ? timeLeft(timer.left) : '타이머'}
          </Button>
        )}
        <Button className="icon" aria-label="설정" onClick={() => openScreen('settings')}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
            <circle cx="16" cy="7" r="3" />
            <circle cx="8" cy="17" r="3" />
          </svg>
        </Button>
      </div>
      {standMissing && stand === 'lost' && (
        <Alert text="베이스 연결이 끊겼어요" action="다시 연결" onAct={() => remote.connect('stand')} />
      )}
      {standMissing && stand === 'off' && (
        <Alert text={notPicked.stand ? <>베이스가 안 보이나요?<br />설정에서 바꿀 수 있어요</> : '베이스를 연결해 주세요'} action="연결하기" onAct={() => remote.connect('stand')} />
      )}
      {!unlinked && unapplied && <Alert text="조명을 바꾸지 못했어요" action="다시 적용" onAct={remote.reapply} />}
      <div className="now">
        <div className="now-text">
          <h1 data-name={!unlinked && light ? '' : undefined}>{unlinked?.title ?? light?.name ?? '조명을 골라 주세요'}</h1>
          {unlinked ? (
            <p>{unlinked.help}{maybeNew && <><br />기기를 새로 샀다면 설정에서 바꾸세요</>}</p>
          ) : light && <p>{on ? `밝기 ${light.bright}%` : '꺼져 있어요'}</p>}
        </div>
        {!unlinked && light && (
          <Button className="power" data-on={on ? '' : undefined} onClick={on ? remote.turnOff : remote.turnBackOn}>
            {on ? '끄기' : '켜기'}
          </Button>
        )}
      </div>
      <LightWindow light={unlinked ? null : light} on={on} sweeping={sweeping} showing={showing} onBright={remote.setBright} />
      {unlinked?.action && <Button className="primary" onClick={remote.connectAll}>{unlinked.action}</Button>}
      <Tabs.Root className="lights" value={list ?? (light?.id ? MINE : light?.kind ?? lists[0][0])} onValueChange={onList}>
        <Tabs.List className="tabs" aria-label="조명 목록">
          {lists.map(([name]) => <Tabs.Tab key={name} value={name}>{shownName(name)}</Tabs.Tab>)}
        </Tabs.List>
        {lists.map(([name, lights]) => (
          <Tabs.Panel key={name} value={name} className="panel">
            {(lights.length > 0 || playing) && (
              <div className="count">
                <p>{lights.length}개</p>
                <PlayButton lights={lights} playing={playing} />
              </div>
            )}
            <div className="list">
              {lights.map((item) => <LightRow key={idOf(item)} light={item} on={!unlinked && on && light !== null && idOf(item) === idOf(light)} />)}
              {name === MINE && (
                <Button className="light add" onClick={() => openScreen('make')}>
                  <span className="dot">
                    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                      <path d="M7 1.5v11M1.5 7h11" />
                    </svg>
                  </span>
                  조명 만들기
                </Button>
              )}
            </div>
          </Tabs.Panel>
        ))}
      </Tabs.Root>
    </main>
  );
}

function Alert({ text, action, onAct }: { text: ReactNode; action: string; onAct: () => void }) {
  return (
    <div className="alert" role="alert">
      <span>{text}</span>
      <Button onClick={onAct}>{action}</Button>
    </div>
  );
}

function PlayButton({ lights, playing }: { lights: BasicLight[]; playing: boolean }) {
  return (
    <Button className="play" onClick={() => (playing ? remote.stopPlaying() : remote.play(lights))}>
      <span>
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round">
          <path d={playing ? 'M2.5 2.5h7v7h-7z' : 'M3 1.8v8.4L10 6z'} />
        </svg>
        {playing ? '멈추기' : '이어서 재생'}
      </span>
    </Button>
  );
}

function LightRow({ light, on }: { light: BasicLight; on: boolean }) {
  return (
    <div className="row" data-on={on ? '' : undefined}>
      <Button className="light" aria-pressed={on} onClick={() => remote.turnOn(light)}>
        <span className="dot" style={{ background: lookOf(light).dot }} />
        <span className="name">{light.name}</span>
      </Button>
      {on && light.kind !== '연출' && <Button className="edit" aria-label={`${light.name} 고치기`} onClick={() => openScreen('edit')}>고치기</Button>}
    </div>
  );
}
