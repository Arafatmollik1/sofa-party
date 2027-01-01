import type { InputMsg, PadKind, Tell } from '../shared/types';
import { shapeSvg } from '../shared/look';
import { cog, swapped } from './settings';
type State = Omit<InputMsg, 't' | 'e' | 'n'>;
export interface PadView {
  tell(t: Tell): void;
  bar(line: string, pause: (() => void) | null): void;
  /** The player changed which side is which. */
  sides(): void;
  dispose(): void;
}
const AIM = 105,
  STICK = 58;
/** The controller. Sends the whole state on every change and 30 times a second. */
export function mountPad(
  root: HTMLElement,
  kind: PadKind,
  text: { main: string; action?: string },
  me: { seat: number; name: string },
  send: (s: State) => void,
): PadView {
  const st: State = { x: 0, y: 0, h: 0, l: 0, r: 0, a: 0, s: 0, sx: 0, sy: 0 },
    ptr = new Map<number, { x: number; y: number; zone: string }>();
  let main = -1,
    sx = 0,
    sy = 0,
    sent = 0,
    swap = false,
    cool = 0,
    note = '',
    line = '';
  const box = document.createElement('div');
  box.className = `pad ${kind}`;
  box.innerHTML = `<div class="top"><i>${shapeSvg(me.seat)}</i><b></b><span></span>${cog}<button class="hold" hidden aria-label="Pause"><svg viewBox="0 0 24 24"><path d="M7 4v16M17 4v16"/></svg></button></div>
  <div class="zone">${kind === 'halves' ? '<div class="half l"><svg viewBox="0 0 24 24"><path d="M15 4l-8 8 8 8"/></svg></div><div class="half r"><svg viewBox="0 0 24 24"><path d="M9 4l8 8-8 8"/></svg></div>' : kind === 'steer' ? `<div class="drag"></div><div class="act"><u></u><b>${text.action ?? 'Go'}</b></div>` : '<div class="drag"></div>'}<p class="hint">${text.main}</p><div class="ring"></div><div class="knob"></div><svg class="arrow" viewBox="0 0 40 200"><path d="M20 196V20M4 42L20 8l16 34"/></svg></div>`;
  root.append(box);
  (box.querySelector('.top b') as HTMLElement).textContent = me.name;
  const $ = (s: string) => box.querySelector(s) as HTMLElement,
    zone = $('.zone'),
    ring = $('.ring'),
    knob = $('.knob'),
    arrow = box.querySelector('.arrow') as SVGElement,
    hint = $('.hint'),
    act = box.querySelector('.act') as HTMLElement | null,
    btn = $('.hold'),
    words = () => {
      $('.top span').textContent = note || line;
    };
  const push = () => {
    sent = performance.now();
    send({ ...st });
  };
  const draw = () => {
    const on = main >= 0;
    ring.classList.toggle('on', on);
    knob.classList.toggle('on', on);
    hint.classList.toggle('off', on || ptr.size > 0);
    if (on) {
      const R = kind === 'aim' ? AIM : STICK;
      ring.style.transform = `translate(${sx}px,${sy}px)`;
      knob.style.transform = `translate(${sx + st.x * R}px,${sy + st.y * R}px)`;
      const m = Math.hypot(st.x, st.y);
      arrow.style.opacity = kind === 'aim' && m > 0.18 ? '1' : '0';
      arrow.style.transform = `translate(${sx}px,${sy}px) rotate(${Math.atan2(st.x, -st.y)}rad) scaleY(${0.5 + m * 0.9})`;
    } else arrow.style.opacity = '0';
    box.querySelector('.half.l')?.classList.toggle('on', !!st.l);
    box.querySelector('.half.r')?.classList.toggle('on', !!st.r);
  };
  const halves = () => {
    let l: 0 | 1 = 0,
      r: 0 | 1 = 0;
    for (const p of ptr.values())
      if (p.zone === 'l') l = 1;
      else r = 1;
    st.l = l;
    st.r = r;
  };
  const move = (x: number, y: number) => {
    const R = kind === 'aim' ? AIM : STICK;
    let vx = (x - sx) / R,
      vy = (y - sy) / R;
    const m = Math.hypot(vx, vy);
    if (m > 1) {
      vx /= m;
      vy /= m;
      if (kind === 'steer') {
        sx = x - vx * R;
        sy = y - vy * R;
      }
    }
    if (kind === 'steer' && m < 0.14) vx = vy = 0;
    st.x = +vx.toFixed(3);
    st.y = +vy.toFixed(3);
  };
  const at = (e: PointerEvent) => {
    const r = zone.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width };
  };
  const down = (e: PointerEvent) => {
    e.preventDefault();
    try {
      zone.setPointerCapture(e.pointerId);
    } catch {
      /* finger already gone */
    }
    const p = at(e);
    if (kind === 'halves') {
      ptr.set(e.pointerId, { ...p, zone: p.x < p.w / 2 ? 'l' : 'r' });
      halves();
    } else if (kind === 'steer' && (swap ? p.x < p.w * 0.4 : p.x > p.w * 0.6)) {
      ptr.set(e.pointerId, { ...p, zone: 'act' });
      st.a++;
      st.r = 1;
      act!.classList.remove('hit');
      void act!.offsetWidth;
      act!.classList.add('hit');
      try {
        navigator.vibrate?.(15);
      } catch {
        /* unsupported */
      }
    } else if (main < 0) {
      main = e.pointerId;
      ptr.set(main, { ...p, zone: 'drag' });
      sx = p.x;
      sy = p.y;
      st.x = st.y = 0;
      st.h = 1;
    }
    push();
    draw();
  };
  const mv = (e: PointerEvent) => {
    const k = ptr.get(e.pointerId);
    if (!k) return;
    const p = at(e);
    if (kind === 'halves') {
      const z = p.x < p.w / 2 ? 'l' : 'r';
      if (z === k.zone) return;
      k.zone = z;
      halves();
      push();
      draw();
    } else if (e.pointerId === main) {
      move(p.x, p.y);
      if (performance.now() - sent > 14) push();
      draw();
    }
  };
  const up = (e: PointerEvent) => {
    if (!ptr.delete(e.pointerId)) return;
    if (kind === 'steer') {
      st.r = 0;
      for (const p of ptr.values()) if (p.zone === 'act') st.r = 1;
    }
    if (kind === 'halves') halves();
    else if (e.pointerId === main) {
      if (kind === 'aim' && e.type === 'pointerup' && Math.hypot(st.x, st.y) > 0.18) {
        st.s++;
        st.sx = st.x;
        st.sy = st.y;
        try {
          navigator.vibrate?.(20);
        } catch {
          /* unsupported */
        }
      }
      main = -1;
      st.x = st.y = 0;
      st.h = 0;
    }
    push();
    draw();
  };
  const clear = () => {
      if (!ptr.size && main < 0) return;
      ptr.clear();
      main = -1;
      st.x = st.y = 0;
      st.h = st.l = st.r = 0;
      push();
      draw();
    },
    block = (e: Event) => {
      if (e.cancelable && !(e.target as Element).closest?.('button, .sheet')) e.preventDefault();
    };
  const sides = () => {
    // Left and right are directions in `halves`, and `aim` uses the whole screen.
    swap = kind === 'steer' && swapped();
    box.classList.toggle('swap', swap);
    clear();
  };
  /** Lets go of a finger the browser forgot to report. Waits a moment: pointerup may still come, and by then another finger may be down. */
  const lost = (id: number, ms: number) => {
      const p = ptr.get(id);
      if (p)
        setTimeout(() => {
          if (ptr.get(id) === p) up({ pointerId: id, type: 'pointercancel' } as PointerEvent);
        }, ms);
    },
    touchEnd = (e: TouchEvent) => {
      if (!e.touches.length) for (const id of ptr.keys()) lost(id, 60);
    };
  zone.addEventListener('pointerdown', down);
  zone.addEventListener('pointermove', mv);
  zone.addEventListener('pointerup', up);
  zone.addEventListener('pointercancel', up);
  zone.addEventListener('lostpointercapture', e => lost(e.pointerId, 0));
  zone.addEventListener('touchend', touchEnd);
  zone.addEventListener('touchcancel', touchEnd);
  document.addEventListener('touchmove', block, { passive: false });
  zone.addEventListener('touchstart', block, { passive: false });
  addEventListener('blur', clear);
  document.addEventListener('visibilitychange', clear);
  const id = setInterval(() => {
    if (performance.now() - sent > 30) push();
  }, 33);
  sides();
  push();
  draw();
  return {
    tell(t) {
      if (t.note !== undefined) {
        note = t.note;
        words();
      }
      if (t.mood) {
        box.classList.toggle('out', t.mood === 'out');
        box.classList.toggle('win', t.mood === 'win');
      }
      if (t.cooldownMs && act) {
        const u = act.querySelector('u') as HTMLElement;
        clearTimeout(cool);
        act.classList.add('cool');
        u.style.transition = 'none';
        u.style.transform = 'scaleY(1)';
        void u.offsetWidth;
        u.style.transition = `transform ${t.cooldownMs}ms linear`;
        u.style.transform = 'scaleY(0)';
        cool = window.setTimeout(() => act.classList.remove('cool'), t.cooldownMs);
      }
    },
    bar(l, pause) {
      line = l;
      words();
      btn.hidden = !pause;
      btn.onclick = pause;
    },
    sides,
    dispose() {
      clearInterval(id);
      clearTimeout(cool);
      document.removeEventListener('touchmove', block);
      removeEventListener('blur', clear);
      document.removeEventListener('visibilitychange', clear);
      box.remove();
    },
  };
}
