import { Button } from '@base-ui/react/button';
import { Tabs } from '@base-ui/react/tabs';
import { BASIC_LIGHTS, type BasicLight, type Light } from '../light/light.ts';
import { remote } from '../remote.ts';
import { LightWindow } from './LightWindow.tsx';
import { lookOf } from './look.ts';

const LISTS = Object.entries(BASIC_LIGHTS);

export function Home({ light }: { light: Light | null }) {
  return (
    <main className="screen">
      <p role="status" className="status">본체 연결됨</p>
      <div className="now">
        <div className="now-text">
          <h1>{light ? light.name : '조명을 골라 주세요'}</h1>
          {light && <p>밝기 {light.bright}%</p>}
        </div>
      </div>
      <LightWindow light={light} />
      <Tabs.Root className="lights" defaultValue={light?.kind ?? LISTS[0][0]}>
        <Tabs.List className="tabs" aria-label="조명 목록">
          {LISTS.map(([name]) => <Tabs.Tab key={name} value={name}>{name}</Tabs.Tab>)}
        </Tabs.List>
        {LISTS.map(([name, lights]) => (
          <Tabs.Panel key={name} value={name} className="panel">
            <p className="count">{lights.length}개</p>
            <div className="list">
              {lights.map((item) => <LightRow key={item.name} light={item} on={item.name === light?.name} />)}
            </div>
          </Tabs.Panel>
        ))}
      </Tabs.Root>
    </main>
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
