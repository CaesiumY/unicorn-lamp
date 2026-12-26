import { Button } from '@base-ui/react/button';
import { Tabs } from '@base-ui/react/tabs';
import type { Link } from '../device/device.ts';
import { BASIC_LIGHTS, idOf, type BasicLight, type Light, type SavedLight } from '../light/light.ts';
import { remote, type Gadget, type Picking } from '../remote.ts';
import type { TimerState } from '../timer/timer.ts';
import { LightWindow } from './LightWindow.tsx';
import { lookOf, shownName } from './look.ts';
import { openScreen } from './navigation.ts';
import { PICKING_TEXT, useNotices } from './picking.ts';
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
  gadgets: Gadget[];
  picking: Picking | null;
  /** 보고 있는 목록. 아직 고르지 않았으면 null */
  list: string | null;
  onList: (list: string) => void;
};

const CONNECTING = { title: '연결하는 중', help: '잠시만 기다려 주세요', action: null };

/** 연결된 기기가 하나도 없을 때 조명 이름 자리에 보이는 말과 버튼. */
const UNLINKED: Record<Exclude<Link, 'on'>, { title: string; help: string; action: string | null }> = {
  off: { title: '기기를 연결해 주세요', help: '전원을 켜고 휴대폰을 가까이 두세요', action: '연결하기' },
  connecting: CONNECTING,
  retrying: { ...CONNECTING, title: '다시 연결하는 중' },
  lost: { title: '연결이 끊겼어요', help: '전원을 확인해 주세요', action: '다시 연결' },
};

/** 기기 여러 개의 연결을 하나로 나타낸다. 하나라도 연결되어 있으면 조작할 수 있다. */
function linkOf(gadgets: Gadget[]): Link {
  const links = gadgets.map(({ link }) => link);
  return (['on', 'connecting', 'retrying', 'lost'] as const).find((link) => links.includes(link)) ?? 'off';
}

function statusOf(gadgets: Gadget[]) {
  const on = gadgets.filter(({ link }) => link === 'on').length;
  const connecting = gadgets.some(({ link }) => link === 'connecting' || link === 'retrying');
  return (gadgets.length > 1 ? `기기 ${on}개 연결됨` : '연결됨') + (connecting ? ', 연결하는 중' : '');
}

export function Home(props: Props) {
  const { light, on, sweeping, showing, playing, timer, saved, gadgets, picking, list, onList } = props;
  const lists: [string, (BasicLight | SavedLight)[]][] = [...Object.entries(BASIC_LIGHTS), [MINE, saved]];
  useNotices();
  const link = linkOf(gadgets);
  // 고르는 창이 떠 있는 동안에도 연결하는 중으로 보인다.
  const unlinked = link === 'on' ? null : UNLINKED[picking === 'connecting' ? 'connecting' : link];
  // 직접 끊은 기기는 끊겨 있어도 알리지 않는다.
  const missing = (wanted: Link) => !unlinked && gadgets.some((gadget) => gadget.link === wanted && !gadget.closed);
  const picked = picking && PICKING_TEXT[picking];
  return (
    <main className="screen">
      <div className="top">
        <p role="status">{unlinked ? '' : statusOf(gadgets)}</p>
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
      {missing('lost') ? (
        <Alert text={picked || '기기 하나와 연결이 끊겼어요'} action="다시 연결" onAct={remote.connectRest} />
      ) : (missing('off') || (!unlinked && picked)) && (
        <Alert text={picked || '다른 기기도 연결해 주세요'} action="연결하기" onAct={remote.connectRest} />
      )}
      {!unlinked && gadgets.some(({ unapplied }) => unapplied) && <Alert text="조명을 바꾸지 못했어요" action="다시 적용" onAct={remote.reapply} />}
      <div className="now">
        <div className="now-text">
          <h1 data-name={!unlinked && light ? '' : undefined}>{unlinked?.title ?? light?.name ?? '조명을 골라 주세요'}</h1>
          {unlinked ? <p>{(link === 'off' && picked) || unlinked.help}</p> : light && <p>{on ? `밝기 ${light.bright}%` : '꺼져 있어요'}</p>}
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

function Alert({ text, action, onAct }: { text: string; action: string; onAct: () => void }) {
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
