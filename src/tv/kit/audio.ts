import type { MusicName, SfxName, VoiceName } from '../../shared/types';
type Name = SfxName | VoiceName | MusicName;
class Sound {
  private ac = new AudioContext({ latencyHint: 'interactive' });
  private bufs = new Map<string, Promise<AudioBuffer | null>>();
  private master = this.ac.createGain();
  private sfxG = this.ac.createGain();
  private musicG = this.ac.createGain();
  private voiceG = this.ac.createGain();
  private song: { name: string; src: AudioBufferSourceNode; g: GainNode } | null = null;
  private want: string | null = null;
  private last = new Map<string, number>();
  private voiceEnd = 0;
  quiet = false;
  constructor() {
    this.master.connect(this.ac.destination);
    for (const g of [this.sfxG, this.musicG, this.voiceG]) g.connect(this.master);
    this.musicG.gain.value = 0.5;
    this.voiceG.gain.value = 1;
    this.sfxG.gain.value = 0.8;
    const wake = () => void this.ac.resume();
    addEventListener('pointerdown', wake);
    addEventListener('keydown', wake);
    wake();
  }
  get blocked() {
    return this.ac.state !== 'running';
  }
  resume() {
    return this.ac.resume();
  }
  private load(n: string) {
    let p = this.bufs.get(n);
    if (!p) {
      p = fetch(`/audio/${n}.mp3`)
        .then(r => (r.ok && !r.headers.get('content-type')?.includes('html') ? r.arrayBuffer() : Promise.reject()))
        .then(b => this.ac.decodeAudioData(b))
        .catch(() => null);
      this.bufs.set(n, p);
    }
    return p;
  }
  preload(names: Name[]) {
    for (const n of names) void this.load(n);
  }
  sfx(n: SfxName, o: { volume?: number; rate?: number } = {}) {
    if (this.quiet || this.blocked) return;
    const now = this.ac.currentTime;
    if (now - (this.last.get(n) ?? -1) < 0.035) return;
    this.last.set(n, now);
    void this.load(n).then(b => {
      if (!b || this.ac.currentTime - now > 0.25) return;
      const s = this.ac.createBufferSource(),
        g = this.ac.createGain();
      s.buffer = b;
      s.playbackRate.value = o.rate ?? 1;
      g.gain.value = o.volume ?? 1;
      s.connect(g).connect(this.sfxG);
      s.start();
    });
  }
  loop(n: SfxName) {
    const g = this.ac.createGain();
    g.gain.value = 0;
    g.connect(this.sfxG);
    let s: AudioBufferSourceNode | null = null,
      dead = this.quiet;
    if (!dead)
      void this.load(n).then(b => {
        if (!b || dead) return;
        s = this.ac.createBufferSource();
        s.buffer = b;
        s.loop = true;
        s.connect(g);
        s.start(0, Math.random() * b.duration);
      });
    return {
      set: (v: number, r: number) => {
        g.gain.setTargetAtTime(v, this.ac.currentTime, 0.05);
        s?.playbackRate.setTargetAtTime(r, this.ac.currentTime, 0.05);
      },
      stop: () => {
        dead = true;
        g.gain.setTargetAtTime(0, this.ac.currentTime, 0.05);
        const k = s;
        setTimeout(() => {
          k?.stop();
          g.disconnect();
        }, 300);
      },
    };
  }
  say(n: VoiceName) {
    if (this.quiet || this.blocked) return;
    const asked = this.ac.currentTime;
    void this.load(n).then(b => {
      const t = this.ac.currentTime;
      if (!b || t - asked > 0.6 || (t < this.voiceEnd - 0.15 && !/^v_(three|two|one|go)$/.test(n))) return;
      const s = this.ac.createBufferSource();
      s.buffer = b;
      s.connect(this.voiceG);
      s.start();
      this.voiceEnd = t + b.duration;
      const m = this.musicG.gain;
      m.cancelScheduledValues(t);
      m.setTargetAtTime(0.2, t, 0.06);
      m.setTargetAtTime(0.5, t + b.duration, 0.35);
    });
  }
  music(n: MusicName | null) {
    if (n === this.want) return;
    this.want = n;
    const old = this.song;
    this.song = null;
    if (old) {
      old.g.gain.setTargetAtTime(0, this.ac.currentTime, 0.25);
      setTimeout(() => old.src.stop(), 1500);
    }
    if (!n) return;
    void this.load(n).then(b => {
      if (!b || this.want !== n || this.song) return;
      const src = this.ac.createBufferSource(),
        g = this.ac.createGain();
      src.buffer = b;
      src.loop = true;
      g.gain.value = 0;
      g.gain.setTargetAtTime(1, this.ac.currentTime, 0.4);
      src.connect(g).connect(this.musicG);
      src.start();
      this.song = { name: n, src, g };
    });
  }
  /** Used by the pause screen. */
  duck(on: boolean) {
    this.master.gain.setTargetAtTime(on ? 0.25 : 1, this.ac.currentTime, 0.1);
  }
}
export const sound = new Sound();
