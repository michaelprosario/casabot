import type { PodcastEmbed, VideoEmbed } from './block.model';

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);
const YOUTUBE_ID = /^[\w-]{11}$/;
const YOUTUBE_PLAYLIST_ID = /^[\w-]{12,64}$/;
const VIMEO_HOSTS = new Set(['vimeo.com', 'www.vimeo.com', 'player.vimeo.com']);
const SPOTIFY_ID = /^[A-Za-z0-9]{10,40}$/;
const VIDEO_FILE = /\.(mp4|webm|ogv|mov)$/i;
const AUDIO_FILE = /\.(mp3|m4a|aac|ogg|opus|wav)$/i;
const HAS_EXTENSION = /\.[a-z0-9]{1,6}$/i;

function toUrl(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

/**
 * Parses a YouTube/Vimeo-style timestamp: "90", "90s", "1m30s", "1h2m3s".
 * Returns whole seconds, or null when the value is not a timestamp.
 */
export function parseTimestamp(value: string | null | undefined): number | null {
  if (value == null) return null;
  const v = value.trim().toLowerCase();
  if (/^\d+$/.test(v)) return Number(v);
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(v);
  if (!m || (!m[1] && !m[2] && !m[3])) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

function youtubeId(u: URL): string | null {
  const host = u.hostname.toLowerCase();
  const segments = u.pathname.split('/').filter(Boolean);
  let id: string | null = null;
  if (host === 'youtu.be') {
    id = segments[0] ?? null;
  } else if (YOUTUBE_HOSTS.has(host)) {
    if (segments[0] === 'watch') id = u.searchParams.get('v');
    else if (['shorts', 'embed', 'live', 'v'].includes(segments[0] ?? '')) id = segments[1] ?? null;
  }
  return id && YOUTUBE_ID.test(id) ? id : null;
}

/** The ID from a playlist page URL. A video URL with `&list=` counts as that one video. */
function youtubePlaylistId(u: URL): string | null {
  if (!YOUTUBE_HOSTS.has(u.hostname.toLowerCase()) || u.pathname !== '/playlist') return null;
  const id = u.searchParams.get('list');
  return id && YOUTUBE_PLAYLIST_ID.test(id) ? id : null;
}

function vimeoId(u: URL): string | null {
  if (!VIMEO_HOSTS.has(u.hostname.toLowerCase())) return null;
  const segments = u.pathname.split('/').filter(Boolean);
  if (u.hostname.toLowerCase() === 'player.vimeo.com') {
    return segments[0] === 'video' && /^\d+$/.test(segments[1] ?? '') ? segments[1]! : null;
  }
  const numeric = segments.find((s) => /^\d+$/.test(s));
  return numeric ?? null;
}

export interface ResolvedVideo {
  embed: VideoEmbed;
  /** Start offset read from the URL (`t=` / `start=` / `#t=`), if any. */
  start?: number;
}

/** Works out how to play a video URL. Never throws; unknown URLs resolve to `link`. */
export function resolveVideoEmbed(raw: string): ResolvedVideo {
  const u = toUrl(raw);
  if (!u) return { embed: { kind: 'link' } };

  const yt = youtubeId(u);
  if (yt) {
    const start = parseTimestamp(u.searchParams.get('t') ?? u.searchParams.get('start'));
    return { embed: { kind: 'youtube', videoId: yt }, ...(start != null ? { start } : {}) };
  }

  const playlistId = youtubePlaylistId(u);
  if (playlistId) return { embed: { kind: 'youtube-playlist', playlistId } };

  const vm = vimeoId(u);
  if (vm) {
    const hashT = /(?:^#|&)t=([^&]+)/.exec(u.hash)?.[1];
    const start = parseTimestamp(hashT);
    return { embed: { kind: 'vimeo', videoId: vm }, ...(start != null ? { start } : {}) };
  }

  if (VIDEO_FILE.test(u.pathname)) return { embed: { kind: 'file' } };
  return { embed: { kind: 'link' } };
}

/** Works out how to play a podcast episode URL. */
export function resolvePodcastEmbed(raw: string): PodcastEmbed {
  const u = toUrl(raw);
  if (!u) return { kind: 'link' };
  const host = u.hostname.toLowerCase();
  const segments = u.pathname.split('/').filter(Boolean);

  if (host === 'open.spotify.com') {
    const i = segments.indexOf('episode');
    const id = i >= 0 ? segments[i + 1] : undefined;
    return id && SPOTIFY_ID.test(id) ? { kind: 'spotify', episodeId: id } : { kind: 'link' };
  }
  if (host === 'podcasts.apple.com') {
    return segments.includes('podcast') ? { kind: 'apple', path: u.pathname + u.search } : { kind: 'link' };
  }
  if (AUDIO_FILE.test(u.pathname)) return { kind: 'audio' };
  // A page with some other extension (.html, .php …) is not playable; no extension → try audio.
  if (HAS_EXTENSION.test(u.pathname)) return { kind: 'link' };
  return { kind: 'audio' };
}

/** Builds an iframe src for a video embed from the parsed ID only (never the raw URL). */
export function videoEmbedSrc(embed: VideoEmbed, start?: number, autoplay = false): string | null {
  const s = start && start > 0 ? Math.floor(start) : 0;
  switch (embed.kind) {
    case 'youtube':
      return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(embed.videoId)}?${s ? `start=${s}&` : ''}rel=0${autoplay ? '&autoplay=1' : ''}`;
    case 'youtube-playlist':
      return `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(embed.playlistId)}&rel=0${autoplay ? '&autoplay=1' : ''}`;
    case 'vimeo':
      return `https://player.vimeo.com/video/${encodeURIComponent(embed.videoId)}?dnt=1${autoplay ? '&autoplay=1' : ''}${s ? `#t=${s}s` : ''}`;
    default:
      return null;
  }
}

/** Builds an iframe src for a podcast embed from the parsed parts only. */
export function podcastEmbedSrc(embed: PodcastEmbed): string | null {
  switch (embed.kind) {
    case 'spotify':
      return `https://open.spotify.com/embed/episode/${encodeURIComponent(embed.episodeId)}`;
    case 'apple':
      // path comes from URL.pathname + search, so it is already URL-encoded and starts with "/".
      return embed.path.startsWith('/') ? `https://embed.podcasts.apple.com${embed.path}` : null;
    default:
      return null;
  }
}
