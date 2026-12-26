import { useSyncExternalStore } from 'react';
import { canUseBluetooth } from '../device/device.ts';
import { remote } from '../remote.ts';
import { First } from './First.tsx';
import { Home } from './Home.tsx';
import { Notice } from './Notice.tsx';

export function App() {
  const { body, connectFailed, light } = useSyncExternalStore(remote.subscribe, remote.getState);
  if (!canUseBluetooth()) {
    return <Notice title="이 브라우저에서는 쓸 수 없어요" help="안드로이드 휴대폰의 Chrome에서 열어 주세요" />;
  }
  if (body === 'on') return <Home light={light} />;
  return <First connecting={body === 'connecting'} failed={connectFailed} />;
}
