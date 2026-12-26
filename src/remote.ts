import { BODY_NAME, Device, STAND_NAME, type Link } from './device/device.ts';
import type { Command } from './device/queue.ts';
import { brightCommand, lightCommand, type BasicLight, type Light } from './light/light.ts';
import { loadLastLight, saveLastLight } from './store/last-light.ts';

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
};

const FIRST_BRIGHT = 80;

let state: RemoteState = { body: 'off', stand: 'off', failed: null, standAnswered: false, light: loadLastLight() };
const listeners = new Set<() => void>();

function update(change: Partial<RemoteState>) {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}

const devices: Record<Gadget, Device> = {
  body: new Device(BODY_NAME, () => update({ body: devices.body.link })),
  stand: new Device(STAND_NAME, () => update({ stand: devices.stand.link })),
};

/** 연결된 기기 모두에 보낸다. 명령 줄이 기기마다 따로라서 한쪽이 느려도 다른 쪽은 기다리지 않는다. */
function sendAll(command: Command) {
  for (const device of Object.values(devices)) device.send(command);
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
      if (state.light) devices[gadget].send(lightCommand(state.light));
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
    const light = { bright: state.light?.bright ?? FIRST_BRIGHT, ...picked };
    sendAll(lightCommand(light));
    update({ light });
    saveLastLight(light);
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
