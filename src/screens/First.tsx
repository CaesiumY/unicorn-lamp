import { Button } from '@base-ui/react/button';
import { useState } from 'react';
import type { Link } from '../device/device.ts';
import { remote, type CheckLight, type Gadget } from '../remote.ts';

const COPY = {
  body: { title: '본체를 연결해 주세요', help: ['전원을 켜고 연결하기를 누르세요', '632-로 시작하는 기기를 고르면 돼요'] },
  stand: { title: '베이스도 연결할까요?', help: ['본체는 연결됐어요', '베이스가 없으면 나중에를 누르세요'] },
};

type Props = {
  gadget: Gadget;
  link: Link;
  failed: boolean;
  /** 베이스를 먼저 정해서 본체가 남았으면 베이스의 연결 */
  stand?: Link | null;
};

export function First({ gadget, link, failed, stand = null }: Props) {
  // 어느 쪽인지 답하기 전에 끊기면, 고른 기기에 저절로 다시 연결하는 중이다.
  const retrying = gadget === 'body' && link === 'retrying';
  // 다시 연결하지 못하고 그만뒀다. 방금 고른 기기에 연결하지 못한 것은 failed로 알린다.
  const dropped = gadget === 'body' && link === 'lost' && !failed;
  const connecting = link === 'connecting' || link === 'retrying';
  const title = retrying ? '다시 연결하는 중' : COPY[gadget].title;
  let { help } = COPY[gadget];
  if (stand) help = [stand === 'on' ? '베이스는 연결됐어요' : '이제 본체만 고르면 돼요', '본체의 전원을 켜고 연결하세요'];
  if (dropped) help = ['고른 기기와 연결이 끊겼어요', '전원을 확인하고 다시 고르세요'];
  if (retrying) help = ['연결이 끊겼어요', '전원을 켠 채로 잠시만 기다려 주세요'];
  return (
    <main className="screen">
      <div className="intro">
        <h1>{title}</h1>
        <Help lines={help} />
        {failed && <p role="alert"><span>연결하지 못했어요</span> <span>다시 눌러 주세요</span></p>}
      </div>
      <Button className="primary" disabled={connecting} focusableWhenDisabled onClick={() => remote.connect(gadget)}>
        {connecting ? '연결하는 중' : '연결하기'}
      </Button>
      {/* 본체를 연결할 때도 자리를 남겨, 다음 단계에서 "연결하기"가 움직이지 않게 한다. */}
      {stand || retrying ? (
        <Button className="later" onClick={remote.forgetGadgets}>처음부터 다시</Button>
      ) : (
        <Button className="later" style={{ visibility: gadget === 'stand' ? 'visible' : 'hidden' }} onClick={remote.postponeStand}>
          나중에
        </Button>
      )}
    </main>
  );
}

/** 문장마다 줄을 나눠, 좁은 화면에서도 낱말 사이가 어색하게 끊기지 않게 한다. */
function Help({ lines }: { lines: string[] }) {
  return <p>{lines.map((line) => <span key={line}>{line}</span>)}</p>;
}

/** 처음 고른 기기가 본체인지 베이스인지 불빛으로 확인한다. 불을 켜지 못했으면 잘못 답하지 않게 묻지 않는다. */
export function Check({ light }: { light: CheckLight }) {
  const relighting = light === 'relighting';
  // 불은 켜졌는데 답만 못 받는 기기도 있을 수 있어서, 사용자가 불을 봤으면 묻는 데로 넘어간다.
  const [seen, setSeen] = useState(false);
  if (light !== 'lit' && !seen) {
    return (
      <main className="screen">
        <div className="intro">
          <h1>불을 켜지 못했어요</h1>
          <Help lines={['고른 기기의 전원을 확인하고', '다시 켜기를 누르세요']} />
        </div>
        <Button className="primary" disabled={relighting} focusableWhenDisabled onClick={remote.lightAgain}>
          {relighting ? '불을 켜는 중' : '다시 켜기'}
        </Button>
        <div className="answers">
          <Button className="later" onClick={remote.forgetGadgets}>처음부터 다시</Button>
          <Button className="later" onClick={() => setSeen(true)}>불이 켜져 있어요</Button>
        </div>
      </main>
    );
  }
  return (
    <main className="screen">
      <div className="intro">
        <h1>본체가 빨갛게 켜졌나요?</h1>
        <Help lines={['고른 기기에 불을 켰어요', '본체와 베이스를 구별하려고 해요']} />
      </div>
      <div className="answers">
        <Button className="primary" onClick={() => remote.answerBody(true)}>네</Button>
        <Button className="primary" onClick={() => remote.answerBody(false)}>아니요</Button>
      </div>
    </main>
  );
}
