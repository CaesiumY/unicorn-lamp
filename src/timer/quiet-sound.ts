/**
 * 화면이 꺼져도 페이지가 멈추지 않게 내는, 들리지 않을 만큼 작은 소리.
 * 음악 알림이 뜨거나 듣던 음악이 끊기지 않게, 소리 파일을 재생하지 않고 직접 만든다. 완전한 무음은 소리로 쳐 주지 않는다.
 * 브라우저가 막지 않게 사용자가 누른 자리에서 바로 만들어야 한다.
 */
export class QuietSound {
  #audio: AudioContext | null = null;

  constructor() {
    try {
      const audio = new AudioContext();
      this.#audio = audio;
      // 화면이 꺼진 휴대폰에서 실물로 확인한 높이와 크기다.
      const tone = new OscillatorNode(audio, { frequency: 100 });
      tone.connect(new GainNode(audio, { gain: 0.002 })).connect(audio.destination);
      tone.start();
      audio.onstatechange = () => { this.keep(); };
      this.keep();
    } catch (error) {
      console.warn('소리를 만들지 못함', error);
    }
  }

  /** 소리가 나고 있으면 true. 전화 같은 것으로 멈췄으면 다시 내 본다. */
  keep() {
    if (this.#audio?.state === 'running') return true;
    this.#audio?.resume().catch((error) => console.warn('소리를 다시 내지 못함', error));
    return false;
  }

  stop() {
    if (!this.#audio) return;
    this.#audio.onstatechange = null;
    void this.#audio.close();
    this.#audio = null;
  }
}
