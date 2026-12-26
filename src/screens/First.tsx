import { Button } from '@base-ui/react/button';
import { remote } from '../remote.ts';

export function First({ connecting, failed }: { connecting: boolean; failed: boolean }) {
  return (
    <main className="screen">
      <div className="intro">
        <h1>본체를 연결해 주세요</h1>
        <p>전원을 켜고 휴대폰을 가까이 두세요</p>
        {failed && <p role="alert">연결하지 못했어요. 다시 눌러 주세요</p>}
      </div>
      <Button className="primary" disabled={connecting} focusableWhenDisabled onClick={remote.connectBody}>
        {connecting ? '연결하는 중' : '연결하기'}
      </Button>
    </main>
  );
}
