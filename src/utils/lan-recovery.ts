import type { WorkSession } from '../types';

export class LanRetry {
  failures = 0;
  retryAt = 0;

  failed(now: number) {
    this.failures = Math.min(4, this.failures + 1);
    this.retryAt = now + 4000 * 2 ** (this.failures - 1);
  }

  reset() {
    this.failures = 0;
    this.retryAt = 0;
  }
}

// Only aggregate event counts are replayed. Never queue screenshots or window titles.
export function reconcileInput(ws: WorkSession, snapshot: unknown) {
  const input = snapshot as { clicks?: number; keys?: number } | null;
  const valid = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
  if (!input || !valid(input.clicks) || !valid(input.keys)) return;
  const previous = ws.lanInput || { clicks: 0, keys: 0 };
  const clicks = Math.max(previous.clicks, input.clicks);
  const keys = Math.max(previous.keys, input.keys);
  ws.lanInput = { clicks, keys };
  ws.mouseEventsCount += clicks - previous.clicks;
  ws.keyboardEventsCount += keys - previous.keys;
}

// A stalled Electron IPC call must not block future LAN heartbeats.
export async function boundedSample<T>(request: Promise<T>, ms = 1500): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), ms); }),
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
