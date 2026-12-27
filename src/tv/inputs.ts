import type { BotMove, InputMsg, PadState } from '../shared/types';
import { clamp } from './kit/math';
interface Slot {
  pad: PadState;
  epoch: number;
  n: number;
  taps: number;
  shots: number;
  tapQ: number;
  shotQ: { x: number; y: number } | null;
  at: number;
}
const vec = (x: number, y: number) => {
  x = Number.isFinite(x) ? x : 0;
  y = Number.isFinite(y) ? y : 0;
  const m = Math.hypot(x, y);
  return m > 1 ? { x: x / m, y: y / m } : { x, y };
};
/** Latest controller state per player. Presses are counters, so a lost or repeated message never loses or doubles one. */
export class Inputs {
  private m = new Map<string, Slot>();
  private slot(id: string) {
    let s = this.m.get(id);
    if (!s) {
      s = {
        pad: { x: 0, y: 0, held: false, l: false, r: false },
        epoch: -1,
        n: -1,
        taps: 0,
        shots: 0,
        tapQ: 0,
        shotQ: null,
        at: 0,
      };
      this.m.set(id, s);
    }
    return s;
  }
  pad(id: string) {
    return this.slot(id).pad;
  }
  tap(id: string) {
    const s = this.slot(id);
    if (!s.tapQ) return false;
    s.tapQ = 0;
    return true;
  }
  shot(id: string) {
    const s = this.slot(id),
      q = s.shotQ;
    s.shotQ = null;
    return q;
  }
  receive(id: string, i: InputMsg, now: number) {
    const s = this.slot(id);
    if (i.e !== s.epoch) {
      s.epoch = i.e;
      s.n = -1;
      s.taps = i.a;
      s.shots = i.s;
    }
    if (i.n <= s.n) return;
    s.n = i.n;
    s.at = now;
    const v = vec(i.x, i.y),
      p = s.pad;
    p.x = v.x;
    p.y = v.y;
    p.held = !!i.h;
    p.l = !!i.l;
    p.r = !!i.r;
    if (i.a > s.taps) s.tapQ = 1;
    if (i.s > s.shots) s.shotQ = vec(i.sx, i.sy);
    s.taps = i.a;
    s.shots = i.s;
  }
  bot(id: string, b: BotMove) {
    const s = this.slot(id),
      v = vec(b.x ?? 0, b.y ?? 0);
    Object.assign(s.pad, { x: v.x, y: v.y, held: !!b.held, l: !!b.l, r: !!b.r });
    if (b.tap) s.tapQ = 1;
    if (b.shot) s.shotQ = vec(b.shot.x, b.shot.y);
  }
  /** A silent phone must not keep steering. */
  release(id: string, now: number, ms: number) {
    const s = this.slot(id);
    if (now - s.at > ms) Object.assign(s.pad, { x: 0, y: 0, held: false, l: false, r: false });
  }
  clearPresses() {
    for (const s of this.m.values()) {
      s.tapQ = 0;
      s.shotQ = null;
    }
  }
}
