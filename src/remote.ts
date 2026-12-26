import { BODY_NAME, Device, STAND_NAME, type Link } from './device/device.ts';
import type { Command } from './device/queue.ts';
import { brightCommand, lightCommand, type BasicLight, type Light } from './light/light.ts';
import { loadGadgets, saveGadgets, type SavedGadgets } from './store/gadgets.ts';
import { BLACK, ledCommand, mainColor, paintCommands } from './light/leds.ts';
import { Motion } from './motion/motion.ts';
import { sweep } from './motion/sweep.ts';
import { loadLastLight, saveLastLight } from './store/last-light.ts';
import { loadPower, savePower } from './store/power.ts';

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
  /** 끄기를 눌렀으면 false. 끈 뒤에도 연결은 남는다. */
  on: boolean;
  /** LED가 순서대로 꺼지거나 켜지는 중이면 true */
  sweeping: boolean;
};

const GADGETS: Gadget[] = ['body', 'stand'];
const FIRST_BRIGHT = 80;

let state: RemoteState = {
  body: 'off', stand: 'off', failed: null, unapplied: { body: false, stand: false },
  gadgets: loadGadgets(), light: loadLastLight(), on: loadPower(), sweeping: false,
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

/** 연결된 기기 모두에 보낸다. 명령 줄이 기기마다 따로라서 한쪽이 느려도 다른 쪽은 기다리지 않는다. */
function sendAll(command: Command) {
  for (const device of Object.values(devices)) device.send(command);
}

const motion = new Motion(() => {
  for (const device of Object.values(devices)) device.dropWaiting();
  update({ sweeping: false });
});

/** 그 기기에 켜질 조명. */
const lightOf = (_gadget: Gadget) => state.light;

/** 그 기기를 앱의 지금 상태로 맞춘다. */
function sync(gadget: Gadget) {
  const light = lightOf(gadget);
  if (!state.on) paint(gadget, BLACK);
  else if (light) devices[gadget].send(lightCommand(light));
}

const syncAll = () => GADGETS.forEach(sync);

function paint(gadget: Gadget, color: string) {
  const bright = lightOf(gadget)?.bright ?? FIRST_BRIGHT;
  for (const command of paintCommands(color, bright)) devices[gadget].send(command);
}

function setPower(on: boolean) {
  update({ on });
  savePower(on);
}

/** 순서대로 끄거나 켠다. 켤 때는 대표 색으로 켠 뒤 원래 조명을 보낸다. */
function sweepTo(on: boolean) {
  const colors = GADGETS.map((gadget) => {
    const light = lightOf(gadget);
    return { gadget, lit: light ? mainColor(light) : BLACK };
  });
  setPower(on);
  motion.play(sweep(on ? 'headToFoot' : 'footToHead', {
    start() {
      update({ sweeping: true });
      for (const { gadget, lit } of colors) paint(gadget, on ? BLACK : lit);
    },
    change(led) {
      for (const { gadget, lit } of colors) devices[gadget].send(ledCommand(led, on ? lit : BLACK));
    },
    end() {
      syncAll();
      update({ sweeping: false });
    },
  }));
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
    motion.stop();
    update({ light });
    saveLastLight(light);
    setPower(true);
    syncAll();
    if (state.body !== 'on') remote.connectAll();
  },

  /** 바꾸지 못한 기기에 지금 상태를 다시 보낸다. */
  reapply() {
    const missed = GADGETS.filter((gadget) => state.unapplied[gadget]);
    update({ unapplied: { body: false, stand: false } });
    // 켜지거나 꺼지는 도중이면 남은 순서를 건너뛰고 모두 마지막 모습으로 맞춘다.
    if (motion.stop()) syncAll();
    else missed.forEach(sync);
  },

  /** 발부터 머리까지 끈다. 연결은 남는다. */
  turnOff() {
    sweepTo(false);
  },

  /** 머리부터 발까지 직전 조명을 켠다. */
  turnBackOn() {
    sweepTo(true);
  },

  /** 지금 조명의 밝기를 1~100으로 바꾼다. */
  setBright(bright: number) {
    if (!state.on || !state.light || state.light.bright === bright) return;
    const light = { ...state.light, bright };
    update({ light });
    saveLastLight(light);
    // 켜지는 도중이면 남은 순서를 건너뛰고 새 밝기로 바로 켠다.
    if (motion.stop()) syncAll();
    else sendAll(brightCommand(bright));
  },
};
