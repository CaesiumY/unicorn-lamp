import { Button } from '@base-ui/react/button';
import { Tabs } from '@base-ui/react/tabs';
import { BASIC_LIGHTS, type BasicLight, type Light, type SavedLight } from '../light/light.ts';
import { remote } from '../remote.ts';
import { LightWindow } from './LightWindow.tsx';
import { lookOf } from './look.ts';
import { openScreen } from './navigation.ts';

export const MINE = '내 조명';

type Props = {
  light: Light | null;
  on: boolean;
  sweeping: boolean;
  saved: SavedLight[];
  standOn: boolean;
  /** 보고 있는 목록. 아직 고르지 않았으면 null */
  list: string | null;
  onList: (list: string) => void;
};

export function Home({ light, on, sweeping, saved, standOn, list, onList }: Props) {
  const lists: [string, (BasicLight | SavedLight)[]][] = [...Object.entries(BASIC_LIGHTS), [MINE, saved]];
  return (
    <main className="screen">
      <div className="top">
        <p role="status">{standOn ? '본체, 베이스 연결됨' : '본체 연결됨'}</p>
        <Button className="icon" aria-label="설정" onClick={() => openScreen('settings')}>
          <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
            <circle cx="16" cy="7" r="3" />
            <circle cx="8" cy="17" r="3" />
          </svg>
        </Button>
      </div>
      <div className="now">
        <div className="now-text">
          <h1>{light ? light.name : '조명을 골라 주세요'}</h1>
          {light && <p>{on ? `밝기 ${light.bright}%` : '꺼져 있어요'}</p>}
        </div>
        {light && (
          <Button className="power" data-on={on ? '' : undefined} onClick={on ? remote.turnOff : remote.turnBackOn}>
            {on ? '끄기' : '켜기'}
          </Button>
        )}
      </div>
      <LightWindow light={light} on={on} sweeping={sweeping} onBright={remote.setBright} />
      <Tabs.Root className="lights" value={list ?? (light?.id ? MINE : light?.kind ?? lists[0][0])} onValueChange={onList}>
        <Tabs.List className="tabs" aria-label="조명 목록">
          {lists.map(([name]) => <Tabs.Tab key={name} value={name}>{name}</Tabs.Tab>)}
        </Tabs.List>
        {lists.map(([name, lights]) => (
          <Tabs.Panel key={name} value={name} className="panel">
            {lights.length > 0 && <p className="count">{lights.length}개</p>}
            <div className="list">
              {lights.map((item) => <LightRow key={idOf(item)} light={item} on={on && light !== null && idOf(item) === idOf(light)} />)}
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

/** 기본 조명은 이름이 겹치지 않고, 내 조명은 이름이 겹칠 수 있다. */
const idOf = (light: BasicLight | Light) => ('id' in light && light.id) || light.name;

function LightRow({ light, on }: { light: BasicLight; on: boolean }) {
  return (
    <div className="row" data-on={on ? '' : undefined}>
      <Button className="light" aria-pressed={on} onClick={() => remote.turnOn(light)}>
        <span className="dot" style={{ background: lookOf(light).dot }} />
        <span className="name">{light.name}</span>
      </Button>
      {on && <Button className="edit" aria-label={`${light.name} 고치기`} onClick={() => openScreen('edit')}>고치기</Button>}
    </div>
  );
}
