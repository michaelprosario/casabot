import type { Block } from './block.model';
import { type AddFrameCommand, FrameDeck } from './frame-deck';
import { md } from './test-helpers';

const cmd = (block: Block): AddFrameCommand => ({ block, receivedAt: 'now', source: 'ws' });

function add(deck: FrameDeck, id: string) {
  const res = deck.add(cmd(md(id)));
  if (!res.ok) throw new Error('add failed');
  return res.value;
}

function must<T>(res: { ok: true; value: T } | { ok: false }): T {
  if (!res.ok) throw new Error('expected ok');
  return res.value;
}

function deckOf(...ids: string[]): FrameDeck {
  return ids.reduce((d, id) => add(d, id).deck, FrameDeck.empty());
}

describe('FrameDeck', () => {
  it('1: empty deck + add → frame 0 is current, shown', () => {
    const empty = FrameDeck.empty();
    expect(empty.currentIndex).toBe(-1);
    expect(empty.isFollowing).toBe(true);
    const { deck, outcome, frame } = add(empty, 'a');
    expect(outcome).toBe('shown');
    expect(deck.currentIndex).toBe(0);
    expect(deck.current?.block.id).toBe('a');
    expect(frame?.seq).toBe(1);
    expect(empty.length).toBe(0); // immutable
  });

  it('2: following + add → new frame becomes current', () => {
    const { deck, outcome } = add(deckOf('a', 'b'), 'c');
    expect(outcome).toBe('shown');
    expect(deck.currentIndex).toBe(2);
    expect(deck.unseenCount).toBe(0);
  });

  it('3: not following + add → current stays, unseen grows, queued', () => {
    let deck = must(deckOf('a', 'b').prev()).deck;
    const r1 = add(deck, 'c');
    expect(r1.outcome).toBe('queued');
    deck = add(r1.deck, 'd').deck;
    expect(deck.currentIndex).toBe(0);
    expect(deck.unseenCount).toBe(2);
    expect(deck.isFollowing).toBe(false);
  });

  it('4: moving forward past unseen frames decreases unseen; reaching the end resets it', () => {
    let deck = must(deckOf('a', 'b').prev()).deck; // on a (0), b is old
    deck = add(add(add(deck, 'c').deck, 'd').deck, 'e').deck; // 3 unseen: c d e
    expect(deck.unseenCount).toBe(3);
    deck = must(deck.next()).deck; // on b: c d e still ahead
    expect(deck.unseenCount).toBe(3);
    deck = must(deck.next()).deck; // on c: d e ahead
    expect(deck.unseenCount).toBe(2);
    deck = must(deck.prev()).deck; // going back keeps the count
    expect(deck.unseenCount).toBe(2);
    deck = must(deck.goTo({ index: 4 })).deck;
    expect(deck.unseenCount).toBe(0);
  });

  it('4: jumpToLatest resets unseen', () => {
    let deck = must(deckOf('a', 'b').goTo({ index: 0 })).deck;
    deck = add(deck, 'c').deck;
    const jumped = must(deck.jumpToLatest());
    expect(jumped.deck.currentIndex).toBe(2);
    expect(jumped.deck.unseenCount).toBe(0);
    expect(jumped.frame.block.id).toBe('c');
  });

  it('5: duplicate id → no change', () => {
    const deck = deckOf('a', 'b');
    const res = add(deck, 'a');
    expect(res.outcome).toBe('duplicate');
    expect(res.deck).toBe(deck);
  });

  it('6: next on the last and prev on the first fail with a message', () => {
    const deck = deckOf('a', 'b');
    expect(deck.next()).toMatchObject({ ok: false, messages: ['Already on the newest frame'] });
    const first = must(deck.prev()).deck;
    expect(first.prev()).toMatchObject({ ok: false, messages: ['Already on the first frame'] });
    expect(FrameDeck.empty().jumpToLatest().ok).toBe(false);
  });

  it('goTo clamps out-of-range indexes', () => {
    const deck = deckOf('a', 'b', 'c');
    expect(must(deck.goTo({ index: -5 })).deck.currentIndex).toBe(0);
    expect(must(deck.goTo({ index: 99 })).deck.currentIndex).toBe(2);
  });

  it('7: a batch behaves like N adds and reports the last shown frame', () => {
    const res = must(FrameDeck.empty().addBatch(['a', 'b', 'a', 'c'].map((id) => cmd(md(id)))));
    expect(res).toMatchObject({ shown: 3, queued: 0, duplicates: 1 });
    expect(res.shownFrame?.block.id).toBe('c');
    expect(res.deck.currentIndex).toBe(2);

    const back = must(res.deck.prev()).deck;
    const queued = must(back.addBatch([cmd(md('d')), cmd(md('e'))]));
    expect(queued).toMatchObject({ shown: 0, queued: 2 });
    expect(queued.shownFrame).toBeUndefined();
    expect(queued.deck.unseenCount).toBe(2);
  });

  it('8: caps the deck, dropping the oldest frames and shifting indexes', () => {
    let deck = FrameDeck.empty(3);
    for (const id of ['a', 'b', 'c', 'd']) deck = add(deck, id).deck;
    expect(deck.frames.map((f) => f.block.id)).toEqual(['b', 'c', 'd']);
    expect(deck.currentIndex).toBe(2);
    expect(deck.frames[0]!.seq).toBe(2);

    // Viewing c (index 1); adding e drops b, current shifts to index 0 (still c).
    deck = must(deck.goTo({ index: 1 })).deck;
    deck = add(deck, 'e').deck;
    expect(deck.current?.block.id).toBe('c');
    expect(deck.currentIndex).toBe(0);

    // Current frame dropped → moves to the new first frame.
    deck = add(deck, 'f').deck;
    expect(deck.currentIndex).toBe(0);
    expect(deck.current?.block.id).toBe('d');
    expect(deck.unseenCount).toBeLessThanOrEqual(deck.length - 1);
  });
});
