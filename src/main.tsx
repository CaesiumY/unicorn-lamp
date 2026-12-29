import '@fontsource-variable/noto-sans-kr/wght.css';
import './screens/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { remote } from './remote.ts';
import { App } from './screens/App.tsx';
import { isOldAddress, NEW_ADDRESS } from './screens/Moved.tsx';

if (isOldAddress() && remote.getState().saved.length === 0) {
  // Vercel 설정으로 넘기면, 이미 쓰던 휴대폰은 서비스 워커를 새로 받지 못해 저장된 옛 앱에 머문다.
  location.replace(NEW_ADDRESS);
} else {
  // 옛 주소에서 안내가 떠 있는 동안 기기를 붙잡으면, 새 주소의 앱이 그 기기에 연결하지 못한다.
  if (!isOldAddress()) remote.start();
  createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
}

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('오프라인용으로 저장하지 못함', error));
}
