import { BODY_NAME, Device, STAND_NAME, type Link } from './device/device.ts';
import type { Command } from './device/queue.ts';
import { brightCommand, lightCommand, type BasicLight, type Light, type ShowName } from './light/light.ts';
import { BLACK, ledCommand, mainColor, paintCommands } from './light/leds.ts';
import { Motion } from './motion/motion.ts';
import { show } from './motion/show.ts';
import { sweep } from './motion/sweep.ts';
import { loadLastLight, saveLastLight } from './store/last-light.ts';
import { loadPower, savePower } from './store/power.ts';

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
  /** 끄기를 눌렀으면 false. 끈 뒤에도 연결은 남는다. */
  on: boolean;
  /** LED가 순서대로 꺼지거나 켜지는 중이면 true */
  sweeping: boolean;
  /** 본체에서 연출이 도는 중이면 몇 번째로 튼 것인지, 아니면 0 */
  showing: number;
};

const FIRST_BRIGHT = 80;

let state: RemoteState = {
  body: 'off', stand: 'off', failed: null, standAnswered: false, light: loadLastLight(), on: loadPower(), sweeping: false,
  showing: 0,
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

/** 연결된 기기 모두에 보낸다. 명령 줄이 기기마다 따로라서 한쪽이 느려도 다른 쪽은 기다리지 않는다. */
function sendAll(command: Command) {
  for (const device of Object.values(devices)) device.send(command);
}

const GADGETS = Object.keys(devices) as Gadget[];

const motion = new Motion(() => {
  for (const device of Object.values(devices)) device.dropWaiting();
  update({ sweeping: false, showing: 0 });
});

/** 그 기기에 켜질 조명. */
const lightOf = (_gadget: Gadget) => state.light;

/** 그 기기를 앱의 지금 상태로 맞춘다. 연출은 되풀이하지 않고 마지막 모습으로 켠다. */
function sync(gadget: Gadget) {
  // 남은 순서가 마지막 모습을 덮지 않게 한다.
  if (gadget === 'body' && state.showing) update({ showing: 0 });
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

let shows = 0;

/** 본체에서 연출을 처음부터 돌린다. 베이스는 마지막 색으로 바로 켠다. */
function perform(name: ShowName) {
  motion.play(show(name, {
    start(color) {
      update({ showing: ++shows });
      paint('body', color);
      sync('stand');
    },
    change(led, color) {
      if (state.showing) devices.body.send(ledCommand(led, color));
    },
    end() {
      if (state.showing) sync('body');
    },
  }));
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
      sync(gadget);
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
    motion.stop();
    update({ light });
    saveLastLight(light);
    setPower(true);
    if (light.kind === '연출') perform(light.name);
    else syncAll();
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
