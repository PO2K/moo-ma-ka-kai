/** localStorage that never throws; falls back to memory for this visit. */
const mem: Record<string, string> = {};

export const store = {
  get(key: string): string | null {
    try {
      const v = localStorage.getItem(key);
      return v === null ? (mem[key] ?? null) : v;
    } catch {
      return mem[key] ?? null;
    }
  },
  set(key: string, value: string): void {
    mem[key] = value;
    try { localStorage.setItem(key, value); } catch { /* memory only */ }
  },
  del(key: string): void {
    delete mem[key];
    try { localStorage.removeItem(key); } catch { /* ignore */ }
  },
};

/** A private id for this device, so a reload or reconnect keeps your seat and hand. */
export function deviceToken(): string {
  let token = store.get('knr-token');
  if (!token) {
    const bytes = crypto.getRandomValues(new Uint8Array(18));
    token = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    store.set('knr-token', token);
  }
  return token;
}
