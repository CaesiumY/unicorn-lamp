import { useState, useSyncExternalStore } from 'react';
import { canUseBluetooth } from '../device/device.ts';
import { remote } from '../remote.ts';
import { First } from './First.tsx';
import { Home, MINE } from './Home.tsx';
import { Make } from './Make.tsx';
import { useScreen } from './navigation.ts';
import { Notice } from './Notice.tsx';
import { Settings } from './Settings.tsx';

export function App() {
  const { body, stand, failed, standAnswered, light, on, sweeping, saved } = useSyncExternalStore(remote.subscribe, remote.getState);
  const screen = useScreen();
  // 다른 화면에 다녀와도 보던 목록이 그대로 있게 여기에 둔다.
  const [list, setList] = useState<string | null>(null);
  if (!canUseBluetooth()) {
    return <Notice title="이 브라우저에서는 쓸 수 없어요" help="안드로이드 휴대폰의 Chrome에서 열어 주세요" />;
  }
  if (screen === 'settings') return <Settings links={{ body, stand }} failed={failed} />;
  if (screen === 'make') return <Make onSaved={() => setList(MINE)} />;
  // 휴대폰의 앞으로 가기로 다시 열릴 수 있어서, 고칠 조명이 켜져 있는지 한 번 더 본다.
  if (screen === 'edit' && light && on) return <Make editing={light} onSaved={() => setList(MINE)} />;
  if (body !== 'on') return <First gadget="body" link={body} failed={failed === 'body'} />;
  if (stand !== 'on' && !standAnswered) return <First gadget="stand" link={stand} failed={failed === 'stand'} />;
  return (
    <Home
      light={light}
      on={on}
      sweeping={sweeping}
      saved={saved}
      standOn={stand === 'on'}
      list={list}
      onList={setList}
    />
  );
}
