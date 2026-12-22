import { Injectable, effect, signal } from '@angular/core';

const KEY = 'agentframe.speech';

interface StoredSettings {
  voiceURI?: string;
  rate?: number;
  muted?: boolean;
}

function load(): StoredSettings {
  try {
    const raw = globalThis.localStorage?.getItem(KEY);
    return raw ? (JSON.parse(raw) as StoredSettings) : {};
  } catch {
    return {};
  }
}

/** Voice, rate and mute preferences, persisted in localStorage. */
@Injectable({ providedIn: 'root' })
export class SpeechSettings {
  private readonly initial = load();
  readonly voiceURI = signal<string | undefined>(this.initial.voiceURI);
  readonly rate = signal<number>(clampRate(this.initial.rate ?? 1));
  readonly muted = signal<boolean>(this.initial.muted ?? false);

  constructor() {
    effect(() => {
      const value: StoredSettings = { voiceURI: this.voiceURI(), rate: this.rate(), muted: this.muted() };
      try {
        globalThis.localStorage?.setItem(KEY, JSON.stringify(value));
      } catch {
        /* storage unavailable (private mode) */
      }
    });
  }
}

export function clampRate(rate: number): number {
  return Number.isFinite(rate) ? Math.min(2, Math.max(0.5, rate)) : 1;
}
