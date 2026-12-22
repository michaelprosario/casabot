import { Pipe, type PipeTransform } from '@angular/core';
import { Marked, type Tokens } from 'marked';

// Own instance so options don't leak into marked's global defaults.
const md = new Marked({
  gfm: true,
  breaks: true,
  renderer: {
    link({ href, title, tokens }: Tokens.Link): string {
      const text = this.parser.parseInline(tokens);
      const titleAttr = title ? ` title="${title}"` : '';
      return `<a href="${href}"${titleAttr} target="_blank" rel="noopener noreferrer">${text}</a>`;
    },
  },
});

/** Markdown → HTML. Bind with [innerHTML] so Angular's sanitizer strips scripts and javascript: URLs. */
@Pipe({ name: 'markdown' })
export class MarkdownPipe implements PipeTransform {
  transform(text: string | null | undefined): string {
    return text ? (md.parse(text, { async: false }) as string) : '';
  }
}
