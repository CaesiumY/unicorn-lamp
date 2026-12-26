import { allowedBluetooth, canRecall, deviceFor, pickBluetooth, type Device, type Link } from './device/device.ts';
import type { Command } from './device/queue.ts';
import { ledCommand, mainColor } from './light/leds.ts';
import { BLACK, changeCommands, FIRST_BRIGHT, idOf, lightCommands, paintCommands, type BasicLight, type Light, type MadeLight, type SavedLight, type ShowName } from './light/light.ts';
import { Motion } from './motion/motion.ts';
import { playlist } from './motion/playlist.ts';
import { show } from './motion/show.ts';
import { sweep } from './motion/sweep.ts';
import { readBackup, writeBackup } from './store/backup.ts';
import { loadGadgets, saveGadgets, type SavedGadget } from './store/gadgets.ts';
import { loadLastLight, saveLastLight } from './store/last-light.ts';
import { loadPower, savePower } from './store/power.ts';
import { loadSavedLights, storeSavedLights } from './store/saved-lights.ts';
import { Timer, type OffResult, type TimerState } from './timer/timer.ts';

/** 화면에 보이는 기기 하나. */
export type Gadget = {
  key: number;
  link: Link;
  /** 연결은 되어 있지만 조명을 바꾸지 못했으면 true */
  unapplied: boolean;
  /** 방금 사용자가 눌렀지만 연결하지 못했으면 true. 그 뒤에 연결이 달라지면 지운다. */
  failed: boolean;
  /** 설정에서 직접 끊었으면 true */
  closed: boolean;
  /** 방금 골라서 처음 연결하는 중이면 true. 연결하지 못하면 목록에서 빠진다. */
  isNew: boolean;
};

/** 기기를 고르는 창에서 고른 기기를 연결하는 중, 연결하지 못했음, 이미 연결한 기기를 골랐음 */
export type Picking = 'connecting' | 'failed' | 'already';

type RemoteState = {
  /** 써 온 기기. 조명은 모두에 똑같이 간다. */
  gadgets: Gadget[];
  picking: Picking | null;
  /** 마지막에 켠 조명. 한 번도 고르지 않았으면 null */
  light: Light | null;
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
  /** 연출이 도는 중이면 몇 번째로 튼 것인지, 아니면 0 */
  showing: number;
  /** 이어서 재생 중이면 true */
  playing: boolean;
};

type Slot = SavedGadget & Gadget & {
  /** 휴대폰이 허락한 기기. 고르는 창에서 다시 골라야 하면 null */
  device: Device | null;
  /** 앱을 연 뒤에 연결된 적이 있으면 true */
  seen: boolean;
};

let keys = 0;
const slotOf = (saved: SavedGadget): Slot =>
  ({ ...saved, key: ++keys, link: 'off', unapplied: false, failed: false, isNew: false, device: null, seen: false });

let slots = loadGadgets().map(slotOf);

const viewOf = ({ key, link, unapplied, failed, closed, isNew }: Slot): Gadget => ({ key, link, unapplied, failed, closed, isNew });

let state: RemoteState = {
  gadgets: slots.map(viewOf), picking: null,
  light: loadLastLight(), draft: null, saved: loadSavedLights(), on: loadPower(), sweeping: false, showing: 0, playing: false,
  timer: null,
};
const listeners = new Set<() => void>();

function update(change: Partial<RemoteState>) {
  state = { ...state, ...change };
  listeners.forEach((listener) => listener());
}

/** 기기의 달라진 모습을 화면에 옮긴다. */
const publish = () => update({ gadgets: slots.map(viewOf) });

/** 기기 목록을 휴대폰에 저장한다. 아직 연결해 보지 못한 기기는 빼고 저장한다. */
const remember = () => saveGadgets(slots.filter(({ isNew }) => !isNew).map(({ name, id, closed }) => ({ name, id, closed })));

const anyOn = () => slots.some(({ link }) => link === 'on');

/** 기기의 연결이나 답이 바뀌면 화면에 옮기고, 새로 연결됐으면 지금 상태로 맞춘다. */
function follow(device: Device) {
  const slot = slots.find((each) => each.device === device);
  if (!slot) return;
  const { link, failing, bluetooth } = device;
  const connected = link === 'on' && slot.link !== 'on';
  if (link !== slot.link) slot.failed = false;
  Object.assign(slot, { link, unapplied: failing });
  if (connected) {
    Object.assign(slot, { name: bluetooth.name ?? '', id: bluetooth.id, closed: false, isNew: false, seen: true });
    remember();
    // 앞서 연결하지 못했다고 알린 말이 연결된 뒤에도 남지 않게 한다.
    if (state.picking !== 'connecting') update({ picking: null });
  }
  publish();
  if (!connected) return;
  // 연결을 기다리던 연출이 있으면 마지막 모습으로 맞추는 대신 처음부터 보여 준다.
  if (!motion.release()) sync(slot);
  // 다 끄지 못했다고 알린 뒤에 연결되면 그제야 꺼지므로, 알린 말도 고친다.
  if (state.timer && ['failed', 'partly'].includes(state.timer.phase)) void timer.turnOff();
}

const motion = new Motion(() => {
  for (const { device } of slots) device?.dropWaiting();
  update({ sweeping: false, showing: 0, playing: false });
});

/** 타이머가 끝나 갈 때 밝기를 원래의 몇 배로 보일지. */
let dim = 1;

/** 켜져 있다면 보일 조명. 만드는 중이면 그 조명이다. 타이머가 어둡게 하는 중이면 밝기만 그만큼 낮다. */
function currentLight() {
  const light = state.draft ?? state.light;
  return light && dim < 1 ? { ...light, bright: Math.max(1, Math.round(light.bright * dim)) } : light;
}

function sendTo({ device }: Slot, commands: Command[]) {
  for (const command of commands) device?.send(command);
}

const sendAll = (commands: Command[]) => slots.forEach((slot) => sendTo(slot, commands));

const paintBy = (color: string) => paintCommands(color, currentLight()?.bright ?? FIRST_BRIGHT);

/** 지금 보여야 하는 조명. 꺼져 있어야 하면 null. 꺼 둔 채로도 조명을 만드는 동안에는 켜진다. */
const shownLight = () => (state.on || state.draft ? currentLight() : null);

/** 그 기기를 앱의 지금 상태로 맞춘다. 연출은 되풀이하지 않고 마지막 모습으로 켠다. */
function sync(slot: Slot) {
  // 여기서 보내는 조명이 LED를 하나씩 바꿀 준비를 풀어서, 도는 연출에서는 뺀다.
  performers.delete(slot);
  // 연출을 이어서 할 기기가 없으면, 화면도 마지막 모습으로 맞춘다.
  if (state.showing && performers.size === 0) update({ showing: 0 });
  const light = shownLight();
  if (light) sendTo(slot, lightCommands(light));
  else if (!state.on) sendTo(slot, paintBy(BLACK));
}

const syncAll = () => slots.forEach(sync);

/**
 * 상태를 바꾸고, 보여야 하는 조명이 달라진 만큼만 보낸다.
 * whole이면 달라지지 않았어도 통째로 다시 보낸다. 움직임이 도중에 멈춰 LED가 섞여 있거나, 같은 조명을 다시 눌렀을 때다.
 */
function apply(next: Partial<RemoteState>, whole: boolean) {
  const before = shownLight();
  update(next);
  const light = shownLight();
  if (light) sendAll(whole ? lightCommands(light) : changeCommands(before, light));
  else if (whole || before) sendAll(paintBy(BLACK));
}

/** 돌던 움직임을 멈추고 상태를 바꾼다. */
const change = (next: Partial<RemoteState>) => apply(next, motion.stop());

/**
 * 도는 움직임을 건너뛰고 모두 마지막 모습으로 맞춘다. 움직임이 없으면 some만 맞춘다.
 * 이어서 재생은 멈추지 않고 some만 지금 조명으로 맞춘다.
 */
function settle(some: Slot[]) {
  if (!state.playing && motion.stop()) syncAll();
  else some.forEach(sync);
}

/** 볼 기기가 하나도 없는 연출이면 연결될 때까지 미룬다. */
const waitsForLink = ({ kind }: BasicLight) => kind === '연출' && !anyOn();

function setPower(on: boolean) {
  update({ on });
  savePower(on);
}

/**
 * 연결된 기기가 하나도 없으면 연결한다. 연결되면 sync가 조명을 켠다.
 * 하나라도 있으면 그대로 쓴다. 꺼 둔 기기가 있는 사람에게 조명을 누를 때마다 알림이 깜빡이지 않게 한다.
 */
function connectForLight() {
  if (!anyOn()) void remote.connectAll();
}

/** 순서대로 끄거나 켠다. 켤 때는 대표 색으로 켠 뒤 원래 조명을 보낸다. */
function sweepTo(on: boolean) {
  const light = currentLight();
  const lit = light ? mainColor(light) : BLACK;
  setPower(on);
  motion.play(sweep(on ? 'headToFoot' : 'footToHead', {
    start() {
      update({ sweeping: true });
      sendAll(paintBy(on ? BLACK : lit));
    },
    change(led) {
      sendAll([ledCommand(led, on ? lit : BLACK)]);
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
  const before = shownLight();
  dim = level;
  const light = shownLight();
  if (light) sendAll(changeCommands(before, light));
}

/** 끊겨 있으면 다시 연결해서 끄고, 껐으면 true. stopped가 울리면 그만둔다. */
async function blackOutOne(slot: Slot, stopped: AbortSignal) {
  for (let tries = 0; tries < 2; tries += 1) {
    if (!(await reconnect(slot)) || stopped.aborted) return false;
    if (await slot.device!.ask(paintBy(BLACK))) return true;
    if (stopped.aborted) return false;
  }
  return false;
}

/** 하던 것을 모두 그만두고 써 온 기기의 LED를 한꺼번에 끈다. 도중에 새 요청이 오면 움직임처럼 멈춘다. */
const blackOut = () => motion.during(async (stopped): Promise<OffResult> => {
  dim = 1;
  update({ draft: null });
  setPower(false);
  const used = slots.filter(({ isNew }) => !isNew);
  const off = await Promise.all(used.map((slot) => blackOutOne(slot, stopped)));
  const missed = used.filter((_, i) => !off[i]);
  // 직접 끊었거나 이번에 연결한 적이 없는 기기는 이 앱이 켜 둔 것이 아니라서, 못 껐어도 실패로 치지 않는다.
  if (missed.length === used.length || missed.some(({ seen, closed }) => seen && !closed)) return 'failed';
  return missed.length === 0 ? 'done' : 'partly';
});

const timer = new Timer({
  onChange: (state) => update({ timer: state }),
  dim: setDim,
  turnOff: blackOut,
});

let shows = 0;

/** 도는 연출을 처음부터 보여 주는 기기. 도중에 연결된 기기는 마지막 모습으로 켜 두므로 빠진다. */
const performers = new Set<Slot>();

/** 연결된 기기에서 연출을 처음부터 돌리는 걸음. */
function perform(name: ShowName) {
  return show(name, {
    start(color) {
      performers.clear();
      slots.filter(({ link }) => link === 'on').forEach((slot) => performers.add(slot));
      update({ showing: ++shows });
      sendAll(paintBy(color));
    },
    change(led, color) {
      if (state.showing) performers.forEach((slot) => sendTo(slot, [ledCommand(led, color)]));
    },
    end() {
      if (!state.showing) return;
      update({ showing: 0 });
      performers.forEach(sync);
    },
  });
}

/** 조명을 켜고, 이어서 할 걸음을 준다. 연출에만 걸음이 있다. 자기 밝기가 없는 조명은 지금 밝기로 켠다. */
function begin(picked: BasicLight | Light) {
  const light: Light = { bright: state.light?.bright ?? FIRST_BRIGHT, ...picked };
  const next = { light, on: true };
  // 같은 조명을 다시 눌러도 처음부터 움직이게 통째로 보낸다.
  if (light.kind === '연출') update(next);
  else apply(next, true);
  saveLastLight(light);
  savePower(true);
  return light.kind === '연출' ? perform(light.name) : [];
}

/**
 * 고르는 창 없이 지금 다시 연결해 보고, 연결됐는지 알려 준다.
 * 사용자가 직접 끊었거나 휴대폰이 허락하지 않은 기기면 시도하지 않고 false.
 */
async function reconnect({ closed, device }: Slot) {
  return !closed && device !== null && device.reconnect();
}

/** 휴대폰이 허락해 둔 기기 가운데 써 온 것을 찾아 연결한다. */
async function recall() {
  if (!canRecall()) return;
  for (const slot of slots) if (!slot.closed) slot.link = 'retrying';
  publish();
  const allowed = await allowedBluetooth();
  const free = (bluetooth: BluetoothDevice) => !slots.some(({ device }) => device?.bluetooth.id === bluetooth.id);
  // 이름은 겹칠 수 있어서, id로 먼저 찾는다.
  for (const same of [(slot: Slot, each: BluetoothDevice) => each.id === slot.id, (slot: Slot, each: BluetoothDevice) => each.name === slot.name]) {
    for (const slot of slots) {
      if (slot.device) continue;
      const found = allowed.find((each) => free(each) && same(slot, each));
      if (found) slot.device = deviceFor(found, follow);
    }
  }
  for (const slot of slots) if (!slot.device) slot.link = 'off';
  publish();
  slots.forEach((slot) => void reconnect(slot));
}

/** 사용자가 눌러서 연결한다. 휴대폰이 허락하지 않은 기기면 고르는 창을 띄우므로, 누른 자리에서 바로 불러야 한다. */
async function connect(slot: Slot) {
  if (!slot.device) return remote.pick();
  slot.failed = false;
  publish();
  if (await slot.device.reconnect() || slot.device.link !== 'lost') return;
  slot.failed = true;
  publish();
}

/** 고르는 창은 한 번에 하나만 띄울 수 있어서, 바로 연결할 수 있는 기기가 하나도 없을 때만 띄운다. */
async function connectSome(some: Slot[]) {
  const allowed = some.filter(({ device }) => device);
  if (allowed.length === 0) return remote.pick();
  await Promise.all(allowed.map(connect));
}

const slotAt = (key: number) => slots.find((slot) => slot.key === key)!;

/** 화면이 하는 요청은 모두 여기로 온다. 화면은 명령의 바이트를 모른다. */
export const remote = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  },
  getState: () => state,

  /** 앱을 열 때 한 번 부른다. 기억한 기기에 연결하고, 앱으로 돌아올 때마다 끊긴 기기에 바로 시도한다. */
  start() {
    void recall();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') slots.forEach((slot) => void reconnect(slot));
    });
  },

  /** 고르는 창을 띄워 기기를 연결한다. 써 온 기기면 그 자리에, 처음 보는 기기면 목록 뒤에 더한다. */
  async pick() {
    if (state.picking === 'connecting') return;
    update({ picking: 'connecting' });
    let chosen: BluetoothDevice | null;
    try {
      chosen = await pickBluetooth();
    } catch (error) {
      console.warn(error);
      update({ picking: 'failed' });
      return;
    }
    if (!chosen) {
      update({ picking: null });
      return;
    }
    const { id, name = '' } = chosen;
    const device = deviceFor(chosen, follow);
    // 브라우저가 붙인 id는 앱을 새로 열면 바뀔 수 있어서, 아직 찾지 못한 기기는 이름으로도 찾는다.
    let slot = slots.find((each) => each.device === device)
      ?? slots.find((each) => !each.device && each.id === id)
      ?? slots.find((each) => !each.device && each.name === name);
    if (slot && device.link === 'on') {
      update({ picking: 'already' });
      return;
    }
    if (!slot) {
      slot = { ...slotOf({ name, id, closed: false }), isNew: true };
      slots = [...slots, slot];
    }
    const guessed = !slot.device && slot.id !== id;
    slot.device = device;
    const linked = await device.open();
    // 이름만 같고 다른 기기일 수 있어서, 연결해 보지 못했으면 그 자리를 비워 둔다.
    if (!linked && guessed) slot.device = null;
    if (slot.isNew) slots = slots.filter((each) => each !== slot);
    publish();
    update({ picking: linked ? null : 'failed' });
  },

  /** 써 온 기기를 모두 연결한다. 직접 끊은 기기는 그것밖에 없을 때만 연결한다. */
  async connectAll() {
    const open = slots.filter(({ closed }) => !closed);
    await connectSome(open.length > 0 ? open : slots);
  },

  /** 하나는 연결되어 있을 때, 끊겨 있는 나머지를 연결한다. */
  async connectRest() {
    await connectSome(slots.filter(({ link, closed }) => link !== 'on' && !closed));
  },

  connect: (key: number) => connect(slotAt(key)),

  disconnect(key: number) {
    const slot = slotAt(key);
    Object.assign(slot, { closed: true, failed: false });
    if (!slot.device) slot.link = 'off';
    remember();
    publish();
    // LED가 섞인 채로 남지 않게 한다. 섞이지 않았으면 다시 보내지 않아야 조명이 처음부터 다시 움직이지 않는다.
    if (state.sweeping || state.showing) settle([slot]);
    void slot.device?.disconnect();
  },

  /** 연결되어 있지 않은 기기를 목록에서 뺀다. */
  forget(key: number) {
    slots = slots.filter((slot) => slot.key !== key);
    remember();
    publish();
  },

  /** 알릴 화면을 떠났으니 연결하지 못했다는 알림을 치운다. */
  clearNotices() {
    for (const slot of slots) slot.failed = false;
    publish();
    if (state.picking !== 'connecting') update({ picking: null });
  },

  turnOn(picked: BasicLight | Light) {
    motion.stop();
    motion.play(begin(picked), waitsForLink(picked));
    connectForLight();
  },

  /** 목록을 이어서 재생한다. 지금 조명이 목록에 있으면 거기서부터, 없으면 맨 위부터. */
  play(lights: BasicLight[]) {
    if (lights.length === 0) return;
    const { light } = state;
    const first = Math.max(0, lights.findIndex((item) => light && idOf(item) === idOf(light)));
    motion.stop();
    update({ playing: true });
    const inOrder = [...lights.slice(first), ...lights.slice(0, first)];
    motion.play(playlist(inOrder, begin, () => state.playing), waitsForLink(inOrder[0]));
    connectForLight();
  },

  /** 이어서 재생을 멈추고, 켜져 있던 조명은 그대로 둔다. 돌던 연출은 마지막 모습까지 마저 보여 준다. */
  stopPlaying() {
    if (!state.showing) motion.finish();
    update({ playing: false });
  },

  /** 조명을 바꾸지 못한 기기에 지금 상태를 다시 보낸다. */
  reapply() {
    const missed = slots.filter(({ unapplied }) => unapplied);
    for (const slot of missed) slot.unapplied = false;
    publish();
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
    // 모두 직접 끊었거나 앱을 연 뒤로 연결된 적이 없으면 연결부터 해야 끌 수 있다. 불을 켜 둔 기기부터 찾는다.
    if (slots.every(({ closed, seen }) => closed || !seen)) {
      const lit = slots.filter(({ seen }) => seen);
      await (lit.length > 0 ? connectSome(lit) : remote.connectAll());
    }
    // 연결을 기다리는 동안 새 타이머를 시작했으면 그 타이머를 끝내지 않는다.
    if (state.timer?.phase !== 'running') await timer.turnOff();
  },

  /** 지금 조명의 밝기를 1~100으로 바꾼다. */
  setBright(bright: number) {
    if (!state.on || !state.light || state.light.bright === bright) return;
    // 켜지는 도중이면 남은 순서를 건너뛰고 새 밝기로 바로 켠다. 이어서 재생은 멈추지 않는다.
    const light = { ...state.light, bright };
    apply({ light }, !state.playing && motion.stop());
    saveLastLight(light);
  },

  /** 만드는 중인 조명을 실물에 보여 준다. 마지막 조명은 그대로 기억한다. */
  preview(draft: Light) {
    change({ draft });
  },

  /** 저장하지 않고 나간다. 만들기 전 조명으로 돌아가고, 꺼져 있었거나 켠 조명이 없었으면 꺼진다. */
  stopPreview() {
    if (state.draft) change({ draft: null });
  },

  /** 만들거나 고친 조명을 내 조명의 place번째(0부터)에 넣고 켜 둔다. id가 같은 조명이 있으면 그것을 대신한다. */
  save(light: MadeLight, place: number) {
    const kept = { ...light, id: light.id ?? crypto.randomUUID() };
    const saved = state.saved.filter(({ id }) => id !== kept.id).toSpliced(place, 0, kept);
    change({ light: kept, draft: null, saved, on: true });
    saveLastLight(kept);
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
