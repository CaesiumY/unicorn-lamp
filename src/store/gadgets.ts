import { readStored } from './stored.ts';

const KEY = 'linked-gadgets';
/** 본체와 베이스를 따로 저장하던 첫 버전의 기록. 첫 버전으로 되돌려도 쓸 수 있게 지우지 않는다. */
const FIRST_VERSION_KEY = 'gadgets';
/** 첫 버전은 이름을 저장하지 않았고, 이 두 대만 연결할 수 있었다. */
const FIRST_VERSION_NAMES = { body: '632-221bedd30f4f8', stand: '632-2214e0e594727' };

export type SavedGadget = {
  /** 블루투스 이름. 다른 기기와 같을 수도 있다. */
  name: string;
  /** 휴대폰이 기기마다 붙인 값. 모르면 null */
  id: string | null;
  /** 설정에서 직접 끊었으면 true. 저절로 다시 연결하지 않는다. */
  closed: boolean;
};

function readGadget(value: any): SavedGadget | null {
  if (typeof value?.name !== 'string' || !value.name) return null;
  return { name: value.name, id: typeof value.id === 'string' ? value.id : null, closed: value.closed === true };
}

function loadFirstVersion(): SavedGadget[] {
  const saved = readStored(FIRST_VERSION_KEY) as any;
  return (['body', 'stand'] as const)
    .filter((key) => saved?.[key]?.known === true)
    .map((key) => ({ name: FIRST_VERSION_NAMES[key], id: null, closed: saved[key].closed === true }));
}

/** 써 온 기기를 연결한 순서대로 읽는다. 읽을 수 없는 것은 건너뛴다. */
export function loadGadgets(): SavedGadget[] {
  if (localStorage.getItem(KEY) === null) return loadFirstVersion();
  const saved = readStored(KEY);
  return Array.isArray(saved) ? saved.map(readGadget).filter((gadget) => gadget !== null) : [];
}

export function saveGadgets(gadgets: SavedGadget[]) {
  localStorage.setItem(KEY, JSON.stringify(gadgets));
}
