/** What this phone remembers. Private windows may refuse, and then it lasts until the page closes. */
const here = new Map<string, string>();
export const store = {
  get(k: string) {
    try {
      return localStorage.getItem(k) ?? here.get(k) ?? null;
    } catch {
      return here.get(k) ?? null;
    }
  },
  set(k: string, v: string) {
    here.set(k, v);
    try {
      localStorage.setItem(k, v);
    } catch {
      /* private mode */
    }
  },
  del(k: string) {
    here.delete(k);
    try {
      localStorage.removeItem(k);
    } catch {
      /* private mode */
    }
  },
};
