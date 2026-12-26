import { readStored } from './stored.ts';

const KEY = 'gadgets';

type SavedGadget = {
  /** 본체인지 베이스인지 정해서 연결한 적이 있으면 true */
  known: boolean;
  /** 블루투스 이름. known이 아니면 null */
  name: string | null;
  /** 휴대폰이 기기마다 붙인 값. 저장하지 않던 때의 기록이면 null */
  id: string | null;
  /** 설정에서 직접 끊었으면 true. 저절로 다시 연결하지 않는다. */
  closed: boolean;
};

export type SavedGadgets = {
  body: SavedGadget;
  stand: SavedGadget;
  /** 베이스 연결을 "나중에"로 미뤘으면 true. 앱을 열 때마다 묻지 않는다. */
  standPostponed: boolean;
};

/** 어느 쪽인지 아는 이름. 이름을 저장하지 않던 첫 버전은 이 두 대만 연결할 수 있었다. */
export const KNOWN_NAMES = { body: '632-221bedd30f4f8', stand: '632-2214e0e594727' };

export const NO_GADGETS: SavedGadgets = {
  body: { known: false, name: null, id: null, closed: false },
  stand: { known: false, name: null, id: null, closed: false },
  standPostponed: false,
};

/** 본체도 베이스도 정하지 않았으면 true. 이때 연결된 기기는 어느 쪽인지 확인하는 중이다. */
export const isUnsorted = ({ body, stand }: SavedGadgets) => !body.known && !stand.known;

/** 이름만 보고 본체인지 베이스인지 알려 준다. 모르는 이름이면 null */
export function gadgetNamed(name: string | null) {
  if (name === KNOWN_NAMES.body) return 'body';
  return name === KNOWN_NAMES.stand ? 'stand' : null;
}

export function loadGadgets(): SavedGadgets {
  const saved = readStored(KEY) as any;
  const gadget = (key: 'body' | 'stand'): SavedGadget => {
    const value = saved?.[key];
    if (value?.known !== true) return NO_GADGETS[key];
    const name = value.name === undefined ? KNOWN_NAMES[key] : value.name;
    // 이름이 깨졌으면 어느 기기인지 알 수 없으니 다시 고르게 한다.
    if (typeof name !== 'string' || !name) return NO_GADGETS[key];
    return { known: true, name, id: typeof value.id === 'string' ? value.id : null, closed: value.closed === true };
  };
  return { body: gadget('body'), stand: gadget('stand'), standPostponed: saved?.standPostponed === true };
}

export function saveGadgets(gadgets: SavedGadgets) {
  localStorage.setItem(KEY, JSON.stringify(gadgets));
}
