import type { Picking } from '../remote.ts';

/** 고르는 창에서 고른 결과로 알릴 말. 연결하는 중에는 알릴 것이 없다. */
export const PICKING_TEXT: Record<Picking, string> = { connecting: '', failed: '연결하지 못했어요', already: '이미 연결한 기기예요' };
