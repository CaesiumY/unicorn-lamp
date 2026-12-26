import { Button } from '@base-ui/react/button';
import type { Link } from '../device/device.ts';
import { remote, type Gadget } from '../remote.ts';

const COPY = {
  body: { title: '본체를 연결해 주세요', help: '전원을 켜고 휴대폰을 가까이 두세요' },
  stand: { title: '베이스도 연결할까요?', help: '본체는 연결됐어요' },
};

/** 다른 쪽 기기를 골랐을 때의 안내. */
export const WRONG = {
  body: '베이스를 골랐어요. 본체를 골라 주세요',
  stand: '본체를 골랐어요. 베이스를 골라 주세요',
};

export function First({ gadget, link, failed, wrong }: { gadget: Gadget; link: Link; failed: boolean; wrong: boolean }) {
  const { title, help } = COPY[gadget];
  const connecting = link === 'connecting' || link === 'retrying';
  return (
    <main className="screen">
      <div className="intro">
        <h1>{title}</h1>
        <p>{help}</p>
        {failed && <p role="alert">연결하지 못했어요. 다시 눌러 주세요</p>}
        {wrong && <p role="alert">{WRONG[gadget]}</p>}
      </div>
      {wrong && <Button className="later" onClick={() => remote.connectAnyway(gadget)}>그래도 연결</Button>}
      <Button className="primary" disabled={connecting} focusableWhenDisabled onClick={() => remote.connect(gadget)}>
        {connecting ? '연결하는 중' : wrong ? '다시 고르기' : '연결하기'}
      </Button>
      {/* 본체를 연결할 때도 자리를 남겨, 다음 단계에서 "연결하기"가 움직이지 않게 한다. */}
      <Button className="later" style={{ visibility: gadget === 'stand' ? 'visible' : 'hidden' }} onClick={remote.postponeStand}>
        나중에
      </Button>
    </main>
  );
}
