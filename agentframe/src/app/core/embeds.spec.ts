import {
  parseTimestamp,
  podcastEmbedSrc,
  resolvePodcastEmbed,
  resolveVideoEmbed,
  videoEmbedSrc,
} from './embeds';

describe('parseTimestamp', () => {
  it.each([
    ['90', 90],
    ['90s', 90],
    ['1m30s', 90],
    ['1h2m3s', 3723],
    ['2m', 120],
  ])('%s → %d', (input, expected) => expect(parseTimestamp(input)).toBe(expected));

  it.each(['', 'abc', '1x', null, undefined])('rejects %s', (input) => expect(parseTimestamp(input)).toBeNull());
});

describe('resolveVideoEmbed', () => {
  const id = 'dQw4w9WgXcQ';
  it.each([
    `https://www.youtube.com/watch?v=${id}`,
    `https://youtube.com/watch?v=${id}&list=x`,
    `https://m.youtube.com/watch?v=${id}`,
    `https://youtu.be/${id}`,
    `https://www.youtube.com/shorts/${id}`,
    `https://www.youtube.com/embed/${id}`,
  ])('recognises YouTube URL %s', (url) => {
    expect(resolveVideoEmbed(url).embed).toEqual({ kind: 'youtube', videoId: id });
  });

  it('reads t= and start= from YouTube URLs', () => {
    expect(resolveVideoEmbed(`https://youtu.be/${id}?t=1m30s`).start).toBe(90);
    expect(resolveVideoEmbed(`https://www.youtube.com/embed/${id}?start=42`).start).toBe(42);
    expect(resolveVideoEmbed(`https://youtu.be/${id}`).start).toBeUndefined();
  });

  it('rejects malformed YouTube IDs', () => {
    expect(resolveVideoEmbed('https://youtu.be/short').embed.kind).toBe('link');
    expect(resolveVideoEmbed('https://www.youtube.com/watch?v=<script>alert</script>').embed.kind).toBe('link');
    expect(resolveVideoEmbed('https://evil.test/watch?v=' + id).embed.kind).toBe('link');
  });

  it('recognises YouTube playlist URLs', () => {
    const playlistId = 'PL9EADF17BD052CE5F';
    expect(resolveVideoEmbed(`https://www.youtube.com/playlist?list=${playlistId}`).embed).toEqual({
      kind: 'youtube-playlist',
      playlistId,
    });
    expect(resolveVideoEmbed('https://www.youtube.com/playlist?list=<script>alert</script>').embed.kind).toBe('link');
    expect(resolveVideoEmbed(`https://evil.test/playlist?list=${playlistId}`).embed.kind).toBe('link');
  });

  it('recognises Vimeo URLs with numeric IDs', () => {
    expect(resolveVideoEmbed('https://vimeo.com/76979871').embed).toEqual({ kind: 'vimeo', videoId: '76979871' });
    expect(resolveVideoEmbed('https://player.vimeo.com/video/76979871#t=30s')).toEqual({
      embed: { kind: 'vimeo', videoId: '76979871' },
      start: 30,
    });
    expect(resolveVideoEmbed('https://vimeo.com/about').embed.kind).toBe('link');
  });

  it('plays video files directly and links everything else', () => {
    expect(resolveVideoEmbed('https://x.test/clip.MP4').embed.kind).toBe('file');
    expect(resolveVideoEmbed('https://x.test/clip.webm?sig=1').embed.kind).toBe('file');
    expect(resolveVideoEmbed('https://x.test/watch/123').embed.kind).toBe('link');
    expect(resolveVideoEmbed('not a url').embed.kind).toBe('link');
  });
});

describe('resolvePodcastEmbed', () => {
  it('recognises Spotify and Apple episodes', () => {
    expect(resolvePodcastEmbed('https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk?si=x')).toEqual({
      kind: 'spotify',
      episodeId: '4rOoJ6Egrf8K2IrywzwOMk',
    });
    expect(resolvePodcastEmbed('https://podcasts.apple.com/us/podcast/show/id123?i=456')).toEqual({
      kind: 'apple',
      path: '/us/podcast/show/id123?i=456',
    });
  });

  it('plays audio files, tries audio for extension-less URLs, links other pages', () => {
    expect(resolvePodcastEmbed('https://x.test/ep42.mp3').kind).toBe('audio');
    expect(resolvePodcastEmbed('https://x.test/ep42.m4a?x=1').kind).toBe('audio');
    expect(resolvePodcastEmbed('https://feeds.test/episodes/42').kind).toBe('audio');
    expect(resolvePodcastEmbed('https://x.test/episode.html').kind).toBe('link');
    expect(resolvePodcastEmbed('https://open.spotify.com/show/abc').kind).toBe('link');
  });
});

describe('embed src builders', () => {
  it('builds YouTube and Vimeo srcs from IDs only', () => {
    expect(videoEmbedSrc({ kind: 'youtube', videoId: 'dQw4w9WgXcQ' }, 30)).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=30&rel=0',
    );
    expect(videoEmbedSrc({ kind: 'youtube', videoId: 'dQw4w9WgXcQ' })).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0',
    );
    expect(videoEmbedSrc({ kind: 'vimeo', videoId: '76979871' }, 12)).toBe(
      'https://player.vimeo.com/video/76979871?dnt=1#t=12s',
    );
    expect(videoEmbedSrc({ kind: 'file' })).toBeNull();
  });

  it('adds autoplay when asked', () => {
    expect(videoEmbedSrc({ kind: 'youtube', videoId: 'dQw4w9WgXcQ' }, undefined, true)).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&autoplay=1',
    );
    expect(videoEmbedSrc({ kind: 'vimeo', videoId: '76979871' }, 12, true)).toBe(
      'https://player.vimeo.com/video/76979871?dnt=1&autoplay=1#t=12s',
    );
  });

  it('builds a playlist src', () => {
    const embed = { kind: 'youtube-playlist', playlistId: 'PL9EADF17BD052CE5F' } as const;
    const src = 'https://www.youtube-nocookie.com/embed/videoseries?list=PL9EADF17BD052CE5F&rel=0';
    expect(videoEmbedSrc(embed)).toBe(src);
    expect(videoEmbedSrc(embed, undefined, true)).toBe(`${src}&autoplay=1`);
  });

  it('builds Spotify and Apple srcs', () => {
    expect(podcastEmbedSrc({ kind: 'spotify', episodeId: 'abc' })).toBe('https://open.spotify.com/embed/episode/abc');
    expect(podcastEmbedSrc({ kind: 'apple', path: '/us/podcast/x/id1?i=2' })).toBe(
      'https://embed.podcasts.apple.com/us/podcast/x/id1?i=2',
    );
    expect(podcastEmbedSrc({ kind: 'apple', path: '.evil.test/x' })).toBeNull();
    expect(podcastEmbedSrc({ kind: 'audio' })).toBeNull();
  });
});
