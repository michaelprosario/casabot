import type { SourceMessage } from '../core/ports';
import { type WebSocketLike, WebSocketBlockSource, backoffDelay } from './websocket-block-source';

class FakeSocket implements WebSocketLike {
  onopen: ((ev: unknown) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  closed = false;
  constructor(readonly url: string) {}
  close() {
    this.closed = true;
  }
  // test helpers
  open() {
    this.onopen?.({});
  }
  drop() {
    this.onclose?.({});
  }
  send(data: unknown) {
    this.onmessage?.({ data });
  }
}

function setup() {
  const sockets: FakeSocket[] = [];
  const source = new WebSocketBlockSource({
    url: 'ws://test/frames',
    factory: (url) => {
      const s = new FakeSocket(url);
      sockets.push(s);
      return s;
    },
    random: () => 0,
    now: () => new Date('2026-12-21T00:00:00Z'),
  });
  const received: SourceMessage[] = [];
  source.messages.subscribe((m) => received.push(m));
  return { source, sockets, received, last: () => sockets[sockets.length - 1]! };
}

describe('WebSocketBlockSource', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('goes idle → connecting → open', () => {
    const { source, last } = setup();
    expect(source.status()).toBe('idle');
    source.connect();
    expect(source.status()).toBe('connecting');
    expect(last().url).toBe('ws://test/frames');
    last().open();
    expect(source.status()).toBe('open');
  });

  it('parses JSON text frames and passes non-JSON through, ignoring binary', () => {
    const { source, last, received } = setup();
    source.connect();
    last().open();
    last().send('{"type":"markdown","text":"hi"}');
    last().send('not json');
    last().send(new ArrayBuffer(4));
    expect(received).toEqual([
      { raw: { type: 'markdown', text: 'hi' }, receivedAt: '2026-12-21T00:00:00.000Z' },
      { raw: 'not json', receivedAt: '2026-12-21T00:00:00.000Z', invalidJson: true },
    ]);
  });

  it('reconnects with exponential backoff capped at 10 s', () => {
    const { source, sockets, last } = setup();
    source.connect();
    const delays = [500, 1000, 2000, 4000, 8000, 10000, 10000];
    for (const d of delays) {
      last().drop();
      expect(source.status()).toBe('reconnecting');
      const before = sockets.length;
      vi.advanceTimersByTime(d - 1);
      expect(sockets.length).toBe(before);
      vi.advanceTimersByTime(1);
      expect(sockets.length).toBe(before + 1);
    }
  });

  it('resets the backoff after 30 s of a healthy connection', () => {
    const { source, sockets, last } = setup();
    source.connect();
    last().drop();
    vi.advanceTimersByTime(500);
    last().drop();
    vi.advanceTimersByTime(1000);
    last().open();
    vi.advanceTimersByTime(30_000);
    last().drop();
    const before = sockets.length;
    vi.advanceTimersByTime(500);
    expect(sockets.length).toBe(before + 1);
  });

  it('disconnect closes the socket and stops reconnecting', () => {
    const { source, sockets, last } = setup();
    source.connect();
    last().open();
    const s = last();
    source.disconnect();
    expect(s.closed).toBe(true);
    expect(source.status()).toBe('closed');
    vi.advanceTimersByTime(60_000);
    expect(sockets.length).toBe(1);
  });

  it('keeps a capped connection log', () => {
    const { source, last } = setup();
    source.connect();
    for (let i = 0; i < 40; i++) {
      last().drop();
      vi.runOnlyPendingTimers();
    }
    expect(source.log().length).toBe(50);
  });

  it('adds up to 20 % jitter', () => {
    expect(backoffDelay(0, () => 1)).toBe(600);
    expect(backoffDelay(10, () => 0.5)).toBe(11000);
  });
});

describe('sameOriginWsUrl', async () => {
  const { sameOriginWsUrl, DEFAULT_WS_URL } = await import('./providers');
  it('uses ws for http pages and wss for https pages', () => {
    expect(sameOriginWsUrl({ protocol: 'http:', host: 'localhost:4300' })).toBe('ws://localhost:4300/frames');
    expect(sameOriginWsUrl({ protocol: 'https:', host: 'x-4300.app.github.dev' })).toBe(
      'wss://x-4300.app.github.dev/frames',
    );
  });
  it('falls back without a location', () => {
    expect(sameOriginWsUrl(null)).toBe(DEFAULT_WS_URL);
  });
});
