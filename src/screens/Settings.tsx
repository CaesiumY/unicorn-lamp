import { Button } from '@base-ui/react/button';
import { canRecall, type Link } from '../device/device.ts';
import { AutoConnect } from './AutoConnect.tsx';
import { BackButton } from './BackButton.tsx';
import { Backup } from './Backup.tsx';
import { goBack } from './navigation.ts';
import { remote, type Gadget } from '../remote.ts';

const GADGETS = [['body', '본체'], ['stand', '베이스']] as const;
const STATE_TEXT: Record<Link, string> = {
  on: '연결됨', connecting: '연결하는 중', retrying: '다시 연결하는 중', off: '연결 안 됨', lost: '연결 안 됨',
};

export function Settings({ links, failed }: { links: Record<Gadget, Link>; failed: Gadget | null }) {
  return (
    <main className="screen">
      <div className="bar">
        <BackButton />
        <h1>설정</h1>
      </div>
      <h2 className="group-name">연결</h2>
      <section className="group" aria-label="연결">
        {GADGETS.map(([gadget, name]) => {
          const link = links[gadget];
          // 저절로 다시 연결하는 중에도 그만두게 할 수 있다.
          const closable = link === 'on' || link === 'retrying';
          const action = closable ? '연결 끊기' : '연결';
          return (
            <div key={gadget} className="gadget">
              <span>
                {name}
                <span role="status">{failed === gadget ? '연결하지 못했어요' : STATE_TEXT[link]}</span>
              </span>
              <Button
                aria-label={`${name} ${action}`}
                disabled={link === 'connecting'}
                focusableWhenDisabled
                onClick={() => (closable ? remote.disconnect(gadget) : remote.connect(gadget))}
              >
                {action}
              </Button>
            </div>
          );
        })}
        <Button className="wide" onClick={() => { remote.forgetGadgets(); goBack(); }}>기기 다시 고르기</Button>
      </section>
      {!canRecall() && <AutoConnect />}
      <Backup />
    </main>
  );
}
