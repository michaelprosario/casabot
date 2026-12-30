import { UrlSegment } from '@angular/router';

import { shellMatcher } from './app.routes';

const segments = (...paths: string[]) => paths.map((p) => new UrlSegment(p, {}));

describe('shellMatcher', () => {
  it('serves / and /todos', () => {
    expect(shellMatcher([])).toEqual({ consumed: [] });
    expect(shellMatcher(segments('todos'))?.posParams?.['view'].path).toBe('todos');
  });

  it('leaves other URLs to other routes', () => {
    expect(shellMatcher(segments('todos', '42'))).toBeNull();
    expect(shellMatcher(segments('nope'))).toBeNull();
  });
});
