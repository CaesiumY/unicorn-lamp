import { BODY_NAME, Device, STAND_NAME, type Link } from './device/device.ts';
import { changeCommands, lightCommand, type BasicLight, type Light, type SavedLight } from './light/light.ts';
import { loadLastLight, saveLastLight } from './store/last-light.ts';
import { loadSavedLights, storeSavedLights } from './store/saved-lights.ts';

export type Gadget = 'body' | 'stand';

type RemoteState = {
  body: Link;
  stand: Link;
  /** 방금 연결하지 못한 기기 */
  failed: Gadget | null;
  /** 베이스를 연결했거나 "나중에"를 눌렀으면 true */
  standAnswered: boolean;
  /** 마지막에 켠 조명. 한 번도 고르지 않았으면 null */
  light: Light | null;
  /** light를 한쪽에만 켰을 때 다른 쪽에 켜져 있는 조명 */
  apart: Light | null;
  /** 만드는 중이라 아직 저장하지 않은 조명. 실물에는 이것이 보인다. */
  draft: Light | null;
  /** 내 조명 */
  saved: SavedLight[];
};

const FIRST_BRIGHT = 80;

let state: RemoteState = {
  body: 'off', stand: 'off', failed: null, standAnswered: false,
  ...loadLastLight(), draft: null, saved: loadSavedLights(),
};
const listeners = new Set<() => void>();

function update(change: Partial<RemoteState>) {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}

const devices: Record<Gadget, Device> = {
  body: new Device(BODY_NAME, () => update({ body: devices.body.link })),
  stand: new Device(STAND_NAME, () => update({ stand: devices.stand.link })),
};

const GADGETS = ['body', 'stand'] as const;

const covers = ({ target }: Light, gadget: Gadget) =>
  target === '함께' || target === (gadget === 'body' ? '본체만' : '베이스만');

/** 만드는 중인 조명을 빼고, 그 기기에 켜 둔 조명. */
const keptLightOf = (gadget: Gadget) => (!state.light || covers(state.light, gadget) ? state.light : state.apart);

/** 그 기기에 지금 보여야 하는 조명. */
const lightOf = (gadget: Gadget) => (state.draft && covers(state.draft, gadget) ? state.draft : keptLightOf(gadget));

/** 상태를 바꾸고, 보여야 하는 조명이 달라진 기기에만 달라진 만큼 보낸다. */
function change(next: Partial<RemoteState>) {
  const before = GADGETS.map(lightOf);
  update(next);
  GADGETS.forEach((gadget, i) => {
    for (const command of changeCommands(before[i], lightOf(gadget))) devices[gadget].send(command);
  });
}

/** light를 켜면 양쪽에 무엇이 남는지. 한쪽에만 켜면 다른 쪽은 켜져 있던 조명 그대로다. */
function lightsWith(light: Light) {
  const other = GADGETS.find((gadget) => !covers(light, gadget));
  return { light, apart: other ? keptLightOf(other) : null };
}

/** 화면이 하는 요청은 모두 여기로 온다. 화면은 명령의 바이트를 모른다. */
export const remote = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  getState: () => state,

  async connect(gadget: Gadget) {
    update({ failed: null });
    try {
      if (!(await devices[gadget].choose())) return;
      if (gadget === 'stand') update({ standAnswered: true });
      // 늦게 연결한 기기도 지금 켜진 조명을 따라간다.
      const light = lightOf(gadget);
      if (light) devices[gadget].send(lightCommand(light));
    } catch (error) {
      console.warn(error);
      update({ failed: gadget });
    }
  },

  disconnect(gadget: Gadget) {
    devices[gadget].disconnect();
  },

  postponeStand() {
    update({ standAnswered: true, failed: null });
  },

  turnOn(picked: BasicLight | Light) {
    const light: Light = { bright: state.light?.bright ?? FIRST_BRIGHT, target: '함께', ...picked };
    update(lightsWith(light));
    // 이미 켜진 조명을 다시 눌러도 보낸다.
    for (const gadget of GADGETS) if (covers(light, gadget)) devices[gadget].send(lightCommand(light));
    saveLastLight(state);
  },

  /** 지금 조명의 밝기를 1~100으로 바꾼다. */
  setBright(bright: number) {
    if (!state.light || state.light.bright === bright) return;
    change({ light: { ...state.light, bright } });
    saveLastLight(state);
  },

  /** 만드는 중인 조명을 실물에 보여 준다. 마지막 조명은 그대로 기억한다. */
  preview(draft: Light) {
    change({ draft });
  },

  /** 저장하지 않고 나간다. 보여 주기 전 조명으로 돌아가고, 켜 둔 조명이 없던 기기는 꺼진다. */
  stopPreview() {
    change({ draft: null });
  },

  /** 만든 조명을 내 조명 맨 뒤에 넣고 켜 둔다. */
  saveNew(light: Light) {
    const added = { ...light, id: crypto.randomUUID() };
    const saved = [...state.saved, added];
    change({ ...lightsWith(added), draft: null, saved });
    saveLastLight(state);
    storeSavedLights(saved);
  },
};
