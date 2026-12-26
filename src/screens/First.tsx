import { Button } from '@base-ui/react/button';
import { remote, type Picking } from '../remote.ts';

/** 써 온 기기가 없을 때 처음 보이는 화면. */
export function First({ picking }: { picking: Picking | null }) {
  const connecting = picking === 'connecting';
  return (
    <main className="screen">
      <div className="intro">
        <h1>기기를 연결해 주세요</h1>
        <p><span>전원을 켜고 연결하기를 누르세요</span> <span>632-로 시작하는 기기를 고르면 돼요</span></p>
        {picking === 'failed' && <p role="alert"><span>연결하지 못했어요</span> <span>다시 눌러 주세요</span></p>}
      </div>
      <Button className="primary" disabled={connecting} focusableWhenDisabled onClick={remote.pick}>
        {connecting ? '연결하는 중' : '연결하기'}
      </Button>
    </main>
  );
}
