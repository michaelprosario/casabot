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

/** Used when there is no page location (tests, SSR). */
export const DEFAULT_WS_URL = 'ws://localhost:2024/frames';
export const FRAMES_PATH = '/frames';

/**
 * Same-origin socket: `ng serve` proxies `/frames` to the CasaBot backend (proxy.conf.json), and the
 * built app is served by the backend itself. Works on localhost and behind Codespaces port forwarding.
 */
export function sameOriginWsUrl(loc: Pick<Location, 'protocol' | 'host'> | null): string {
  if (!loc?.host) return DEFAULT_WS_URL;
  return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}${FRAMES_PATH}`;
}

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
  const loc = typeof location !== 'undefined' ? location : null;
  const resolved: AgentFrameConfig = {
    wsUrl: resolveWsUrl(loc?.search ?? '', config.wsUrl ?? sameOriginWsUrl(loc)),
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
