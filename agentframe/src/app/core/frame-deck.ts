import type { Block } from './block.model';
import { type AppResult, failWith, ok } from './results';

export type FrameSource = 'ws' | 'import';

export interface Frame {
  /** Session-wide sequence number (1, 2, 3 …). Stable even when old frames are dropped by the cap. */
  seq: number;
  block: Block;
  receivedAt: string;
  source: FrameSource;
}

export type AddFrameOutcome = 'shown' | 'queued' | 'duplicate';

export interface AddFrameCommand {
  block: Block;
  receivedAt: string;
  source: FrameSource;
}

export interface GoToFrameCommand {
  /** Zero-based position in the deck; clamped to the valid range. */
  index: number;
}

export interface DeckChange {
  deck: FrameDeck;
  frame: Frame;
}

export interface AddFrameResult {
  deck: FrameDeck;
  outcome: AddFrameOutcome;
  frame?: Frame;
}

export interface AddBatchResult {
  deck: FrameDeck;
  shown: number;
  queued: number;
  duplicates: number;
  /** The frame the batch left current, if the batch moved the view (the one to speak). */
  shownFrame?: Frame;
}

export const DEFAULT_MAX_FRAMES = 500;

/**
 * The frame history and the follow / unseen / navigation rules. Immutable:
 * every change returns a new deck, so a signal can simply hold the latest one.
 */
export class FrameDeck {
  private constructor(
    readonly frames: readonly Frame[],
    readonly currentIndex: number,
    readonly unseenCount: number,
    readonly maxFrames: number,
    private readonly seenIds: ReadonlySet<string>,
    private readonly nextSeq: number,
  ) {}

  static empty(maxFrames = DEFAULT_MAX_FRAMES): FrameDeck {
    return new FrameDeck([], -1, 0, Math.max(1, maxFrames), new Set(), 1);
  }

  /** True when on the newest frame (or the deck is empty): new frames are shown at once. */
  get isFollowing(): boolean {
    return this.currentIndex === this.frames.length - 1;
  }

  get current(): Frame | null {
    return this.frames[this.currentIndex] ?? null;
  }

  get length(): number {
    return this.frames.length;
  }

  add(cmd: AddFrameCommand): AppResult<AddFrameResult> {
    const id = cmd.block.id;
    if (this.seenIds.has(id)) {
      return ok({ deck: this, outcome: 'duplicate' }, [`Ignored duplicate block id "${id}"`]);
    }
    const frame: Frame = { seq: this.nextSeq, block: cmd.block, receivedAt: cmd.receivedAt, source: cmd.source };
    const seen = new Set(this.seenIds).add(id);
    const following = this.isFollowing;

    let frames = [...this.frames, frame];
    let current = following ? frames.length - 1 : this.currentIndex;
    let unseen = following ? 0 : this.unseenCount + 1;

    if (frames.length > this.maxFrames) {
      const drop = frames.length - this.maxFrames;
      frames = frames.slice(drop);
      current = Math.max(0, current - drop);
      unseen = Math.min(unseen, frames.length - 1 - current);
    }

    const deck = new FrameDeck(frames, current, unseen, this.maxFrames, seen, this.nextSeq + 1);
    return ok({ deck, outcome: following ? 'shown' : 'queued', frame });
  }

  /** Adds blocks in order, like N single adds. */
  addBatch(cmds: AddFrameCommand[]): AppResult<AddBatchResult> {
    let deck: FrameDeck = this;
    let shown = 0;
    let queued = 0;
    let duplicates = 0;
    let shownFrame: Frame | undefined;
    for (const cmd of cmds) {
      const res = deck.add(cmd);
      if (!res.ok) return res;
      deck = res.value.deck;
      if (res.value.outcome === 'shown') {
        shown++;
        shownFrame = res.value.frame;
      } else if (res.value.outcome === 'queued') queued++;
      else duplicates++;
    }
    const messages = [`${shown} shown, ${queued} queued, ${duplicates} duplicate`];
    return ok({ deck, shown, queued, duplicates, ...(shownFrame ? { shownFrame } : {}) }, messages);
  }

  goTo(cmd: GoToFrameCommand): AppResult<DeckChange> {
    if (!this.frames.length) return failWith('index', 'There are no frames yet');
    const index = Math.min(Math.max(0, Math.trunc(cmd.index)), this.frames.length - 1);
    const remaining = this.frames.length - 1 - index;
    const unseen = index > this.currentIndex ? Math.min(this.unseenCount, remaining) : this.unseenCount;
    const deck = new FrameDeck(this.frames, index, unseen, this.maxFrames, this.seenIds, this.nextSeq);
    return ok({ deck, frame: this.frames[index]! });
  }

  next(): AppResult<DeckChange> {
    if (this.currentIndex >= this.frames.length - 1) return failWith('index', 'Already on the newest frame');
    return this.goTo({ index: this.currentIndex + 1 });
  }

  prev(): AppResult<DeckChange> {
    if (this.currentIndex <= 0) return failWith('index', 'Already on the first frame');
    return this.goTo({ index: this.currentIndex - 1 });
  }

  jumpToLatest(): AppResult<DeckChange> {
    return this.goTo({ index: this.frames.length - 1 });
  }
}
