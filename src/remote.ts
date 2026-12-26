import { BODY_NAME, Device, type Link } from './device/device.ts';
import { lightCommand, type Light } from './light/light.ts';

type RemoteState = {
  body: Link;
  /** 방금 연결하지 못했으면 true */
  connectFailed: boolean;
  /** 지금 켜진 조명. 앱을 열고 아직 고르지 않았으면 null */
  light: Light | null;
};

let state: RemoteState = { body: 'off', connectFailed: false, light: null };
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

  turnOn(light: Light) {
    body.send(lightCommand(light));
    update({ light });
  },
};
