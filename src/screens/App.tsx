import { useSyncExternalStore } from 'react';
import { canUseBluetooth } from '../device/device.ts';
import { remote } from '../remote.ts';
import { First } from './First.tsx';
import { Home } from './Home.tsx';
import { useScreen } from './navigation.ts';
import { Notice } from './Notice.tsx';
import { Settings } from './Settings.tsx';

export function App() {
  const state = useSyncExternalStore(remote.subscribe, remote.getState);
  const { body, stand, failed, unapplied, gadgets, light, on, sweeping } = state;
  const screen = useScreen();
  if (!canUseBluetooth()) {
    return <Notice title="이 브라우저에서는 쓸 수 없어요" help="안드로이드 휴대폰의 Chrome에서 열어 주세요" />;
  }
  if (screen === 'settings') return <Settings links={{ body, stand }} failed={failed} />;
  if (!gadgets.body.known) return <First gadget="body" link={body} failed={failed === 'body'} />;
  if (body === 'on' && !gadgets.stand.known && !gadgets.standPostponed) return <First gadget="stand" link={stand} failed={failed === 'stand'} />;
  return (
    <Home
      light={light}
      on={on}
      sweeping={sweeping}
      body={body}
      stand={stand}
      standWanted={gadgets.stand.known && !gadgets.stand.closed}
      unapplied={unapplied.body || unapplied.stand}
    />
  );
}
