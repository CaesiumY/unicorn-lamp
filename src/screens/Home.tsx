import { Button } from '@base-ui/react/button';
import { BASIC_LIGHTS, type Light } from '../light/light.ts';
import { remote } from '../remote.ts';
import { dotOf } from './look.ts';

export function Home({ light }: { light: Light | null }) {
  return (
    <main className="screen">
      <p role="status" className="status">본체 연결됨</p>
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
