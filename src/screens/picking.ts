import { useEffect } from 'react';
import { remote, type Picking } from '../remote.ts';

/** 고르는 창에서 고른 결과로 알릴 말. 연결하는 중에는 알릴 것이 없다. */
export const PICKING_TEXT: Record<Picking, string> = { connecting: '', failed: '연결하지 못했어요', already: '이미 연결한 기기예요' };

/** 알린 말이 다음 화면까지 따라가지 않게, 알리는 화면을 떠날 때 치운다. */
export const useNotices = () => useEffect(() => remote.clearNotices, []);
