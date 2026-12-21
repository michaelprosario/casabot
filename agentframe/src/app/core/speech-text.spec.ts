import { CHUNK_MAX, CODE_OMITTED, toSpeechText } from './speech-text';

const say = (md: string) => toSpeechText(md).join(' ');

describe('toSpeechText', () => {
  it('reads headings and paragraphs with pauses', () => {
    expect(say('# Morning summary\n\nGood morning! **3 todos** are due today')).toBe(
      'Morning summary. Good morning! 3 todos are due today.',
    );
  });

  it('reads list items as separate sentences', () => {
    expect(say('- milk\n- eggs\n\n1. first\n2. second')).toBe('milk. eggs. first. second.');
  });

  it('reads link text, not the URL', () => {
    const text = say('See [the docs](https://example.com/very/long) and https://bare.test');
    expect(text).toContain('See the docs and');
    expect(text).not.toContain('example.com');
  });

  it('omits code blocks and raw HTML, reads inline code', () => {
    const text = say('Run `npm test`.\n\n```js\nconsole.log(1)\n```\n\n<div>hidden</div>');
    expect(text).toBe(`Run npm test. ${CODE_OMITTED}`);
  });

  it('says image alt text', () => {
    expect(say('![A sunny garden](https://x.test/a.png)')).toBe('A sunny garden.');
    expect(say('![](https://x.test/a.png)')).toBe('');
  });

  it('reads blockquotes and tables row by row', () => {
    expect(say('> quoted words')).toBe('quoted words.');
    expect(say('| Day | Temp |\n|---|---|\n| Mon | 20 |\n| Tue | 22 |')).toBe('Day, Temp. Mon, 20. Tue, 22.');
  });

  it('decodes entities', () => {
    expect(say('Salt & pepper < 5')).toBe('Salt & pepper < 5.');
  });

  it('splits into chunks of at most CHUNK_MAX characters at sentence ends', () => {
    const sentence = 'This is a reasonably long sentence about the garden and the weather today. ';
    const chunks = toSpeechText(sentence.repeat(20));
    expect(chunks.length).toBeGreaterThan(5);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(CHUNK_MAX);
      expect(c.endsWith('.')).toBe(true);
    }
  });

  it('splits a single overlong sentence at commas or spaces', () => {
    const chunks = toSpeechText(('word, '.repeat(80) + 'end').trim());
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(CHUNK_MAX);
  });

  it('returns no chunks for empty input', () => {
    expect(toSpeechText('')).toEqual([]);
  });
});
