import type { Block, BlockBase, RejectedMessage } from './block.model';
import { resolvePodcastEmbed, resolveVideoEmbed } from './embeds';
import type { IdGenerator } from './ports';
import { type AppResult, type ValidationError, fail, failWith, ok } from './results';

export const TITLE_MAX = 200;
export const TEXT_MAX = 100_000;
export const RAW_PREVIEW_MAX = 2048;

const TYPE_ALIASES: Record<string, Block['type']> = {
  markdown: 'markdown',
  image: 'image',
  video: 'video',
  youtube: 'video',
  vimeo: 'video',
  audio: 'audio',
  podcast: 'podcast',
};

export interface ParseBlockCommand {
  raw: unknown;
  receivedAt: string;
  /** True when the transport could not parse the text as JSON (raw is then the text). */
  invalidJson?: boolean;
}

export interface ParseBlocksCommand {
  /** Paste / file text. */
  json: string;
  receivedAt: string;
}

export interface ParsedBatch {
  blocks: Block[];
  rejected: RejectedMessage[];
}

type Obj = Record<string, unknown>;

function isObject(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/** Readable, truncated text form of a raw message, for diagnostics. */
export function rawPreview(raw: unknown): string {
  let text: string;
  if (typeof raw === 'string') text = raw;
  else {
    try {
      text = JSON.stringify(raw) ?? String(raw);
    } catch {
      text = String(raw);
    }
  }
  return text.length > RAW_PREVIEW_MAX ? `${text.slice(0, RAW_PREVIEW_MAX)}…` : text;
}

export function toRejected(
  raw: unknown,
  errors: ValidationError[],
  receivedAt: string,
  index?: number,
): RejectedMessage {
  return { receivedAt, errors, raw: rawPreview(raw), ...(index != null ? { index } : {}) };
}

/** Collects field errors and notes while reading one raw block. */
class Reader {
  readonly errors: ValidationError[] = [];
  readonly messages: string[] = [];

  constructor(private readonly obj: Obj) {}

  optString(field: string, max?: number): string | undefined {
    const v = this.obj[field];
    if (v == null) return undefined;
    if (typeof v !== 'string') {
      this.errors.push({ field, message: `${field} must be a string` });
      return undefined;
    }
    let s = v.trim();
    if (!s) return undefined;
    if (max != null && s.length > max) {
      s = s.slice(0, max);
      this.messages.push(`${field} truncated to ${max} characters`);
    }
    return s;
  }

  reqString(field: string, max?: number): string | undefined {
    const s = this.optString(field, max);
    if (s === undefined && !this.errors.some((e) => e.field === field)) {
      this.errors.push({ field, message: `${field} is required` });
    }
    return s;
  }

  optBool(field: string, fallback: boolean): boolean {
    const v = this.obj[field];
    if (v == null) return fallback;
    if (typeof v !== 'boolean') {
      this.errors.push({ field, message: `${field} must be true or false` });
      return fallback;
    }
    return v;
  }

  optSeconds(field: string): number | undefined {
    const v = this.obj[field];
    if (v == null) return undefined;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) {
      this.errors.push({ field, message: `${field} must be a non-negative number of seconds` });
      return undefined;
    }
    return Math.floor(v);
  }

  url(field: string, required: boolean, allowDataImage = false): string | undefined {
    const s = required ? this.reqString(field) : this.optString(field);
    if (s === undefined) return undefined;
    if (allowDataImage && /^data:image\/[a-z0-9.+-]+[;,]/i.test(s)) return s;
    let u: URL;
    try {
      u = new URL(s);
    } catch {
      this.errors.push({ field, message: `${field} must be an absolute http(s) URL` });
      return undefined;
    }
    if (u.protocol !== 'http:' && u.protocol !== 'https:') {
      this.errors.push({ field, message: `${field} must use http or https (got ${u.protocol})` });
      return undefined;
    }
    return s;
  }
}

function readId(obj: Obj, ids: IdGenerator, r: Reader): string {
  const v = obj['id'];
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  if (typeof v === 'string' && v.trim()) return v.trim().slice(0, 200);
  if (v != null && !(typeof v === 'string')) r.errors.push({ field: 'id', message: 'id must be a string' });
  return ids.next();
}

function readCreatedAt(obj: Obj, receivedAt: string, r: Reader): string {
  const v = obj['createdAt'];
  if (typeof v === 'string' && v.trim() && !Number.isNaN(Date.parse(v))) return v.trim();
  if (v != null) r.messages.push('createdAt is not a valid date; using time of receipt');
  return receivedAt;
}

/** Validates one untrusted message into a typed Block. */
export function parseBlock(cmd: ParseBlockCommand, ids: IdGenerator): AppResult<Block> {
  const { raw, receivedAt } = cmd;
  if (cmd.invalidJson) return failWith('message', 'Message is not valid JSON');
  if (!isObject(raw)) return failWith('message', 'Message must be a JSON object');

  const typeRaw = raw['type'];
  if (typeof typeRaw !== 'string' || !typeRaw.trim()) return failWith('type', 'type is required');
  const type = TYPE_ALIASES[typeRaw.trim().toLowerCase()];
  if (!type) {
    return failWith(
      'type',
      `Unknown type "${typeRaw.slice(0, 40)}" (expected markdown, image, video, youtube, vimeo, audio or podcast)`,
    );
  }

  const r = new Reader(raw);
  const title = r.optString('title', TITLE_MAX);
  const base: BlockBase = {
    id: readId(raw, ids, r),
    createdAt: readCreatedAt(raw, receivedAt, r),
    ...(title ? { title } : {}),
  };

  let block: Block | undefined;
  switch (type) {
    case 'markdown': {
      const text = r.reqString('text', TEXT_MAX);
      const speak = r.optBool('speak', true);
      if (text !== undefined) block = { ...base, type, text, speak };
      break;
    }
    case 'image': {
      const url = r.url('url', true, true);
      const alt = r.optString('alt', TITLE_MAX);
      const caption = r.optString('caption', 1000);
      if (url) block = { ...base, type, url, ...(alt ? { alt } : {}), ...(caption ? { caption } : {}) };
      break;
    }
    case 'video': {
      const url = r.url('url', true);
      const explicitStart = r.optSeconds('start');
      const autoplay = r.optBool('autoplay', false);
      const announce = r.optString('announce', TITLE_MAX);
      if (url) {
        const resolved = resolveVideoEmbed(url);
        const start = explicitStart ?? resolved.start;
        block = {
          ...base,
          type,
          url,
          embed: resolved.embed,
          ...(start != null ? { start } : {}),
          ...(autoplay ? { autoplay } : {}),
          ...(announce ? { announce } : {}),
        };
      }
      break;
    }
    case 'audio': {
      const url = r.url('url', true);
      const artist = r.optString('artist', TITLE_MAX);
      if (url) block = { ...base, type, url, ...(artist ? { artist } : {}) };
      break;
    }
    case 'podcast': {
      const url = r.url('url', true);
      const show = r.optString('show', TITLE_MAX);
      const episode = r.optString('episode', TITLE_MAX);
      const artworkUrl = r.url('artworkUrl', false, true);
      const description = r.optString('description', TEXT_MAX);
      const publishedAt = r.optString('publishedAt', 64);
      if (url) {
        block = {
          ...base,
          type,
          url,
          embed: resolvePodcastEmbed(url),
          ...(show ? { show } : {}),
          ...(episode ? { episode } : {}),
          ...(artworkUrl ? { artworkUrl } : {}),
          ...(description ? { description } : {}),
          ...(publishedAt ? { publishedAt } : {}),
        };
      }
      break;
    }
  }

  if (r.errors.length || !block) {
    return fail(r.errors, r.errors.map((e) => e.message));
  }
  return ok(block, r.messages);
}

/**
 * Parses pasted / uploaded JSON text: one block or an array of blocks.
 * Fails only when the text is not JSON; invalid items land in `rejected`.
 */
export function parseBlocks(cmd: ParseBlocksCommand, ids: IdGenerator): AppResult<ParsedBatch> {
  let data: unknown;
  try {
    data = JSON.parse(cmd.json);
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    return failWith('json', `Not valid JSON: ${detail}`);
  }

  const items = Array.isArray(data) ? data : [data];
  const blocks: Block[] = [];
  const rejected: RejectedMessage[] = [];
  items.forEach((raw, i) => {
    const res = parseBlock({ raw, receivedAt: cmd.receivedAt }, ids);
    if (res.ok) blocks.push(res.value);
    else rejected.push(toRejected(raw, res.errors, cmd.receivedAt, Array.isArray(data) ? i : undefined));
  });

  const messages = [`${blocks.length} valid, ${rejected.length} rejected`];
  return ok({ blocks, rejected }, messages);
}
