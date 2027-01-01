// The controller settings of this phone. Every player has their own, and the phone remembers them.
import { store } from './store';

/** True when this player moves with the right hand and has the button on the left. */
export const swapped = () => store.get('sofa-swap') === '1';

const wheel = Array.from({ length: 8 }, (_, i) =>
  [
    [-16, 7.4],
    [-9, 10.8],
    [9, 10.8],
    [16, 7.4],
  ].map(([a, r]) => {
    const t = ((i * 45 + a!) * Math.PI) / 180;
    return `${(12 + Math.sin(t) * r!).toFixed(1)} ${(12 - Math.cos(t) * r!).toFixed(1)}`;
  }),
).flat();
/** The button that opens the settings. main.ts listens for it, wherever it is. */
export const cog = `<button class="cog" data-settings aria-label="Controller settings"><svg viewBox="0 0 24 24"><path d="M${wheel.join('L')}ZM12 8.5a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7Z"/></svg></button>`;

let sheet: HTMLElement | null = null;
export function closeSettings() {
  sheet?.remove();
  sheet = null;
}
export function openSettings(changed: () => void) {
  closeSettings();
  const s = (sheet = document.createElement('div')),
    move = '<i class="m"><u></u></i>',
    button = '<i class="b"><u></u></i>';
  s.className = 'ask sheet';
  s.setAttribute('role', 'dialog');
  s.setAttribute('aria-modal', 'true');
  s.setAttribute('aria-labelledby', 'sheet');
  s.innerHTML = `<div><h2 id="sheet" tabindex="-1">Your controller</h2><p>Which side do you want to move with?</p><div class="sides"><button data-swap="0"><span>${move}${button}</span><b>Left</b></button><button data-swap="1"><span>${button}${move}</span><b>Right</b></button></div><p><small>The action button goes on the other side. In games without a button nothing changes.</small></p><button class="big" id="done">Done</button></div>`;
  const show = () =>
    s.querySelectorAll<HTMLElement>('[data-swap]').forEach(b => {
      b.setAttribute('aria-pressed', String((b.dataset.swap === '1') === swapped()));
      b.onclick = () => {
        store.set('sofa-swap', b.dataset.swap!);
        show();
        changed();
      };
    });
  show();
  s.querySelector<HTMLElement>('#done')!.onclick = closeSettings;
  document.body.append(s);
  s.querySelector<HTMLElement>('#sheet')!.focus({ preventScroll: true });
}
