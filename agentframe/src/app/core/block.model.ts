export const BLOCK_TYPES = ['markdown', 'image', 'video', 'audio', 'podcast'] as const;
export type BlockType = (typeof BLOCK_TYPES)[number];

export interface BlockBase {
  id: string;
  title?: string;
  createdAt: string;
}

export type VideoEmbed =
  | { kind: 'youtube'; videoId: string }
  | { kind: 'youtube-playlist'; playlistId: string }
  | { kind: 'vimeo'; videoId: string }
  | { kind: 'file' } // play with <video>
  | { kind: 'link' }; // unknown host: link card only

export type PodcastEmbed =
  | { kind: 'audio' } // direct enclosure: custom player
  | { kind: 'spotify'; episodeId: string }
  | { kind: 'apple'; path: string }
  | { kind: 'link' };

export type MarkdownBlock = BlockBase & { type: 'markdown'; text: string; speak: boolean };
export type ImageBlock = BlockBase & { type: 'image'; url: string; alt?: string; caption?: string };
export type VideoBlock = BlockBase & {
  type: 'video';
  url: string;
  start?: number;
  /** Start playing on arrival, without a click. */
  autoplay?: boolean;
  /** Short message shown and read aloud before an autoplay video starts. */
  announce?: string;
  embed: VideoEmbed;
};
export type AudioBlock = BlockBase & { type: 'audio'; url: string; artist?: string };
export type PodcastBlock = BlockBase & {
  type: 'podcast';
  url: string;
  show?: string;
  episode?: string;
  artworkUrl?: string;
  description?: string;
  publishedAt?: string;
  embed: PodcastEmbed;
};

export type Block = MarkdownBlock | ImageBlock | VideoBlock | AudioBlock | PodcastBlock;

/** A message that could not become a frame, kept for the diagnostics drawer. */
export interface RejectedMessage {
  receivedAt: string;
  /** Position in an imported array, when the message came from one. */
  index?: number;
  errors: { field: string; message: string }[];
  /** Raw text, truncated to 2 KB. */
  raw: string;
}
