import { Button } from '@base-ui/react/button';
import { useEffect } from 'react';
import { canRecall, type Link } from '../device/device.ts';
import { AutoConnect } from './AutoConnect.tsx';
import { BackButton } from './BackButton.tsx';
import { Backup } from './Backup.tsx';
import { remote, type Gadget, type Picking } from '../remote.ts';

const STATE_TEXT: Record<Link, string> = {
  on: '연결됨', connecting: '연결하는 중', retrying: '다시 연결하는 중', off: '연결 안 됨', lost: '연결 안 됨',
};

const PICKING_TEXT: Record<Picking, string> = { connecting: '', failed: '연결하지 못했어요', already: '이미 연결한 기기예요' };

export function Settings({ gadgets, picking }: { gadgets: Gadget[]; picking: Picking | null }) {
  const adding = picking === 'connecting';
  // 여기서 알린 말이 다음에 설정을 열 때까지 남지 않게 한다.
  useEffect(() => remote.clearNotices, []);
  return (
    <main className="screen">
      <div className="bar">
        <BackButton />
        <h1>설정</h1>
      </div>
      <h2 className="group-name">연결</h2>
      <section className="group" aria-label="연결">
        {gadgets.filter(({ isNew }) => !isNew).map(({ key, link, failed }, i) => {
          const name = `기기 ${i + 1}`;
          // 저절로 다시 연결하는 중에도 그만두게 할 수 있다.
          const closable = link === 'on' || link === 'retrying';
          const action = closable ? '연결 끊기' : '연결';
          const busy = link === 'connecting';
          return (
            <div key={key} className="gadget">
              <span>
                {name}
                <span role="status">{failed ? '연결하지 못했어요' : STATE_TEXT[link]}</span>
              </span>
              <div>
                {!closable && (
                  <Button aria-label={`${name} 지우기`} disabled={busy} focusableWhenDisabled onClick={() => remote.forget(key)}>
                    지우기
                  </Button>
                )}
                <Button
                  aria-label={`${name} ${action}`}
                  disabled={busy}
                  focusableWhenDisabled
                  onClick={() => (closable ? remote.disconnect(key) : remote.connect(key))}
                >
                  {action}
                </Button>
              </div>
            </div>
          );
        })}
        <div className="add-gadget">
          <Button className="fill-button" disabled={adding} focusableWhenDisabled onClick={remote.pick}>
            {adding ? '연결하는 중' : '기기 추가'}
          </Button>
          <p className="note" role="status">{picking && PICKING_TEXT[picking]}</p>
        </div>
      </section>
      {!canRecall() && <AutoConnect />}
      <Backup />
    </main>
  );
}
