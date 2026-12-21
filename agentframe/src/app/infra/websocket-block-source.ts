import { signal } from '@angular/core';
import { Subject } from 'rxjs';
import type { BlockSource, ConnectionStatus, SourceMessage } from '../core/ports';

/** The subset of the browser WebSocket we use; lets tests inject a fake. */
export interface WebSocketLike {
  onopen: ((ev: unknown) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  close(): void;
}

export type WebSocketFactory = (url: string) => WebSocketLike;

export interface ConnectionEvent {
  at: string;
  status: ConnectionStatus;
  detail?: string;
}

export interface WebSocketBlockSourceOptions {
  url: string;
  factory?: WebSocketFactory;
  /** 0..1 random source for jitter; inject `() => 0` in tests for an exact schedule. */
  random?: () => number;
  now?: () => Date;
  /** Window/document to listen for `online` and `visibilitychange`; omit in tests. */
  win?: Pick<Window, 'addEventListener' | 'removeEventListener'> | null;
  doc?: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'> | null;
}

export const BACKOFF_BASE_MS = 500;
export const BACKOFF_MAX_MS = 10_000;
export const HEALTHY_RESET_MS = 30_000;
export const LOG_MAX = 50;

/** Delay before reconnect attempt `n` (0-based): 0.5 s, 1 s, 2 s … capped at 10 s, plus up to 20 % jitter. */
export function backoffDelay(attempt: number, random: () => number): number {
  const base = Math.min(BACKOFF_BASE_MS * 2 ** attempt, BACKOFF_MAX_MS);
  return Math.round(base * (1 + 0.2 * random()));
}

/** Reconnecting WebSocket that emits one SourceMessage per text frame. */
export class WebSocketBlockSource implements BlockSource {
  readonly url: string;
  private readonly subject = new Subject<SourceMessage>();
  readonly messages = this.subject.asObservable();
  private readonly _status = signal<ConnectionStatus>('idle');
  readonly status = this._status.asReadonly();
  private readonly _log = signal<ConnectionEvent[]>([]);
  readonly log = this._log.asReadonly();

  private readonly factory: WebSocketFactory;
  private readonly random: () => number;
  private readonly now: () => Date;
  private socket: WebSocketLike | null = null;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private healthyTimer: ReturnType<typeof setTimeout> | null = null;
  private wanted = false;
  private listening = false;

  constructor(private readonly opts: WebSocketBlockSourceOptions) {
    this.url = opts.url;
    this.factory = opts.factory ?? ((url) => new WebSocket(url) as unknown as WebSocketLike);
    this.random = opts.random ?? Math.random;
    this.now = opts.now ?? (() => new Date());
  }

  connect(): void {
    this.wanted = true;
    this.listen();
    if (this.socket) return;
    this.open(this.attempt === 0 ? 'connecting' : 'reconnecting');
  }

  disconnect(): void {
    this.wanted = false;
    this.clearTimers();
    this.unlisten();
    const s = this.socket;
    this.socket = null;
    if (s) {
      s.onopen = s.onclose = s.onerror = s.onmessage = null;
      s.close();
    }
    this.setStatus('closed');
  }

  private open(status: ConnectionStatus): void {
    this.setStatus(status);
    let socket: WebSocketLike;
    try {
      socket = this.factory(this.url);
    } catch (e) {
      this.setStatus('reconnecting', e instanceof Error ? e.message : 'could not open socket');
      this.scheduleRetry();
      return;
    }
    this.socket = socket;
    socket.onopen = () => {
      this.setStatus('open');
      this.healthyTimer = setTimeout(() => (this.attempt = 0), HEALTHY_RESET_MS);
    };
    socket.onmessage = (ev) => this.onMessage(ev.data);
    socket.onerror = () => {
      /* onclose follows; nothing else to do */
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      if (this.healthyTimer) clearTimeout(this.healthyTimer);
      this.healthyTimer = null;
      if (!this.wanted) return;
      this.setStatus('reconnecting');
      this.scheduleRetry();
    };
  }

  private onMessage(data: unknown): void {
    if (typeof data !== 'string') return; // binary frames are ignored
    const receivedAt = this.now().toISOString();
    try {
      this.subject.next({ raw: JSON.parse(data), receivedAt });
    } catch {
      this.subject.next({ raw: data, receivedAt, invalidJson: true });
    }
  }

  private scheduleRetry(): void {
    if (this.retryTimer) return;
    const delay = backoffDelay(this.attempt, this.random);
    this.attempt++;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.wanted && !this.socket) this.open('reconnecting');
    }, delay);
  }

  /** Skip the backoff wait (network came back, tab became visible). */
  private retryNow = (): void => {
    if (!this.wanted || this.socket) return;
    if (this.opts.doc && this.opts.doc.visibilityState !== 'visible') return;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    this.open('reconnecting');
  };

  private listen(): void {
    if (this.listening) return;
    this.listening = true;
    this.opts.win?.addEventListener('online', this.retryNow);
    this.opts.doc?.addEventListener('visibilitychange', this.retryNow);
  }

  private unlisten(): void {
    if (!this.listening) return;
    this.listening = false;
    this.opts.win?.removeEventListener('online', this.retryNow);
    this.opts.doc?.removeEventListener('visibilitychange', this.retryNow);
  }

  private clearTimers(): void {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.healthyTimer) clearTimeout(this.healthyTimer);
    this.retryTimer = this.healthyTimer = null;
  }

  private setStatus(status: ConnectionStatus, detail?: string): void {
    this._status.set(status);
    const event: ConnectionEvent = { at: this.now().toISOString(), status, ...(detail ? { detail } : {}) };
    this._log.update((log) => [...log, event].slice(-LOG_MAX));
  }
}
