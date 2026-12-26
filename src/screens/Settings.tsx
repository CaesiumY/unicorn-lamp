import { Fragment } from 'react';
import { Button } from '@base-ui/react/button';
import type { Link } from '../device/device.ts';
import { BackButton } from './BackButton.tsx';
import { Backup } from './Backup.tsx';
import { WRONG } from './First.tsx';
import { remote, type Gadget } from '../remote.ts';
import type { SavedGadgets } from '../store/gadgets.ts';

const GADGETS = [['body', '본체'], ['stand', '베이스']] as const;
const STATE_TEXT: Record<Link, string> = {
  on: '연결됨', connecting: '연결하는 중', retrying: '다시 연결하는 중', off: '연결 안 됨', lost: '연결 안 됨',
};

type Props = {
  links: Record<Gadget, Link>;
  gadgets: SavedGadgets;
  failed: Gadget | null;
  wrong: Gadget | null;
};

export function Settings({ links, gadgets, failed, wrong }: Props) {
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
            <Fragment key={gadget}>
              <div className="gadget">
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
              {wrong === gadget && (
                <div className="gadget">
                  <span className="wrong" role="alert">{WRONG[gadget]}</span>
                  <Button onClick={() => remote.connectAnyway(gadget)}>그래도 연결</Button>
                </div>
              )}
              {gadgets[gadget].known && (link === 'off' || link === 'lost') && (
                <Button className="another" aria-label={`다른 ${name} 고르기`} onClick={() => remote.chooseAnother(gadget)}>
                  다른 {name} 고르기
                </Button>
              )}
            </Fragment>
          );
        })}
      </section>
      <Backup />
    </main>
  );
}
