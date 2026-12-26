export type GadgetName = '본체' | '베이스';

export type GadgetSwitches = {
  /** 꺼져 있으면 고르는 창에 안 나오고, 연결도 안 되고, 신호도 없다. */
  powered: boolean;
  /** false면 명령은 받지만 답하지 않는다. */
  replies: boolean;
  /** true면 명령을 받지만 보내기가 끝나지 않는다. */
  stalls: boolean;
  /** true면 연결은 그대로인데 보내기가 실패한다. */
  rejects: boolean;
  /** true면 연결 시도가 끝나지 않는다. false로 돌리면 앱이 그사이 포기했더라도 그제야 붙는다. */
  hangs: boolean;
  /** 인사의 답에 넣는 기기 종류. 실물에서 본체는 0, 베이스는 2였다. */
  kind: number;
  /** 앞으로 이 횟수만큼 연결을 거부한다. */
  refusals: number;
};

export type FakeOptions = {
  /** false면 블루투스를 못 쓰는 브라우저처럼 군다. */
  supported: boolean;
  /** true면 getDevices와 watchAdvertisements가 있는 브라우저처럼 군다. */
  remembers: boolean;
  /** 앱을 처음 열 때 이미 허락돼 있는 기기. 고르는 창에서 고른 기기는 저절로 더해지고, 새로고침해도 남는다. */
  remembered: GadgetName[];
  /** 허락해 둔 기기를 알려 주는 데 걸리는 시간(ms) */
  recallMs: number;
  /** true면 사용자가 고르는 창을 그냥 닫는다. */
  cancelsChooser: boolean;
  /** 고르는 창에서 사용자가 고르는 기기. 없으면 목록의 첫 기기를 고른다. */
  picks: GadgetName | null;
  /** 가짜 기기의 블루투스 이름 */
  names: Record<GadgetName, string>;
  gadgets: Partial<Record<GadgetName, Partial<GadgetSwitches>>>;
};

export type Received = { at: number; hex: string };

/** 여러 색 조명처럼 LED마다의 색을 알 수 없을 때 leds에 들어가는 값. */
export const UNKNOWN_COLOR = '여러 색';

/** 색은 #RRGGBB, 순서는 LED 1번부터 17번까지. */
export type GadgetState = {
  connected: boolean;
  leds: string[];
  bright: number;
  speed: number;
  direction: number;
};

declare global {
  interface Window {
    fakeBluetooth: {
      options: FakeOptions;
      /** 고르는 창에 보였던 기기. 창을 띄울 때마다 하나씩 쌓인다. */
      choosers: GadgetName[][];
      gadgets: Record<GadgetName, {
        switches: GadgetSwitches;
        received: Received[];
        /** 연결을 시도받은 시각(ms) */
        attempts: number[];
        state: GadgetState;
        setPower(on: boolean): void;
        drop(): void;
      }>;
    };
  }
}

/**
 * navigator.bluetooth 자리에 가짜 본체와 베이스를 끼운다.
 * 브라우저 안에서 실행되므로 이 함수 밖의 값은 인자로만 받는다.
 */
export function installFakeBluetooth({ options, unknownColor }: { options: FakeOptions; unknownColor: string }) {
  if (!options.supported) {
    Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: undefined });
    return;
  }

  const ADVERTISED = 0xaf30;
  const SERVICE = 0xa950;
  const WRITE = 0xa951;
  const NOTIFY = 0xa953;
  const REMEMBERED_KEY = 'fake-bluetooth-remembered';
  const HEAD = 17;

  const fail = (name: string, message: string) => new DOMException(message, name);
  const color = (g: number, r: number, b: number) =>
    '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();

  class Characteristic extends EventTarget {
    value?: DataView;
    notifying = false;
    constructor(readonly gadget: Gadget, readonly uuid: number, readonly session: number) { super(); }
    async startNotifications() {
      this.gadget.checkSession(this.session);
      this.notifying = true;
      return this;
    }
    async writeValueWithoutResponse(data: BufferSource) {
      this.gadget.checkSession(this.session);
      if (this.uuid !== WRITE) throw fail('NotSupportedError', '쓸 수 없는 자리');
      if (this.gadget.switches.rejects) throw fail('NetworkError', '보내기 실패');
      const bytes = ArrayBuffer.isView(data)
        ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
        : new Uint8Array(data);
      this.gadget.receive([...bytes]);
      if (this.gadget.switches.stalls) await new Promise(() => {});
    }
  }

  class Gadget extends EventTarget {
    readonly id: string;
    received: Received[] = [];
    attempts: number[] = [];
    session = 0;
    notify?: Characteristic;
    // 07, 08은 09와 0A를 받은 뒤에만 통하고, 02를 받으면 다시 준비해야 한다.
    edit: 'closed' | 'opening' | 'open' = 'closed';
    state: GadgetState = { connected: false, leds: Array(HEAD).fill('#000000'), bright: 100, speed: 88, direction: 0 };
    gatt: object;

    constructor(readonly name: string, readonly switches: GadgetSwitches) {
      super();
      this.id = name;
      const gadget = this;
      this.gatt = {
        device: this,
        get connected() { return gadget.state.connected; },
        async connect() {
          gadget.attempts.push(Date.now());
          while (gadget.switches.hangs) await new Promise((resolve) => { setTimeout(resolve, 50); });
          if (!gadget.switches.powered) throw fail('NetworkError', '기기가 꺼져 있음');
          if (gadget.switches.refusals > 0) {
            gadget.switches.refusals -= 1;
            throw fail('NetworkError', '연결 거부');
          }
          if (!gadget.state.connected) {
            gadget.state.connected = true;
            gadget.session += 1;
          }
          return this;
        },
        disconnect() { gadget.drop(); },
        async getPrimaryService(service: number) {
          const { session } = gadget;
          gadget.checkSession(session);
          if (service !== SERVICE) throw fail('NotFoundError', '없는 서비스');
          return {
            async getCharacteristic(uuid: number) {
              gadget.checkSession(session);
              if (uuid !== WRITE && uuid !== NOTIFY) throw fail('NotFoundError', '없는 자리');
              const characteristic = new Characteristic(gadget, uuid, session);
              if (uuid === NOTIFY) gadget.notify = characteristic;
              return characteristic;
            },
          };
        },
      };
    }

    // 끊긴 뒤에는 전에 얻은 자리를 다시 쓸 수 없다.
    checkSession(session: number) {
      if (!this.state.connected) throw fail('NetworkError', '연결되어 있지 않음');
      if (session !== this.session) throw fail('InvalidStateError', '예전 연결의 자리');
    }

    drop() {
      if (!this.state.connected) return;
      this.state.connected = false;
      this.notify = undefined;
      this.dispatchEvent(new Event('gattserverdisconnected'));
    }

    setPower(on: boolean) {
      this.switches.powered = on;
      if (on) this.advertise();
      else this.drop();
    }

    watching = false;
    async watchAdvertisements({ signal }: { signal?: AbortSignal } = {}) {
      signal?.throwIfAborted();
      this.watching = true;
      signal?.addEventListener('abort', () => { this.watching = false; });
      setTimeout(() => this.advertise());
    }

    advertise() {
      if (this.watching && this.switches.powered) this.dispatchEvent(new Event('advertisementreceived'));
    }

    receive(bytes: number[]) {
      const hex = bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ').toUpperCase();
      this.received.push({ at: Date.now(), hex });
      const [head1, head2, kind, length] = bytes;
      if (head1 !== 0x55 || head2 !== 0xaa || bytes.length !== length + 6) return;
      this.apply(kind, bytes.slice(4, -2));
      const { notify } = this;
      if (!this.switches.replies || !notify?.notifying) return;
      queueMicrotask(() => {
        // 인사에는 다른 명령과 달리 지금 상태로 답한다.
        const reply = kind === 0x01
          ? [0x55, 0xff, kind, 0x0c, 0x64, this.switches.kind, 1, 0, 0, 0, 0, 0, 0, this.state.bright, this.state.speed, 0, 0, 1]
          : [0x55, 0xaa, kind, 1, 1, 0, 0];
        notify.value = new DataView(new Uint8Array(reply).buffer);
        notify.dispatchEvent(new Event('characteristicvaluechanged'));
      });
    }

    apply(kind: number, body: number[]) {
      const { state } = this;
      if (kind === 0x02) {
        this.edit = 'closed';
        const [type, effect, g, r, b] = body;
        const manyColors = type === 3 || effect === 203 || effect === 206;
        const next = manyColors ? unknownColor : color(g, r, b);
        // 실물처럼, 검은색 한 가지 색 조명으로는 머리가 꺼지지 않는다.
        state.leds = state.leds.map((led, i) => (next === '#000000' && i === HEAD - 1 ? led : next));
        [state.bright, state.speed, state.direction] = body.slice(8);
      } else if (kind === 0x03) {
        [state.bright] = body;
      } else if (kind === 0x04) {
        [state.speed] = body;
      } else if (kind === 0x05) {
        [state.direction] = body;
      } else if (kind === 0x09) {
        this.edit = 'opening';
      } else if (kind === 0x0a) {
        if (this.edit === 'opening') this.edit = 'open';
      } else if (kind === 0x07 && this.edit === 'open') {
        const [led, , g, r, b] = body;
        state.leds[led - 1] = color(g, r, b);
      } else if (kind === 0x08 && this.edit === 'open') {
        state.leds = state.leds.map((_, i) => color(body[i * 3], body[i * 3 + 1], body[i * 3 + 2]));
        [state.bright, state.speed] = body.slice(HEAD * 3 + 1);
      }
    }
  }

  const make = (key: GadgetName, kind: number) =>
    new Gadget(options.names[key], { kind, powered: true, replies: true, stalls: false, rejects: false, hangs: false, refusals: 0, ...options.gadgets[key] });
  const gadgets = {
    본체: make('본체', 0x00),
    베이스: make('베이스', 0x02),
  };

  type Filter = { name?: string; namePrefix?: string; services?: number[] };
  const choosers: GadgetName[][] = [];

  const remembered = () => new Set<GadgetName>(
    JSON.parse(sessionStorage.getItem(REMEMBERED_KEY) ?? 'null') ?? options.remembered);

  const bluetooth = {
    async requestDevice({ filters, exclusionFilters = [] }: { filters: Filter[]; exclusionFilters?: Filter[] }) {
      if (!navigator.userActivation.isActive) throw fail('SecurityError', '사용자가 누른 것이 아님');
      const shown = (['본체', '베이스'] as const).filter((key) => {
        const matches = ({ name, namePrefix, services }: Filter) =>
          (name === undefined || name === gadgets[key].name)
          && (namePrefix === undefined || gadgets[key].name.startsWith(namePrefix))
          && (services === undefined || services.every((service) => service === ADVERTISED));
        return gadgets[key].switches.powered && filters.some(matches) && !exclusionFilters.some(matches);
      });
      choosers.push(shown);
      const found = shown.find((key) => key === (options.picks ?? shown[0]));
      // 고를 기기가 없으면 사용자는 창을 닫을 수밖에 없다.
      if (options.cancelsChooser || !found) throw fail('NotFoundError', '고르는 창을 닫음');
      sessionStorage.setItem(REMEMBERED_KEY, JSON.stringify([...remembered().add(found)]));
      return gadgets[found];
    },
    ...(options.remembers && {
      async getDevices() {
        if (options.recallMs) await new Promise((resolve) => { setTimeout(resolve, options.recallMs); });
        return [...remembered()].map((key) => gadgets[key]);
      },
    }),
  };
  if (!options.remembers) {
    for (const gadget of Object.values(gadgets)) Object.defineProperty(gadget, 'watchAdvertisements', { value: undefined });
  }

  Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: bluetooth });
  window.fakeBluetooth = { options, choosers, gadgets };
}
