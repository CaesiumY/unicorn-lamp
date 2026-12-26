import { Button } from '@base-ui/react/button';
import { BASIC_LIGHTS, type Light } from '../light/light.ts';
import { remote } from '../remote.ts';
import { dotOf } from './look.ts';
import { openScreen } from './navigation.ts';

export function Home({ light, standOn }: { light: Light | null; standOn: boolean }) {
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
        <h1>{light ? light.name : '조명을 골라 주세요'}</h1>
        {light && <p>밝기 {light.bright}%</p>}
      </div>
      <section className="lights" aria-label="조명 목록">
        {BASIC_LIGHTS.map((item) => (
          <Button
            key={item.name}
            className="light"
            aria-pressed={item.name === light?.name}
            onClick={() => remote.turnOn(item)}
          >
            <span className="dot" style={{ background: dotOf(item) }} />
            <span className="name">{item.name}</span>
          </Button>
        ))}
      </section>
    </main>
  );
}
