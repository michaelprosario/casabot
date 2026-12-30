import { Pipe, PipeTransform } from '@angular/core';
import { Marked, Renderer, type Tokens } from 'marked';

// Own instance so options don't leak into marked's global defaults.
const md = new Marked({
  gfm: true, // tables, task lists, strikethrough, autolinks
  breaks: true, // single newlines become <br>, matching how chat replies read
  renderer: {
    // Wide code and tables scroll inside their own box; tabindex makes that reachable by keyboard.
    code(token: Tokens.Code): string {
      return Renderer.prototype.code.call(this, token).replace('<pre', '<pre tabindex="0"');
    },
    table(token: Tokens.Table): string {
      return Renderer.prototype.table.call(this, token).replace('<table', '<table tabindex="0"');
    },
    link({ href, title, tokens }: Tokens.Link): string {
      const text = this.parser.parseInline(tokens);
      const titleAttr = title ? ` title="${title}"` : '';
      return `<a href="${href}"${titleAttr} target="_blank" rel="noopener noreferrer">${text}</a>`;
    },
  },
});

/**
 * Renders markdown to HTML. Bind the result with [innerHTML] so Angular's
 * sanitizer strips scripts, event handlers and javascript: URLs.
 */
@Pipe({ name: 'markdown' })
export class MarkdownPipe implements PipeTransform {
  transform(text: string | null | undefined): string {
    return text ? (md.parse(text, { async: false }) as string) : '';
  }
}
