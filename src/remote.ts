import { BODY_NAME, Device, STAND_NAME, type Link } from './device/device.ts';
import { BLACK, ledCommand, mainColor, paintCommands } from './light/leds.ts';
import { changeCommands, idOf, lightCommand, type BasicLight, type Light, type SavedLight } from './light/light.ts';
import { Motion } from './motion/motion.ts';
import { playlist } from './motion/playlist.ts';
import { sweep } from './motion/sweep.ts';
import { loadLastLight, saveLastLight } from './store/last-light.ts';
import { loadPower, savePower } from './store/power.ts';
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
  /** 끄기를 눌렀으면 false. 끈 뒤에도 연결은 남는다. */
  on: boolean;
  /** LED가 순서대로 꺼지거나 켜지는 중이면 true */
  sweeping: boolean;
  /** 이어서 재생 중이면 true */
  playing: boolean;
};

const FIRST_BRIGHT = 80;

let state: RemoteState = {
  body: 'off', stand: 'off', failed: null, standAnswered: false,
  ...loadLastLight(), draft: null, saved: loadSavedLights(), on: loadPower(), sweeping: false, playing: false,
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

const GADGETS = Object.keys(devices) as Gadget[];

const motion = new Motion(() => {
  for (const device of Object.values(devices)) device.dropWaiting();
  update({ sweeping: false, playing: false });
});

const covers = ({ target }: Light, gadget: Gadget) =>
  target === '함께' || target === (gadget === 'body' ? '본체만' : '베이스만');

const isPreviewing = (gadget: Gadget) => state.draft !== null && covers(state.draft, gadget);

/** 만드는 중인 조명을 빼고, 그 기기에 켜 둔 조명. */
const keptLightOf = (gadget: Gadget) => (!state.light || covers(state.light, gadget) ? state.light : state.apart);

/** 그 기기에 켜질 조명. */
const lightOf = (gadget: Gadget) => (isPreviewing(gadget) ? state.draft : keptLightOf(gadget));

/** 꺼 둔 채 조명을 만들면, 그 조명이 갈 기기만 잠시 켜진다. */
const isLit = (gadget: Gadget) => state.on || isPreviewing(gadget);

/** 그 기기를 앱의 지금 상태로 맞춘다. */
function sync(gadget: Gadget) {
  const light = lightOf(gadget);
  if (!isLit(gadget)) paint(gadget, BLACK);
  else if (light) devices[gadget].send(lightCommand(light));
}

const syncAll = () => GADGETS.forEach(sync);

function paint(gadget: Gadget, color: string) {
  const bright = lightOf(gadget)?.bright ?? FIRST_BRIGHT;
  for (const command of paintCommands(color, bright)) devices[gadget].send(command);
}

/**
 * 상태를 바꾸고, 보여야 하는 조명이 달라진 기기에만 달라진 만큼 보낸다.
 * mixed는 움직임이 도중에 멈춰 LED가 섞여 있으면 true. 달라지지 않은 기기도 통째로 다시 맞춘다.
 * again은 이미 켜져 있어도 다시 보낼 조명이다.
 */
function apply(next: Partial<RemoteState>, mixed: boolean, again?: Light) {
  const shownOn = (gadget: Gadget) => (isLit(gadget) ? lightOf(gadget) : null);
  const before = GADGETS.map(shownOn);
  update(next);
  GADGETS.forEach((gadget, i) => {
    const light = shownOn(gadget);
    if (light) {
      const commands = mixed || light === again ? [lightCommand(light)] : changeCommands(before[i], light);
      for (const command of commands) devices[gadget].send(command);
    } else if (mixed || before[i]) {
      paint(gadget, BLACK);
    }
  });
}

/** 돌던 움직임을 멈추고 상태를 바꾼다. */
const change = (next: Partial<RemoteState>) => apply(next, motion.stop());

/** light를 켜면 양쪽에 무엇이 남는지. 한쪽에만 켜면 다른 쪽은 켜져 있던 조명 그대로고, 꺼져 있었으면 꺼진 채다. */
function lightsWith(light: Light) {
  const other = GADGETS.find((gadget) => !covers(light, gadget));
  return { light, apart: other && state.on ? keptLightOf(other) : null };
}

function setPower(on: boolean) {
  update({ on });
  savePower(on);
}

/** 조명 하나를 켠다. 자기 밝기가 없는 조명은 지금 밝기로 켠다. */
function show(picked: BasicLight | Light, mixed: boolean) {
  const light: Light = { bright: state.light?.bright ?? FIRST_BRIGHT, target: '함께', ...picked };
  apply({ ...lightsWith(light), on: true }, mixed, light);
  saveLastLight(state);
  savePower(true);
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
    show(picked, motion.stop());
  },

  /** 목록을 차례로 켠다. 지금 조명이 목록에 있으면 거기서부터, 없으면 맨 위부터. */
  play(lights: (BasicLight | Light)[]) {
    if (lights.length === 0) return;
    const { light } = state;
    const first = Math.max(0, lights.findIndex((item) => light && idOf(item) === idOf(light)));
    let mixed = motion.stop();
    motion.play(playlist([...lights.slice(first), ...lights.slice(0, first)], (next) => {
      show(next, mixed);
      mixed = false;
    }));
    update({ playing: true });
  },

  /** 이어서 재생을 멈추고, 켜져 있던 조명은 그대로 둔다. */
  stopPlaying() {
    motion.finish();
    update({ playing: false });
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
    // 켜지는 도중이면 남은 순서를 건너뛰고 새 밝기로 바로 켠다. 이어서 재생은 멈추지 않는다.
    apply({ light: { ...state.light, bright } }, !state.playing && motion.stop());
    saveLastLight(state);
  },

  /** 만드는 중인 조명을 실물에 보여 준다. 마지막 조명은 그대로 기억한다. */
  preview(draft: Light) {
    change({ draft });
  },

  /** 저장하지 않고 나간다. 만들기 전 조명으로 돌아가고, 꺼져 있었거나 켠 조명이 없던 기기는 꺼진다. */
  stopPreview() {
    if (state.draft) change({ draft: null });
  },

  /** 만든 조명을 내 조명 맨 뒤에 넣고 켜 둔다. */
  saveNew(light: Light) {
    const added = { ...light, id: crypto.randomUUID() };
    const saved = [...state.saved, added];
    change({ ...lightsWith(added), draft: null, saved, on: true });
    saveLastLight(state);
    savePower(true);
    storeSavedLights(saved);
  },
};
