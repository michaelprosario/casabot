import { MarkdownPipe } from './markdown.pipe';

describe('MarkdownPipe', () => {
  const pipe = new MarkdownPipe();

  it('renders emphasis, lists and code', () => {
    const html = pipe.transform('**Milk** and `eggs`\n\n- one\n- two');
    expect(html).toContain('<strong>Milk</strong>');
    expect(html).toContain('<code>eggs</code>');
    expect(html).toContain('<li>one</li>');
  });

  it('renders GFM tables and single-newline breaks', () => {
    expect(pipe.transform('| a | b |\n|---|---|\n| 1 | 2 |')).toContain('<table tabindex="0">');
    expect(pipe.transform('```\ncode\n```')).toContain('<pre tabindex="0">');
    expect(pipe.transform('line one\nline two')).toContain('<br>');
  });

  it('opens links in a new tab safely', () => {
    expect(pipe.transform('[docs](https://example.com)')).toContain(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer">docs</a>',
    );
  });

  it('returns empty string for empty input', () => {
    expect(pipe.transform('')).toBe('');
    expect(pipe.transform(null)).toBe('');
  });
});
