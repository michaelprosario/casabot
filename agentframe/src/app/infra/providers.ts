import { type EnvironmentProviders, InjectionToken, makeEnvironmentProviders } from '@angular/core';
import { DEFAULT_MAX_FRAMES } from '../core/frame-deck';
import type { BlockSource, IdGenerator, SpeechService } from '../core/ports';
import { BrowserSpeechService } from './browser-speech.service';
import { CryptoIdGenerator } from './crypto-id-generator';
import { WebSocketBlockSource } from './websocket-block-source';

export interface AgentFrameConfig {
  wsUrl: string;
  maxFrames: number;
}

export const DEFAULT_WS_URL = 'ws://localhost:8787/frames';

export const AGENT_FRAME_CONFIG = new InjectionToken<AgentFrameConfig>('AGENT_FRAME_CONFIG');
/** The live source; typed as the concrete class so the UI can show its connection log. */
export const BLOCK_SOURCE = new InjectionToken<BlockSource & Partial<Pick<WebSocketBlockSource, 'log'>>>(
  'BLOCK_SOURCE',
);
export const SPEECH_SERVICE = new InjectionToken<
  SpeechService & Partial<Pick<BrowserSpeechService, 'voices' | 'paused'>>
>('SPEECH_SERVICE');
export const ID_GENERATOR = new InjectionToken<IdGenerator>('ID_GENERATOR');

/** `?ws=ws://host:port/path` in the page URL overrides the configured socket. */
export function resolveWsUrl(search: string, fallback: string): string {
  const override = new URLSearchParams(search).get('ws');
  if (!override) return fallback;
  try {
    const u = new URL(override);
    return u.protocol === 'ws:' || u.protocol === 'wss:' ? u.toString() : fallback;
  } catch {
    return fallback;
  }
}

export function provideAgentFrameInfra(config: Partial<AgentFrameConfig> = {}): EnvironmentProviders {
  const search = typeof location !== 'undefined' ? location.search : '';
  const resolved: AgentFrameConfig = {
    wsUrl: resolveWsUrl(search, config.wsUrl ?? DEFAULT_WS_URL),
    maxFrames: config.maxFrames ?? DEFAULT_MAX_FRAMES,
  };
  return makeEnvironmentProviders([
    { provide: AGENT_FRAME_CONFIG, useValue: resolved },
    {
      provide: BLOCK_SOURCE,
      useFactory: () =>
        new WebSocketBlockSource({
          url: resolved.wsUrl,
          win: typeof window !== 'undefined' ? window : null,
          doc: typeof document !== 'undefined' ? document : null,
        }),
    },
    { provide: SPEECH_SERVICE, useFactory: () => new BrowserSpeechService() },
    { provide: ID_GENERATOR, useFactory: () => new CryptoIdGenerator() },
  ]);
}
