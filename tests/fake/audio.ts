declare global {
  interface Window {
    fakeAudio: {
      /** true면 휴대폰이 소리를 막은 것처럼, 소리가 시작되지 않는다. */
      blocked: boolean;
      sounds: AudioContext[];
    };
  }
}

/** 소리는 브라우저가 실제로 내고, 시험이 들여다보고 막을 수만 있게 한다. 브라우저 안에서 실행된다. */
export function installFakeAudio() {
  const fake = { blocked: false, sounds: [] as AudioContext[] };
  const Real = window.AudioContext;
  window.AudioContext = class extends Real {
    constructor() {
      super();
      fake.sounds.push(this);
    }
    get state() { return fake.blocked && super.state !== 'closed' ? 'suspended' : super.state; }
    async resume() { if (!fake.blocked) await super.resume(); }
  };
  window.fakeAudio = fake;
}
