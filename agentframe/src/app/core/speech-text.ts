import { Lexer, type Token, type Tokens } from 'marked';

export const CHUNK_MAX = 200;
export const CODE_OMITTED = 'Code sample omitted.';

const ENTITIES: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'" };

function decode(s: string): string {
  return s.replace(/&(amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m] ?? m);
}

function inline(tokens: Token[] | undefined): string {
  if (!tokens) return '';
  return tokens.map(inlineToken).join('');
}

function inlineToken(t: Token): string {
  switch (t.type) {
    case 'text':
    case 'escape':
      return 'tokens' in t && t.tokens?.length ? inline(t.tokens) : decode((t as Tokens.Text).text);
    case 'strong':
    case 'em':
    case 'del':
    case 'link':
      return inline((t as Tokens.Strong).tokens);
    case 'codespan':
      return decode((t as Tokens.Codespan).text);
    case 'image':
      return (t as Tokens.Image).text ? decode((t as Tokens.Image).text) : '';
    case 'br':
      return ' ';
    case 'html':
      return '';
    default:
      return 'text' in t && typeof t.text === 'string' ? decode(t.text) : '';
  }
}

/** Ends a spoken segment with punctuation so the voice pauses between blocks. */
function sentence(s: string): string {
  const clean = s.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return /[.!?…:;]$/.test(clean) ? clean : `${clean}.`;
}

function blocks(tokens: Token[], out: string[]): void {
  for (const t of tokens) {
    switch (t.type) {
      case 'heading':
      case 'paragraph':
        out.push(sentence(inline((t as Tokens.Paragraph).tokens)));
        break;
      case 'text':
        out.push(sentence(inlineToken(t)));
        break;
      case 'list':
        for (const item of (t as Tokens.List).items) blocks(item.tokens, out);
        break;
      case 'blockquote':
        blocks((t as Tokens.Blockquote).tokens, out);
        break;
      case 'table': {
        const table = t as Tokens.Table;
        out.push(sentence(table.header.map((c) => inline(c.tokens)).join(', ')));
        for (const row of table.rows) out.push(sentence(row.map((c) => inline(c.tokens)).join(', ')));
        break;
      }
      case 'code':
        out.push(CODE_OMITTED);
        break;
      default:
        // html, hr, space, def: nothing to say
        break;
    }
  }
}

/** Splits a long sentence at commas, then spaces, so no piece exceeds `max`. */
function splitLong(s: string, max: number): string[] {
  if (s.length <= max) return [s];
  const parts: string[] = [];
  let rest = s;
  while (rest.length > max) {
    const window = rest.slice(0, max + 1);
    let cut = Math.max(window.lastIndexOf(', '), window.lastIndexOf('; '));
    if (cut > max / 3) cut += 1;
    else cut = window.lastIndexOf(' ');
    if (cut <= 0) cut = max;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

/**
 * Turns markdown into sentence-sized chunks for speech synthesis.
 * Reads link text (not URLs), image alt text, and skips code blocks and raw HTML.
 */
export function toSpeechText(markdown: string, max = CHUNK_MAX): string[] {
  const segments: string[] = [];
  blocks(new Lexer({ gfm: true }).lex(markdown ?? ''), segments);

  const sentences = segments
    .filter(Boolean)
    .flatMap((seg) => seg.split(/(?<=[.!?…])\s+/))
    .flatMap((s) => splitLong(s, max));

  const chunks: string[] = [];
  let current = '';
  for (const s of sentences) {
    if (!current) current = s;
    else if (current.length + 1 + s.length <= max) current += ` ${s}`;
    else {
      chunks.push(current);
      current = s;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
