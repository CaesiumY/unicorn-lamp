import { useSyncExternalStore } from 'react';

/** 첫 화면 위에 여는 화면. */
type Screen = 'settings' | 'make' | 'edit' | 'timer';

// 여는 화면을 브라우저 기록에 쌓아, 휴대폰의 뒤로 가기가 앱을 나가지 않고 앞 화면으로 돌아가게 한다.
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());
window.addEventListener('popstate', notify);

// 만들거나 고치다가 앱이 새로 열리면 고르던 것이 없으니, 첫 화면에서 다시 시작한다.
if (['make', 'edit'].includes(history.state?.screen)) history.replaceState(null, '');

const current = (): Screen | null => history.state?.screen ?? null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** 지금 열린 화면. 첫 화면이면 null */
export const useScreen = () => useSyncExternalStore(subscribe, current);

export function openScreen(screen: Screen) {
  history.pushState({ screen }, '');
  notify();
}

export const goBack = () => history.back();
