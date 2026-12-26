import { readStored } from './stored.ts';

const KEY = 'gadgets';

// 이름을 저장하지 않던 때에 쓰던 기기. 그때의 휴대폰이 다시 고르지 않고 이어 쓰게 한다.
const FIRST_NAMES = { body: '632-221bedd30f4f8', stand: '632-2214e0e594727' };

type SavedGadget = {
  /** 한 번이라도 연결했거나 휴대폰이 허락해 두었으면 true */
  known: boolean;
  /** 설정에서 직접 끊었으면 true. 저절로 다시 연결하지 않는다. */
  closed: boolean;
  /** 고른 기기의 블루투스 이름. 이름 없는 기기면 빈 글자 */
  name: string;
};

export type SavedGadgets = {
  body: SavedGadget;
  stand: SavedGadget;
  /** 베이스 연결을 "나중에"로 미뤘으면 true. 앱을 열 때마다 묻지 않는다. */
  standPostponed: boolean;
};

export function loadGadgets(): SavedGadgets {
  const saved = readStored(KEY) as any;
  const gadget = (value: any, firstName: string): SavedGadget => ({
    known: value?.known === true,
    closed: value?.closed === true,
    name: typeof value?.name === 'string' ? value.name : firstName,
  });
  return { body: gadget(saved?.body, FIRST_NAMES.body), stand: gadget(saved?.stand, FIRST_NAMES.stand), standPostponed: saved?.standPostponed === true };
}

export function saveGadgets(gadgets: SavedGadgets) {
  localStorage.setItem(KEY, JSON.stringify(gadgets));
}
