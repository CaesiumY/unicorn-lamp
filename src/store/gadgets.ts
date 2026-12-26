const KEY = 'gadgets';

type SavedGadget = {
  /** 한 번이라도 연결했거나 휴대폰이 허락해 두었으면 true */
  known: boolean;
  /** 설정에서 직접 끊었으면 true. 저절로 다시 연결하지 않는다. */
  closed: boolean;
};

export type SavedGadgets = {
  body: SavedGadget;
  stand: SavedGadget;
  /** 베이스 연결을 "나중에"로 미뤘으면 true. 앱을 열 때마다 묻지 않는다. */
  standPostponed: boolean;
};

export function loadGadgets(): SavedGadgets {
  let saved: any = null;
  try {
    saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  } catch {
    // 못 읽으면 처음 쓰는 것으로 친다.
  }
  const gadget = (value: any): SavedGadget => ({ known: value?.known === true, closed: value?.closed === true });
  return { body: gadget(saved?.body), stand: gadget(saved?.stand), standPostponed: saved?.standPostponed === true };
}

export function saveGadgets(gadgets: SavedGadgets) {
  localStorage.setItem(KEY, JSON.stringify(gadgets));
}
