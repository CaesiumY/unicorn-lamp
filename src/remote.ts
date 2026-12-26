import { Device, SameDevice, type Link } from './device/device.ts';
import type { Command } from './device/queue.ts';
import { ledCommand, mainColor } from './light/leds.ts';
import { BLACK, changeCommands, COLORS, FIRST_BRIGHT, idOf, lightCommands, paintCommands, type BasicLight, type Light, type MadeLight, type SavedLight, type ShowName } from './light/light.ts';
import { Motion } from './motion/motion.ts';
import { playlist } from './motion/playlist.ts';
import { show } from './motion/show.ts';
import { sweep } from './motion/sweep.ts';
import { readBackup, writeBackup } from './store/backup.ts';
import { gadgetNamed, isUnsorted, KNOWN_NAMES, loadGadgets, NO_GADGETS, saveGadgets, type SavedGadgets } from './store/gadgets.ts';
import { loadLastLight, saveLastLight } from './store/last-light.ts';
import { loadPower, savePower } from './store/power.ts';
import { loadSavedLights, storeSavedLights } from './store/saved-lights.ts';
import { Timer, type OffResult, type TimerState } from './timer/timer.ts';

export type Gadget = 'body' | 'stand';

/**
 * 연결 상태만으로는 알 수 없어 따로 알릴 것. 방금 누른 연결을 하지 못했음, 다른 기기로 바꾸는 중,
 * 바꾸지 못했음, 지금 쓰는 기기를 또 골랐음, 써 온 기기를 찾는 창을 고르지 않고 닫았음.
 * 바꾸는 중에는 쓰던 기기를 그대로 쓴다.
 */
export type Notice = 'connectFailed' | 'notPicked' | 'replacing' | 'replaceFailed' | 'sameDevice';

/** 본체인지 확인하는 빨간 불. 처음 켜는 중, 못 켜서 다시 켜는 중, 켜졌음, 켜지 못했음 */
export type CheckLight = 'lighting' | 'relighting' | 'lit' | 'unlit';

type RemoteState = {
  body: Link;
  stand: Link;
  notices: Record<Gadget, Notice | null>;
  checkLight: CheckLight;
  /** 연결은 되어 있지만 조명을 바꾸지 못한 기기 */
  unapplied: Record<Gadget, boolean>;
  gadgets: SavedGadgets;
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
  /** 가고 있거나 끝난 타이머. 없으면 null */
  timer: TimerState | null;
  /** 본체에서 연출이 도는 중이면 몇 번째로 튼 것인지, 아니면 0 */
  showing: number;
  /** 이어서 재생 중이면 true */
  playing: boolean;
};

const GADGETS: Gadget[] = ['body', 'stand'];

const NO_NOTICES = { body: null, stand: null };

let state: RemoteState = {
  body: 'off', stand: 'off', notices: NO_NOTICES, checkLight: 'lighting', unapplied: { body: false, stand: false }, gadgets: loadGadgets(),
  ...loadLastLight(), draft: null, saved: loadSavedLights(), on: loadPower(), sweeping: false, showing: 0, playing: false,
  timer: null,
};
const listeners = new Set<() => void>();

function update(change: Partial<RemoteState>) {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}

/** 본체로 골랐던 기기가 베이스 자리로 옮겨 갈 수 있어서, 소식이 올 때마다 자리를 찾는다. */
function newDevice() {
  const device: Device = new Device(() => {
    const gadget = GADGETS.find((each) => devices[each] === device);
    if (gadget) follow(gadget);
  });
  return device;
}

let devices: Record<Gadget, Device> = { body: newDevice(), stand: newDevice() };

/** 잊은 기기들의 연결이 모두 끊길 때까지의 약속 */
let leaving: Promise<unknown> = Promise.resolve();

const otherOf = (gadget: Gadget): Gadget => (gadget === 'body' ? 'stand' : 'body');

/** 두 기기의 자리를 연결된 채로 맞바꾼다. */
function swapDevices() {
  devices = { body: devices.stand, stand: devices.body };
  update({ body: state.stand, stand: state.body, unapplied: { body: state.unapplied.stand, stand: state.unapplied.body } });
}

const notify = (gadget: Gadget, notice: Notice | null) => update({ notices: { ...state.notices, [gadget]: notice } });

/** 바꾸는 중에는 맞바꾸기를 막아야 하므로, 끝날 때까지 남겨 둔다. */
function clearNotice(gadget: Gadget) {
  if (state.notices[gadget] && state.notices[gadget] !== 'replacing') notify(gadget, null);
}

const isReplacing = () => GADGETS.some((gadget) => state.notices[gadget] === 'replacing');

function remember(change: Partial<SavedGadgets>) {
  const gadgets = { ...state.gadgets, ...change };
  update({ gadgets });
  saveGadgets(gadgets);
}

/** 기기의 연결이나 답이 바뀌면 화면에 옮기고, 새로 연결됐으면 지금 상태로 맞춘다. */
function follow(gadget: Gadget) {
  const { link, failing } = devices[gadget];
  const connected = link === 'on' && state[gadget] !== 'on';
  // 앞의 알림이 그 뒤에 달라진 연결을 가리지 않게 한다.
  if (link !== state[gadget]) clearNotice(gadget);
  update({ [gadget]: link, unapplied: { ...state.unapplied, [gadget]: failing } });
  if (!connected) return;
  if (gadget === 'stand' || !isUnsorted(state.gadgets)) {
    settleIn(gadget);
    return;
  }
  // 이름으로 어느 쪽인지 알면 묻지 않는다. 모르면 불을 켜고 사용자의 답(answerBody)을 기다린다.
  const picked = gadgetNamed(devices[gadget].name);
  if (picked) remote.answerBody(picked === 'body');
  else void lightToCheck('lighting');
}

/** 처음 고른 기기에 빨간 불을 켠다. 켜졌다는 답을 받은 뒤에야 본체인지 묻는다. */
async function lightToCheck(phase: 'lighting' | 'relighting') {
  const device = devices.body;
  update({ checkLight: phase });
  const lit = await device.ask(paintCommands(COLORS.레드, FIRST_BRIGHT));
  // 그사이 끊겼거나 처음부터 다시 하면, 다시 연결될 때 새로 켠다.
  if (devices.body === device && device.link === 'on') update({ checkLight: lit ? 'lit' : 'unlit' });
}

/** 연결된 기기를 이 자리의 것으로 기억하고, 지금 상태로 맞춘다. 쓰던 기기를 바꾼 것이면 replaced가 true */
function settleIn(gadget: Gadget, replaced = false) {
  connectedThisSession.add(gadget);
  const { name, id } = devices[gadget];
  remember({ [gadget]: { known: true, name, id, closed: false } });
  // 본체를 기다리던 연출이 있으면 마지막 모습으로 맞추는 대신 처음부터 보여 준다.
  if (gadget === 'stand' || !motion.release()) sync(gadget);
  // 다 끄지 못했다고 알린 뒤에 연결되면 그제야 꺼지므로, 알린 말도 고친다.
  // 바꾼 기기는 타이머가 껐거나 끄던 기기가 아니라서, 껐다고 했어도 다시 확인한다.
  const unsure = replaced ? ['failed', 'bodyOnly', 'standOnly', 'ending', 'done'] : ['failed', 'bodyOnly', 'standOnly'];
  if (state.timer && unsure.includes(state.timer.phase)) void timer.turnOff();
}

/** 앱을 연 뒤에 연결된 적이 있는 기기 */
const connectedThisSession = new Set<Gadget>();

const motion = new Motion(() => {
  for (const device of Object.values(devices)) device.dropWaiting();
  update({ sweeping: false, showing: 0, playing: false });
});

const covers = ({ target }: Light, gadget: Gadget) =>
  target === '함께' || target === (gadget === 'body' ? '본체만' : '베이스만');

const isPreviewing = (gadget: Gadget) => state.draft !== null && covers(state.draft, gadget);

/** 만드는 중인 조명을 빼고, 그 기기에 켜 둔 조명. */
const keptLightOf = (gadget: Gadget) => (!state.light || covers(state.light, gadget) ? state.light : state.apart);

/** 타이머가 끝나 갈 때 밝기를 원래의 몇 배로 보일지. */
let dim = 1;

/** 그 기기에 켜질 조명. 타이머가 어둡게 하는 중이면 밝기만 그만큼 낮다. */
function lightOf(gadget: Gadget) {
  const light = isPreviewing(gadget) ? state.draft : keptLightOf(gadget);
  return light && dim < 1 ? { ...light, bright: Math.max(1, Math.round(light.bright * dim)) } : light;
}

/** 꺼 둔 채 조명을 만들면, 그 조명이 갈 기기만 잠시 켜진다. */
const isLit = (gadget: Gadget) => state.on || isPreviewing(gadget);

function sendTo(gadget: Gadget, commands: Command[]) {
  for (const command of commands) devices[gadget].send(command);
}

/**
 * 그 기기를 앱의 지금 상태로 맞춘다. 연출은 되풀이하지 않고 마지막 모습으로 켠다.
 * 켤 조명이 없으면 끈다. 그러지 않으면 확인하느라 켠 빨간 불이 남을 수 있다.
 */
function sync(gadget: Gadget) {
  // 남은 순서가 마지막 모습을 덮지 않게 한다.
  if (gadget === 'body' && state.showing) update({ showing: 0 });
  const light = lightOf(gadget);
  if (light && isLit(gadget)) sendTo(gadget, lightCommands(light));
  else paint(gadget, BLACK);
}

/** 그 기기에 지금 보여야 하는 조명. 꺼져 있어야 하면 null */
const shownOn = (gadget: Gadget) => (isLit(gadget) ? lightOf(gadget) : null);

const syncAll = () => GADGETS.forEach(sync);

function paint(gadget: Gadget, color: string) {
  const bright = lightOf(gadget)?.bright ?? FIRST_BRIGHT;
  sendTo(gadget, paintCommands(color, bright));
}

/**
 * 상태를 바꾸고, 보여야 하는 조명이 달라진 기기에만 달라진 만큼 보낸다.
 * mixed는 움직임이 도중에 멈춰 LED가 섞여 있으면 true. 달라지지 않은 기기도 통째로 다시 맞춘다.
 * again은 이미 켜져 있어도 다시 보낼 조명이다.
 */
function apply(next: Partial<RemoteState>, mixed: boolean, again?: Light) {
  const before = GADGETS.map(shownOn);
  update(next);
  GADGETS.forEach((gadget, i) => {
    const light = shownOn(gadget);
    if (light) {
      const commands = mixed || (again && covers(again, gadget)) ? lightCommands(light) : changeCommands(before[i], light);
      sendTo(gadget, commands);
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

/**
 * 도는 움직임을 건너뛰고 모두 마지막 모습으로 맞춘다. 움직임이 없으면 gadgets만 맞춘다.
 * 이어서 재생은 멈추지 않고 gadgets만 지금 조명으로 맞춘다.
 */
function settle(gadgets: Gadget[]) {
  if (!state.playing && motion.stop()) syncAll();
  else gadgets.forEach(sync);
}

/** 본체에서 볼 연출인데 본체가 끊겨 있으면 연결될 때까지 미룬다. */
const waitsForBody = ({ kind }: BasicLight) => kind === '연출' && state.body !== 'on';

function setPower(on: boolean) {
  update({ on });
  savePower(on);
}

/** 지금 조명을 켤 기기가 끊겨 있으면 연결한다. 연결되면 sync가 조명을 켠다. */
function connectForLight() {
  if (state.body !== 'on') remote.connectAll();
  else if (state.light?.target === '베이스만' && state.stand !== 'on') void remote.connect('stand');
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

/** 켜진 조명과 도는 움직임은 그대로 두고 밝기만 낮추거나 되돌린다. */
function setDim(level: number) {
  if (dim === level) return;
  const before = GADGETS.map(shownOn);
  dim = level;
  GADGETS.forEach((gadget, i) => {
    const light = shownOn(gadget);
    if (light) sendTo(gadget, changeCommands(before[i], light));
  });
}

/** 끊겨 있으면 다시 연결해서 끄고, 껐으면 true. stopped가 울리면 그만둔다. */
async function blackOutOne(gadget: Gadget, stopped: AbortSignal) {
  for (let tries = 0; tries < 2; tries += 1) {
    if (!(await reconnect(gadget)) || stopped.aborted) return false;
    if (await devices[gadget].ask(paintCommands(BLACK, lightOf(gadget)?.bright ?? FIRST_BRIGHT))) return true;
    if (stopped.aborted) return false;
  }
  return false;
}

/** 하던 것을 모두 그만두고 써 온 기기의 LED를 한꺼번에 끈다. 도중에 새 요청이 오면 움직임처럼 멈춘다. */
const blackOut = () => motion.during(async (stopped): Promise<OffResult> => {
  dim = 1;
  update({ draft: null });
  setPower(false);
  const known = GADGETS.filter((gadget) => state.gadgets[gadget].known);
  const off = await Promise.all(known.map((gadget) => blackOutOne(gadget, stopped)));
  const missed = known.filter((_, i) => !off[i]);
  // 직접 끊었거나 이번에 연결한 적이 없는 기기는 이 앱이 켜 둔 것이 아니라서, 못 껐어도 실패로 치지 않는다.
  const leftOn = missed.some((gadget) => connectedThisSession.has(gadget) && !state.gadgets[gadget].closed);
  if (leftOn || missed.length === known.length) return 'failed';
  if (missed.length === 0) return 'done';
  return missed[0] === 'stand' ? 'bodyOnly' : 'standOnly';
});

const timer = new Timer({
  onChange: (state) => update({ timer: state }),
  dim: setDim,
  turnOff: blackOut,
});

let shows = 0;

/** 본체에서 연출을 처음부터 돌리는 걸음. 베이스는 마지막 색으로 바로 켠다. */
function perform(name: ShowName) {
  return show(name, {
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
  });
}

/** 조명을 켜고, 이어서 할 걸음을 준다. 연출에만 걸음이 있다. 자기 밝기가 없는 조명은 지금 밝기로 켠다. */
function begin(picked: BasicLight | Light, mixed: boolean) {
  const light: Light = { bright: state.light?.bright ?? FIRST_BRIGHT, target: '함께', ...picked };
  const next = { ...lightsWith(light), on: true };
  if (light.kind === '연출') update(next);
  else apply(next, mixed, light);
  saveLastLight(state);
  savePower(true);
  return light.kind === '연출' ? perform(light.name) : [];
}

/**
 * 고르는 창 없이 지금 다시 연결해 보고, 연결됐는지 알려 준다.
 * 사용자가 직접 끊었거나 휴대폰이 기억하지 못하는 기기면 시도하지 않고 false.
 */
async function reconnect(gadget: Gadget) {
  return !state.gadgets[gadget].closed && devices[gadget].reconnect();
}

async function recall(gadget: Gadget) {
  const { name, id, closed } = state.gadgets[gadget];
  const device = devices[gadget];
  if (!name || !(await device.recall(name, id, !closed))) return;
  // 찾는 사이에 사용자가 기기를 다시 고르기 시작했으면 그만둔다.
  if (devices[gadget] === device) await reconnect(gadget);
}

/** 바꿀 기기를 고를 때 뺄 이름. 다른 쪽을 아직 정하지 않았으면, 다른 쪽으로 아는 이름을 뺀다. */
function namedAsOther(gadget: Gadget) {
  const other = otherOf(gadget);
  return state.gadgets[other].name ?? KNOWN_NAMES[other];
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
    clearNotice(gadget);
    const warn = () => {
      // 그사이 기기를 다시 고르거나 바꾸기 시작했으면, 그만둔 연결의 실패는 알리지 않는다.
      if (devices[gadget] === device && state.notices[gadget] !== 'replacing') notify(gadget, 'connectFailed');
    };
    try {
      const { known, name } = state.gadgets[gadget];
      // 아직 정하지 않은 기기는 잘못 골랐을 수 있어서, 연결한 적이 있어도 다시 고르게 한다.
      if (!known || !device.remembered) {
        const picked = await device.choose({ wanted: name, except: state.gadgets[otherOf(gadget)].name, ready: leaving });
        // 이 창에는 써 온 이름만 나온다. 다른 기기로 바꾼 사람에게는 비어 보이므로, 바꾸는 곳을 알려 준다.
        if (!picked && known) notify(gadget, 'notPicked');
      } else if (!(await device.reconnect()) && device.link === 'lost') warn();
    } catch (error) {
      console.warn(error);
      warn();
    }
  },

  /** 본체를 연결하고, 베이스도 고르는 창 없이 되면 함께 연결한다. */
  connectAll() {
    void remote.connect('body');
    void reconnect('stand');
  },

  disconnect(gadget: Gadget) {
    remember({ [gadget]: { ...state.gadgets[gadget], closed: true } });
    // LED가 섞인 채로 남지 않게 한다. 섞이지 않았으면 다시 보내지 않아야 조명이 처음부터 다시 움직이지 않는다.
    if (state.sweeping || state.showing) settle([gadget]);
    void devices[gadget].disconnect();
  },

  /** 켜지 못한 확인용 빨간 불을 다시 켠다. */
  lightAgain() {
    void lightToCheck('relighting');
  },

  /** 처음 고른 기기가 본체인지 정한다. 아니면 그 기기를 연결된 채로 베이스 자리에 옮긴다. */
  answerBody(yes: boolean) {
    if (state.gadgets.body.known || devices.body.link !== 'on') return;
    if (!yes) swapDevices();
    settleIn(yes ? 'body' : 'stand');
  },

  /**
   * 이 자리의 기기를 다른 기기로 바꾼다. 새 기기가 연결된 뒤에야 쓰던 기기를 끄고 끊는다.
   * 고르는 창을 띄우므로, 누른 자리에서 바로 불러야 한다. 바꿨으면 true
   */
  async replace(gadget: Gadget) {
    if (isReplacing()) return false;
    const old = devices[gadget];
    const next = newDevice();
    notify(gadget, 'replacing');
    try {
      const picked = await next.choose({
        except: namedAsOther(gadget), current: old.id, ready: leaving,
      });
      notify(gadget, null);
      if (!picked) return false;
    } catch (error) {
      console.warn(error);
      const same = error instanceof SameDevice;
      // 끊긴 기기를 또 골랐으면 바꾸려는 것이 아니라 다시 연결하려는 것이다. 같은 기기라서 쓰던 연결에 맡긴다.
      if (same && devices[gadget].link !== 'on') {
        notify(gadget, null);
        void remote.connect(gadget);
        return false;
      }
      notify(gadget, same ? 'sameDevice' : 'replaceFailed');
      return false;
    }
    // 도는 움직임이 새 기기의 도중부터 이어지지 않게, 멈추고 마지막 모습으로 맞춘다.
    // 본체를 기다리는 움직임은 그대로 두어, 새 본체에서 처음부터 시작하게 한다.
    const moved = !motion.waiting && motion.stop();
    paint(gadget, BLACK);
    leaving = old.disconnect();
    devices = { ...devices, [gadget]: next };
    update({ [gadget]: next.link, unapplied: { ...state.unapplied, [gadget]: false } });
    if (moved) sync(otherOf(gadget));
    settleIn(gadget, true);
    return true;
  },

  /** 거꾸로 정한 본체와 베이스를 맞바꾸고, 각자 켜야 할 조명으로 맞춘다. */
  swap() {
    // 바꾸는 중에 자리가 달라지면, 새 기기가 엉뚱한 자리에 들어간다.
    if (isReplacing()) return;
    motion.stop();
    swapDevices();
    update({ notices: NO_NOTICES });
    const { body, stand } = state.gadgets;
    remember({ body: stand, stand: body });
    const connected = [...connectedThisSession].map(otherOf);
    connectedThisSession.clear();
    connected.forEach((gadget) => connectedThisSession.add(gadget));
    syncAll();
  },

  /** 알릴 화면을 떠났으니 알림을 치운다. */
  clearNotices() {
    GADGETS.forEach(clearNotice);
  },

  /**
   * 본체와 베이스를 모두 끄고 잊은 뒤, 처음 연결부터 다시 한다. 조명은 그대로 남는다.
   * 켜 둔 채로 두면 처음부터 빨간 본체를 확인하느라 켠 불로 잘못 볼 수 있다.
   */
  forgetGadgets() {
    timer.clear();
    motion.stop();
    GADGETS.forEach((gadget) => paint(gadget, BLACK));
    const before = Object.values(devices);
    devices = { body: newDevice(), stand: newDevice() };
    connectedThisSession.clear();
    remember(NO_GADGETS);
    update({ body: 'off', stand: 'off', notices: NO_NOTICES, unapplied: { body: false, stand: false } });
    leaving = Promise.all(before.map((device) => device.disconnect()));
  },

  postponeStand() {
    clearNotice('stand');
    remember({ standPostponed: true });
  },

  turnOn(picked: BasicLight | Light) {
    const mixed = motion.stop();
    const held = waitsForBody(picked);
    motion.play(begin(picked, mixed), held);
    // 기다리는 동안 베이스는 먼저 켜 둔다.
    if (held) sync('stand');
    connectForLight();
  },

  /** 목록을 이어서 재생한다. 지금 조명이 목록에 있으면 거기서부터, 없으면 맨 위부터. */
  play(lights: BasicLight[]) {
    if (lights.length === 0) return;
    const { light } = state;
    const first = Math.max(0, lights.findIndex((item) => light && idOf(item) === idOf(light)));
    let mixed = motion.stop();
    update({ playing: true });
    const inOrder = [...lights.slice(first), ...lights.slice(0, first)];
    motion.play(playlist(inOrder, (next) => {
      const steps = begin(next, mixed);
      mixed = false;
      return steps;
    }, () => state.playing), waitsForBody(inOrder[0]));
    connectForLight();
  },

  /** 이어서 재생을 멈추고, 켜져 있던 조명은 그대로 둔다. 돌던 연출은 마지막 모습까지 마저 보여 준다. */
  stopPlaying() {
    if (!state.showing) motion.finish();
    update({ playing: false });
  },

  /** 바꾸지 못한 기기에 지금 상태를 다시 보낸다. */
  reapply() {
    const missed = GADGETS.filter((gadget) => state.unapplied[gadget]);
    update({ unapplied: { body: false, stand: false } });
    settle(missed);
  },

  /** 발부터 머리까지 끈다. 연결은 남는다. */
  turnOff() {
    sweepTo(false);
  },

  /** 머리부터 발까지 직전 조명을 켠다. */
  turnBackOn() {
    sweepTo(true);
  },

  /** minutes분 뒤에 끈다. 누른 자리에서 바로 불러야 한다. */
  startTimer(minutes: number) {
    timer.start(minutes);
  },

  /** 타이머를 취소하거나, 끝난 타이머를 치운다. */
  clearTimer() {
    timer.clear();
  },

  /** 타이머가 끄지 못한 불을 다시 끈다. */
  async retryTimerOff() {
    // 모두 직접 끊었으면 연결부터 해야 끌 수 있다.
    if (GADGETS.every((gadget) => state.gadgets[gadget].closed || !connectedThisSession.has(gadget))) await remote.connect('body');
    await timer.turnOff();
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

  /** 만들거나 고친 조명을 내 조명의 place번째(0부터)에 넣고 켜 둔다. id가 같은 조명이 있으면 그것을 대신한다. */
  save(light: MadeLight, place: number) {
    const kept = { ...light, id: light.id ?? crypto.randomUUID() };
    const saved = state.saved.filter(({ id }) => id !== kept.id).toSpliced(place, 0, kept);
    change({ ...lightsWith(kept), draft: null, saved, on: true });
    saveLastLight(state);
    savePower(true);
    storeSavedLights(saved);
  },

  /** 내 조명에서 지운다. 고치기 전 모습으로 켜 둔 채 목록에서만 빠진다. */
  deleteSaved(id: string) {
    const saved = state.saved.filter((light) => light.id !== id);
    change({ draft: null, saved });
    storeSavedLights(saved);
  },

  /** 내 조명을 담은 백업 파일의 내용. */
  backup: () => writeBackup(state.saved),

  /** 백업 파일의 조명을 내 조명에 더하고, 어떻게 됐는지 한 줄로 알려 준다. */
  restore(text: string) {
    const saved = readBackup(text, state.saved);
    if (typeof saved === 'string') return saved;
    const added = saved.length - state.saved.length;
    if (!added) return '새로 더할 조명이 없어요';
    try {
      storeSavedLights(saved);
    } catch (error) {
      console.warn(error);
      return '저장 공간이 가득 찼어요';
    }
    update({ saved });
    return `조명 ${added}개를 더했어요`;
  },
};
