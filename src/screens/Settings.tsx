import { Button } from '@base-ui/react/button';
import { useEffect, useState } from 'react';
import { canRecall, type Link } from '../device/device.ts';
import { AutoConnect } from './AutoConnect.tsx';
import { BackButton } from './BackButton.tsx';
import { Backup } from './Backup.tsx';
import { remote, type Gadget, type Notice } from '../remote.ts';

const GADGETS = [['body', '본체'], ['stand', '베이스']] as const;
const STATE_TEXT: Record<Link, string> = {
  on: '연결됨', connecting: '연결하는 중', retrying: '다시 연결하는 중', off: '연결 안 됨', lost: '연결 안 됨',
};
/** notPicked는 이 화면의 바꾸기로 바로 풀 수 있어서 따로 알리지 않는다. */
const NOTICE_TEXT: Record<Exclude<Notice, 'notPicked'>, string> = {
  connectFailed: '연결하지 못했어요', replacing: '바꾸는 중', replaceFailed: '바꾸지 못했어요', sameDevice: '쓰던 기기예요',
};

type Props = {
  links: Record<Gadget, Link>;
  known: Record<Gadget, boolean>;
  notices: Record<Gadget, Notice | null>;
  /** 저장한 내 조명이 있으면 true */
  hasLights: boolean;
};

export function Settings({ links, known, notices, hasLights }: Props) {
  /** 지금 기기들로 맞바꾼 횟수 */
  const [swaps, setSwaps] = useState(0);
  const changing = Object.values(notices).includes('replacing');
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
        {GADGETS.map(([gadget, name]) => {
          const link = links[gadget];
          // 저절로 다시 연결하는 중에도 그만두게 할 수 있다.
          const closable = link === 'on' || link === 'retrying';
          const action = closable ? '연결 끊기' : '연결';
          const notice = notices[gadget];
          return (
            <div key={gadget} className="gadget">
              <span>
                {name}
                <span role="status">{notice && notice !== 'notPicked' ? NOTICE_TEXT[notice] : STATE_TEXT[link]}</span>
              </span>
              <div>
                {known[gadget] && (
                  <Button
                    aria-label={`${name} 바꾸기`}
                    disabled={changing || link === 'connecting'}
                    focusableWhenDisabled
                    onClick={async () => { if (await remote.replace(gadget)) setSwaps(0); }}
                  >
                    바꾸기
                  </Button>
                )}
                <Button
                  aria-label={`${name} ${action}`}
                  disabled={link === 'connecting' || (!closable && notice === 'replacing')}
                  focusableWhenDisabled
                  onClick={() => (closable ? remote.disconnect(gadget) : remote.connect(gadget))}
                >
                  {action}
                </Button>
              </div>
            </div>
          );
        })}
        {links.body === 'on' && links.stand === 'on' && (
          <div className="swap">
            <p className="note" role="status">{swaps === 0 ? '본체와 베이스가 거꾸로 연결됐나요?' : swaps % 2 ? '맞바꿨어요' : '원래대로 되돌렸어요'}</p>
            <Button
              className="fill-button"
              disabled={changing}
              focusableWhenDisabled
              onClick={() => { remote.swap(); setSwaps(swaps + 1); }}
            >
              본체와 베이스 맞바꾸기
            </Button>
          </div>
        )}
      </section>
      {!canRecall() && <AutoConnect hasLights={hasLights} />}
      <Backup />
    </main>
  );
}
