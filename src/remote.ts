import { BODY_NAME, Device, type Link } from './device/device.ts';
import { brightCommand, lightCommand, type BasicLight, type Light } from './light/light.ts';
import { loadLastLight, saveLastLight } from './store/last-light.ts';

type RemoteState = {
  body: Link;
  /** 방금 연결하지 못했으면 true */
  connectFailed: boolean;
  /** 마지막에 켠 조명. 한 번도 고르지 않았으면 null */
  light: Light | null;
};

const FIRST_BRIGHT = 80;

let state: RemoteState = { body: 'off', connectFailed: false, light: loadLastLight() };
const listeners = new Set<() => void>();

function update(change: Partial<RemoteState>) {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}

const body = new Device(BODY_NAME, () => update({ body: body.link }));

/** 화면이 하는 요청은 모두 여기로 온다. 화면은 명령의 바이트를 모른다. */
export const remote = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  getState: () => state,

  async connectBody() {
    update({ connectFailed: false });
    try {
      await body.choose();
    } catch (error) {
      console.warn(error);
      update({ connectFailed: true });
    }
  },

  turnOn(picked: BasicLight | Light) {
    const light = { bright: state.light?.bright ?? FIRST_BRIGHT, ...picked };
    body.send(lightCommand(light));
    update({ light });
    saveLastLight(light);
  },

  /** 지금 조명의 밝기를 1~100으로 바꾼다. */
  setBright(bright: number) {
    if (!state.light || state.light.bright === bright) return;
    const light = { ...state.light, bright };
    body.send(brightCommand(bright));
    update({ light });
    saveLastLight(light);
  },
};
