import { parseBlock, parseBlocks, TEXT_MAX, TITLE_MAX } from './parse-block';
import { seqIds } from './test-helpers';

const at = '2026-12-21T10:00:00.000Z';
const parse = (raw: unknown, ids = seqIds()) => parseBlock({ raw, receivedAt: at }, ids);

describe('parseBlock', () => {
  it('parses a markdown block with defaults', () => {
    const res = parse({ id: '1', type: 'markdown', text: '  Hello  ', title: ' Hi ' });
    expect(res).toEqual({
      ok: true,
      messages: [],
      value: { id: '1', type: 'markdown', text: 'Hello', title: 'Hi', speak: true, createdAt: at },
    });
  });

  it('honours speak: false and a valid createdAt', () => {
    const res = parse({ type: 'markdown', text: 'x', speak: false, createdAt: '2026-01-02T03:04:05Z' });
    expect(res.ok && res.value).toMatchObject({ speak: false, createdAt: '2026-01-02T03:04:05Z' });
  });

  it('falls back to receivedAt for a bad createdAt, with a message', () => {
    const res = parse({ type: 'markdown', text: 'x', createdAt: 'yesterday' });
    expect(res.ok && res.value.createdAt).toBe(at);
    expect(res.messages[0]).toContain('createdAt');
  });

  it('generates an id when missing and stringifies numeric ids', () => {
    const ids = seqIds();
    parse({ type: 'markdown', text: 'a' }, ids);
    expect(parse({ type: 'markdown', text: 'b' }, ids)).toMatchObject({ ok: true, value: { id: 'gen-2' } });
    expect(parse({ id: 7, type: 'markdown', text: 'a' })).toMatchObject({ ok: true, value: { id: '7' } });
  });

  it('treats type case-insensitively and maps youtube/vimeo to video', () => {
    expect(parse({ type: 'MarkDown', text: 'a' })).toMatchObject({ value: { type: 'markdown' } });
    const yt = parse({ type: 'youtube', url: 'https://youtu.be/dQw4w9WgXcQ' });
    expect(yt.ok && yt.value).toMatchObject({ type: 'video', embed: { kind: 'youtube', videoId: 'dQw4w9WgXcQ' } });
    const vm = parse({ type: 'Vimeo', url: 'https://vimeo.com/76979871' });
    expect(vm.ok && vm.value).toMatchObject({ type: 'video', embed: { kind: 'vimeo', videoId: '76979871' } });
  });

  it('reads start from the URL unless given explicitly', () => {
    const fromUrl = parse({ type: 'video', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s' });
    expect(fromUrl.ok && fromUrl.value).toMatchObject({ start: 90 });
    const explicit = parse({ type: 'video', url: 'https://youtu.be/dQw4w9WgXcQ?t=5', start: 30 });
    expect(explicit.ok && explicit.value).toMatchObject({ start: 30 });
    expect(parse({ type: 'video', url: 'https://youtu.be/dQw4w9WgXcQ', start: -1 }).ok).toBe(false);
  });

  it('reads autoplay and announce on videos', () => {
    const url = 'https://youtu.be/dQw4w9WgXcQ';
    expect(parse({ type: 'video', url, autoplay: true, announce: ' Playing ' })).toMatchObject({
      ok: true,
      value: { autoplay: true, announce: 'Playing' },
    });
    const plain = parse({ type: 'video', url });
    expect(plain.ok && 'autoplay' in plain.value).toBe(false);
    expect(parse({ type: 'video', url, autoplay: 'yes' }).ok).toBe(false);
  });

  it('parses image, audio and podcast blocks', () => {
    expect(parse({ type: 'image', url: 'https://x.test/a.png', alt: 'A', caption: 'C' })).toMatchObject({
      ok: true,
      value: { type: 'image', alt: 'A', caption: 'C' },
    });
    expect(parse({ type: 'image', url: 'data:image/png;base64,AAAA' }).ok).toBe(true);
    expect(parse({ type: 'audio', url: 'https://x.test/a.mp3', artist: 'Me' })).toMatchObject({
      ok: true,
      value: { type: 'audio', artist: 'Me' },
    });
    const pod = parse({
      type: 'podcast',
      url: 'https://x.test/ep42.mp3',
      show: 'Home Hacks',
      artworkUrl: 'https://x.test/art.jpg',
      description: '**hi**',
    });
    expect(pod).toMatchObject({ ok: true, value: { type: 'podcast', show: 'Home Hacks', embed: { kind: 'audio' } } });
  });

  it('rejects missing required fields', () => {
    expect(parse({ type: 'markdown' })).toMatchObject({ ok: false, errors: [{ field: 'text' }] });
    expect(parse({ type: 'markdown', text: '   ' })).toMatchObject({ ok: false, errors: [{ field: 'text' }] });
    expect(parse({ type: 'image' })).toMatchObject({ ok: false, errors: [{ field: 'url' }] });
    expect(parse({ text: 'x' })).toMatchObject({ ok: false, errors: [{ field: 'type' }] });
  });

  it('rejects unknown types, wrong field types and non-objects', () => {
    expect(parse({ type: 'hologram' })).toMatchObject({ ok: false, errors: [{ field: 'type' }] });
    expect(parse({ type: 'markdown', text: 42 })).toMatchObject({ ok: false, errors: [{ field: 'text' }] });
    expect(parse({ type: 'markdown', text: 'x', speak: 'yes' })).toMatchObject({ ok: false, errors: [{ field: 'speak' }] });
    expect(parse([1, 2])).toMatchObject({ ok: false, errors: [{ field: 'message' }] });
    expect(parse('hello')).toMatchObject({ ok: false, errors: [{ message: 'Message must be a JSON object' }] });
    expect(parseBlock({ raw: 'garbage{', receivedAt: at, invalidJson: true }, seqIds())).toMatchObject({
      ok: false,
      errors: [{ message: 'Message is not valid JSON' }],
    });
  });

  it.each(['javascript:alert(1)', 'file:///etc/passwd', 'ftp://x.test/a.mp3', '/relative.png', 'data:text/html,hi'])(
    'rejects unsafe or relative URL %s',
    (url) => {
      expect(parse({ type: 'image', url }).ok).toBe(false);
      expect(parse({ type: 'audio', url }).ok).toBe(false);
    },
  );

  it('rejects a bad artworkUrl and data: URLs outside images', () => {
    expect(parse({ type: 'podcast', url: 'https://x.test/a.mp3', artworkUrl: 'javascript:x' }).ok).toBe(false);
    expect(parse({ type: 'audio', url: 'data:image/png;base64,AAAA' }).ok).toBe(false);
  });

  it('caps title and text lengths', () => {
    const res = parse({ type: 'markdown', title: 't'.repeat(500), text: 'x'.repeat(TEXT_MAX + 10) });
    expect(res.ok && res.value.title?.length).toBe(TITLE_MAX);
    expect(res.ok && res.value.type === 'markdown' && res.value.text.length).toBe(TEXT_MAX);
    expect(res.messages).toHaveLength(2);
  });

  it('ignores unknown extra fields', () => {
    const res = parse({ type: 'markdown', text: 'x', future: { a: 1 } });
    expect(res.ok && 'future' in res.value).toBe(false);
  });
});

describe('parseBlocks', () => {
  it('fails only when the text is not JSON', () => {
    const res = parseBlocks({ json: '{oops', receivedAt: at }, seqIds());
    expect(res).toMatchObject({ ok: false, errors: [{ field: 'json' }] });
  });

  it('accepts a single block', () => {
    const res = parseBlocks({ json: '{"type":"markdown","text":"hi"}', receivedAt: at }, seqIds());
    expect(res.ok && res.value.blocks).toHaveLength(1);
  });

  it('keeps valid items of an array and reports invalid ones with their index', () => {
    const json = JSON.stringify([
      { type: 'markdown', text: 'a' },
      { type: 'nope' },
      'string',
      { type: 'image', url: 'https://x.test/a.png' },
    ]);
    const res = parseBlocks({ json, receivedAt: at }, seqIds());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.blocks.map((b) => b.type)).toEqual(['markdown', 'image']);
    expect(res.value.rejected.map((r) => r.index)).toEqual([1, 2]);
    expect(res.value.rejected[0]!.raw).toBe('{"type":"nope"}');
  });

  it('truncates the raw preview of a rejected item to 2 KB', () => {
    const json = JSON.stringify([{ type: 'nope', pad: 'x'.repeat(5000) }]);
    const res = parseBlocks({ json, receivedAt: at }, seqIds());
    expect(res.ok && res.value.rejected[0]!.raw.length).toBeLessThanOrEqual(2049);
  });
});
