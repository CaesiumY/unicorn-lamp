import { BODY_NAME, Device, STAND_NAME, type Link } from './device/device.ts';
import type { Command } from './device/queue.ts';
import { brightCommand, lightCommand, type BasicLight, type Light } from './light/light.ts';
import { loadGadgets, saveGadgets, type SavedGadgets } from './store/gadgets.ts';
import { loadLastLight, saveLastLight } from './store/last-light.ts';

export type Gadget = 'body' | 'stand';

type RemoteState = {
  body: Link;
  stand: Link;
  /** 방금 사용자가 눌렀지만 연결하지 못한 기기 */
  failed: Gadget | null;
  /** 연결은 되어 있지만 조명을 바꾸지 못한 기기 */
  unapplied: Record<Gadget, boolean>;
  gadgets: SavedGadgets;
  /** 마지막에 켠 조명. 한 번도 고르지 않았으면 null */
  light: Light | null;
};

const GADGETS: Gadget[] = ['body', 'stand'];
const FIRST_BRIGHT = 80;

let state: RemoteState = {
  body: 'off', stand: 'off', failed: null, unapplied: { body: false, stand: false },
  gadgets: loadGadgets(), light: loadLastLight(),
};
const listeners = new Set<() => void>();

function update(change: Partial<RemoteState>) {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}

const devices: Record<Gadget, Device> = {
  body: new Device(BODY_NAME, () => follow('body')),
  stand: new Device(STAND_NAME, () => follow('stand')),
};

function remember(change: Partial<SavedGadgets>) {
  const gadgets = { ...state.gadgets, ...change };
  update({ gadgets });
  saveGadgets(gadgets);
}

/** 기기의 연결이나 답이 바뀌면 화면에 옮기고, 새로 연결됐으면 지금 상태로 맞춘다. */
function follow(gadget: Gadget) {
  const { link, failing } = devices[gadget];
  const connected = link === 'on' && state[gadget] !== 'on';
  update({ [gadget]: link, unapplied: { ...state.unapplied, [gadget]: failing } });
  if (!connected) return;
  if (state.failed === gadget) update({ failed: null });
  remember({ [gadget]: { known: true, closed: false } });
  sync(gadget);
}

/** 그 기기에 켜져 있어야 할 조명 */
const lightOf = (_gadget: Gadget) => state.light;

/** 연결된 기기 하나를 앱의 지금 상태에 맞춘다. */
function sync(gadget: Gadget) {
  const light = lightOf(gadget);
  if (light) devices[gadget].send(lightCommand(light));
}

/** 연결된 기기 모두에 보낸다. 명령 줄이 기기마다 따로라서 한쪽이 느려도 다른 쪽은 기다리지 않는다. */
function sendAll(command: Command) {
  for (const device of Object.values(devices)) device.send(command);
}

/**
 * 고르는 창 없이 지금 다시 연결해 보고, 연결됐는지 알려 준다.
 * 사용자가 직접 끊었거나 휴대폰이 기억하지 못하는 기기면 시도하지 않고 false.
 */
export async function reconnect(gadget: Gadget) {
  return !state.gadgets[gadget].closed && devices[gadget].reconnect();
}

async function recall(gadget: Gadget) {
  const { known, closed } = state.gadgets[gadget];
  if (!(await devices[gadget].recall(known && !closed))) return;
  remember({ [gadget]: { known: true, closed } });
  await reconnect(gadget);
}

/** 화면이 하는 요청은 모두 여기로 온다. 화면은 명령의 바이트를 모른다. */
export const remote = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  getState: () => state,

  /** 앱을 열 때 한 번 부른다. 기억한 기기에 연결하고, 앱으로 돌아올 때마다 끊긴 기기에 바로 시도한다. */
  start() {
    for (const gadget of GADGETS) void recall(gadget);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') for (const gadget of GADGETS) void reconnect(gadget);
    });
  },

  /** 사용자가 눌러서 연결한다. 기억하지 못하는 기기면 고르는 창을 띄우므로, 누른 자리에서 바로 불러야 한다. */
  async connect(gadget: Gadget) {
    const device = devices[gadget];
    if (device.link === 'connecting') return;
    update({ failed: null });
    try {
      if (!device.remembered) await device.choose();
      else if (!(await device.reconnect()) && device.link === 'lost') update({ failed: gadget });
    } catch (error) {
      console.warn(error);
      update({ failed: gadget });
    }
  },

  /** 본체를 연결하고, 베이스도 고르는 창 없이 되면 함께 연결한다. */
  connectAll() {
    void remote.connect('body');
    void reconnect('stand');
  },

  disconnect(gadget: Gadget) {
    remember({ [gadget]: { known: true, closed: true } });
    devices[gadget].disconnect();
  },

  postponeStand() {
    update({ failed: null });
    remember({ standPostponed: true });
  },

  /** 본체가 끊겨 있으면 연결부터 한다. 연결되면 sync가 이 조명을 켠다. */
  turnOn(picked: BasicLight | Light) {
    const light = { bright: state.light?.bright ?? FIRST_BRIGHT, ...picked };
    sendAll(lightCommand(light));
    update({ light });
    saveLastLight(light);
    if (state.body !== 'on') remote.connectAll();
  },

  /** 바꾸지 못한 기기에 지금 상태를 다시 보낸다. */
  reapply() {
    const missed = GADGETS.filter((gadget) => state.unapplied[gadget]);
    update({ unapplied: { body: false, stand: false } });
    missed.forEach(sync);
  },

  /** 지금 조명의 밝기를 1~100으로 바꾼다. */
  setBright(bright: number) {
    if (!state.light || state.light.bright === bright) return;
    const light = { ...state.light, bright };
    sendAll(brightCommand(bright));
    update({ light });
    saveLastLight(light);
  },
};
