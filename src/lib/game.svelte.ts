/**
 * Client-side game store.
 *
 * The server owns the game; this module holds the latest view it sent, keeps
 * the WebSocket alive, and exposes the handful of actions the screens call.
 * `game` is a Svelte 5 `$state` object, so components that read it re-render
 * automatically when a new view arrives.
 */
import type { ClientMsg, ServerMsg, View } from '../../shared/protocol';
import { armAudio, cuesFor, playCues } from './sound';
import { deviceToken, store } from './storage';

type Link = 'idle' | 'connecting' | 'open' | 'retry';

export const game = $state({
  name: store.get('knr-name') ?? '',
  screen: 'home' as 'home' | 'room',
  code: '',
  /** Latest view from the server; null until the first one arrives. */
  room: null as View | null,
  link: 'idle' as Link,
  /** Cards selected in hand, in the order they will be played. */
  sel: [] as string[],
  /** A room is being created. */
  busy: false,
  toast: '',
  /** Set for a few seconds when someone has just named the rule; drives the celebration overlay. */
  party: null as { who: string; rule: string } | null,
  /** Notification sounds are on (remembered per device). */
  sound: store.get('knr-sound') !== 'off',
});

let ws: WebSocket | null = null;
let retries = 0;
let retryTimer: ReturnType<typeof setTimeout> | undefined;
let toastTimer: ReturnType<typeof setTimeout> | undefined;

const HASH_ROOM = /^#room-(\d{4})$/;

/** Room code carried by the page link, if any. */
export function codeFromHash(): string {
  return location.hash.match(HASH_ROOM)?.[1] ?? '';
}

export function nameOf(id: string): string {
  return game.room?.players.find((p) => p.id === id)?.name ?? 'ใครสักคน';
}

export function toast(message: string): void {
  game.toast = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (game.toast = ''), 3800);
}

export function toggleSound(): void {
  game.sound = !game.sound;
  store.set('knr-sound', game.sound ? 'on' : 'off');
  if (game.sound) playCues(['pass']); // lets the player hear that it works
}

/* ---------- Connection ---------- */

function connect(): void {
  clearTimeout(retryTimer);
  game.link = retries ? 'retry' : 'connecting';
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const sock = new WebSocket(`${proto}//${location.host}/api/rooms/${game.code}/ws`);
  ws = sock;

  sock.onopen = () => {
    const hello: ClientMsg = { t: 'hello', token: deviceToken(), name: game.name };
    sock.send(JSON.stringify(hello));
  };

  sock.onmessage = (ev) => {
    let msg: ServerMsg;
    try { msg = JSON.parse(ev.data); } catch { return; }

    if (msg.t === 'state') {
      retries = 0;
      game.link = 'open';
      // A guess just ended the round: celebrate. Not on reload, when the round was already over.
      if (game.room?.phase === 'guess' && msg.s.phase === 'end' && msg.s.winner && msg.s.reveal) {
        game.party = { who: msg.s.winner, rule: msg.s.reveal };
      }
      if (game.sound) playCues(cuesFor(game.room, msg.s));
      game.room = msg.s;
      // Drop selected cards that are no longer in hand.
      if (game.sel.some((c) => !msg.s.hand.includes(c))) game.sel = game.sel.filter((c) => msg.s.hand.includes(c));
    } else if (msg.code === 'notfound') {
      const code = game.code;
      goHome();
      toast(`ไม่พบห้อง ${code} ตรวจรหัสอีกครั้ง`);
    } else {
      toast(msg.m ?? 'ทำรายการไม่สำเร็จ');
    }
  };

  // Dropped connection (phone locked, network change): keep trying while in a room.
  sock.onclose = () => {
    if (ws !== sock || game.screen !== 'room') return;
    game.link = 'retry';
    retryTimer = setTimeout(connect, Math.min(8000, 600 * 2 ** retries++));
  };
}

/** Send one action to the server. */
export function send(msg: ClientMsg): void {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
  else toast('กำลังเชื่อมต่อใหม่ รอสักครู่แล้วลองอีกครั้ง');
}

/* ---------- Rooms ---------- */

/** Validate and remember the nickname. Returns false (with a hint) if it is empty. */
export function commitName(raw: string): boolean {
  game.name = raw.trim().slice(0, 16);
  if (!game.name) {
    toast('ใส่ชื่อเล่นก่อน เพื่อนจะได้รู้ว่าใครเป็นใคร');
    return false;
  }
  store.set('knr-name', game.name);
  return true;
}

export function enterRoom(code: string): void {
  game.code = code;
  game.screen = 'room';
  game.room = null;
  game.sel = [];
  retries = 0;
  store.set('knr-code', code);
  location.hash = 'room-' + code;
  connect();
}

export async function createRoom(): Promise<void> {
  game.busy = true;
  try {
    const res = await fetch('/api/rooms', { method: 'POST' });
    if (!res.ok) throw new Error(`create failed: ${res.status}`);
    const { code } = (await res.json()) as { code: string };
    enterRoom(code);
  } catch (e) {
    console.error(e);
    toast('สร้างห้องไม่สำเร็จ ลองอีกครั้ง');
  } finally {
    game.busy = false;
  }
}

export function goHome(): void {
  clearTimeout(retryTimer);
  const old = ws;
  ws = null; // detach first so onclose does not schedule a reconnect
  try { old?.close(); } catch { /* ignore */ }
  game.screen = 'home';
  game.code = '';
  game.room = null;
  game.sel = [];
  game.party = null;
  game.link = 'idle';
  store.del('knr-code');
  location.hash = '';
}

export function leaveRoom(): void {
  if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'leave' } satisfies ClientMsg));
  goHome();
}

/* ---------- Boot ---------- */

/** Call once at startup. */
export function boot(): void {
  armAudio();

  // Reopen the room from the link or the last visit, if we already have a name.
  const code = codeFromHash() || store.get('knr-code');
  if (code && game.name) enterRoom(code);

  // Reconnect straight away when the phone comes back from sleep.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && game.screen === 'room' && (!ws || ws.readyState > WebSocket.OPEN)) {
      retries = 0;
      connect();
    }
  });
}
