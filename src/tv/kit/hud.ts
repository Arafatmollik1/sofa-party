import { css, onColor, SEATS, shapeSvg } from '../../shared/look';
import type { Player } from '../../shared/types';
export interface Chip {
  value: string;
  dim?: boolean;
  lead?: boolean;
}
const el = (cls: string, parent: HTMLElement) => {
  const e = document.createElement('div');
  e.className = cls;
  parent.append(e);
  return e;
};
/** Overlay used by the games: one chip per player, a timer and a short banner. */
export class Hud {
  readonly root: HTMLElement;
  private chipsEl: HTMLElement;
  private timerEl: HTMLElement;
  private bannerEl: HTMLElement;
  private map = new Map<string, { box: HTMLElement; val: HTMLElement; last: string }>();
  private lastT = '';
  private hide = 0;
  quiet = false;
  constructor(parent: HTMLElement, players: readonly Player[]) {
    this.root = el('hud', parent);
    this.chipsEl = el('chips', this.root);
    this.timerEl = el('timer', this.root);
    this.bannerEl = el('banner', this.root);
    for (const p of players) {
      const box = el('chip', this.chipsEl);
      box.style.background = p.css;
      box.style.color = onColor(p.seat);
      box.innerHTML = `<i>${shapeSvg(p.seat)}</i>`;
      const n = el('chip-name', box);
      n.textContent = p.name;
      const val = el('chip-val', box);
      this.map.set(p.id, { box, val, last: '' });
    }
  }
  chip(id: string, c: Chip) {
    const m = this.map.get(id);
    if (!m || this.quiet) return;
    const k = `${c.value}|${c.dim}|${c.lead}`;
    if (k === m.last) return;
    m.last = k;
    m.val.textContent = c.value;
    m.box.classList.toggle('dim', !!c.dim);
    m.box.classList.toggle('lead', !!c.lead);
  }
  /** null hides it. */
  timer(seconds: number | null) {
    if (this.quiet) return;
    const s = seconds === null ? '' : String(Math.max(0, Math.ceil(seconds)));
    if (s === this.lastT) return;
    this.lastT = s;
    this.timerEl.textContent = s;
    this.timerEl.classList.toggle('low', seconds !== null && seconds <= 10);
    this.timerEl.classList.toggle('on', seconds !== null);
  }
  banner(text: string, ms = 1400, seat?: number) {
    if (this.quiet) return;
    this.bannerEl.textContent = text;
    this.bannerEl.style.color = seat === undefined ? '#fff' : css(SEATS[seat]!.hex);
    this.bannerEl.classList.remove('on');
    void this.bannerEl.offsetWidth;
    this.bannerEl.classList.add('on');
    clearTimeout(this.hide);
    this.hide = window.setTimeout(() => this.bannerEl.classList.remove('on'), ms);
  }
  dispose() {
    clearTimeout(this.hide);
    this.root.remove();
  }
}
