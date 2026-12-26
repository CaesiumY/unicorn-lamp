import { Button } from '@base-ui/react/button';
import type { Link } from '../device/device.ts';
import { Alert } from './Alert.tsx';
import { remote, type Gadget } from '../remote.ts';

const COPY = {
  body: { title: '본체를 연결해 주세요', help: '전원을 켜고 휴대폰을 가까이 두세요. 기기가 두 개 보이면 아무거나 골라도 돼요' },
  stand: { title: '베이스도 연결할까요?', help: '본체는 연결됐어요' },
};

type Props = {
  gadget: Gadget;
  link: Link;
  failed: boolean;
  /** 처음 고른 것이 베이스여서 본체가 남았으면 true */
  standFirst?: boolean;
};

export function First({ gadget, link, failed, standFirst = false }: Props) {
  const { title } = COPY[gadget];
  const help = standFirst ? '베이스는 연결됐어요. 본체의 전원을 켜 주세요' : COPY[gadget].help;
  const connecting = link === 'connecting' || link === 'retrying';
  return (
    <main className="screen">
      <div className="intro">
        <h1>{title}</h1>
        <p>{help}</p>
        {failed && <p role="alert">연결하지 못했어요. 다시 눌러 주세요</p>}
      </div>
      <Button className="primary" disabled={connecting} focusableWhenDisabled onClick={() => remote.connect(gadget)}>
        {connecting ? '연결하는 중' : '연결하기'}
      </Button>
      {/* 본체를 연결할 때도 자리를 남겨, 다음 단계에서 "연결하기"가 움직이지 않게 한다. */}
      {standFirst || (gadget === 'body' && link === 'retrying') ? (
        <Button className="later" onClick={remote.forgetGadgets}>처음부터 다시</Button>
      ) : (
        <Button className="later" style={{ visibility: gadget === 'stand' ? 'visible' : 'hidden' }} onClick={remote.postponeStand}>
          나중에
        </Button>
      )}
    </main>
  );
}

/** 처음 고른 기기가 본체인지 베이스인지 불빛으로 확인한다. */
export function Check({ unlit }: { /** 불을 켜지 못했으면 true */ unlit: boolean }) {
  return (
    <main className="screen">
      {unlit && <Alert text="불을 켜지 못했어요" action="다시 켜기" onAct={remote.reapply} />}
      <div className="intro">
        <h1>본체가 빨갛게 켜졌나요?</h1>
        <p>{unlit ? '불이 켜진 뒤에 답해 주세요' : '본체와 베이스를 구별하려고 불을 켰어요'}</p>
      </div>
      <Button className="primary" onClick={() => remote.answerBody(true)}>네</Button>
      <Button className="later" onClick={() => remote.answerBody(false)}>아니요</Button>
    </main>
  );
}
