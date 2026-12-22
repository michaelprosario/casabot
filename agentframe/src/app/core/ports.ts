/** Generates ids for blocks that arrive without one. */
export interface IdGenerator {
  next(): string;
}

export type ConnectionStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';

/** One incoming message. `raw` is parsed JSON, or the original text when `invalidJson` is set. */
export interface SourceMessage {
  raw: unknown;
  receivedAt: string;
  invalidJson?: boolean;
}

/** Minimal observable shape (an RxJS Observable satisfies it), so Core stays framework-free. */
export interface Subscribable<T> {
  subscribe(next: (value: T) => void): { unsubscribe(): void };
}

/** A readable value that can be observed; satisfied by an Angular Signal. */
export type Readable<T> = () => T;

/** A push channel of agent blocks (WebSocket, relay, …). */
export interface BlockSource {
  readonly messages: Subscribable<SourceMessage>;
  readonly status: Readable<ConnectionStatus>;
  readonly url: string;
  connect(): void;
  disconnect(): void;
}

export interface SpeakOptions {
  voiceURI?: string;
  rate?: number;
}

/** Text-to-speech. */
export interface SpeechService {
  readonly speaking: Readable<boolean>;
  readonly supported: boolean;
  /** Call from inside a user click to satisfy the browser's user-activation rule. */
  unlock(): void;
  /** Speaks the chunks in order, cancelling anything already playing. */
  speak(chunks: string[], opts?: SpeakOptions): void;
  stop(): void;
  pause(): void;
  resume(): void;
}
