import '@fontsource-variable/noto-sans-kr/wght.css';
import './screens/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { remote } from './remote.ts';
import { App } from './screens/App.tsx';

remote.start();
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('오프라인용으로 저장하지 못함', error));
}
