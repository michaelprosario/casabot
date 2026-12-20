import { HttpErrorResponse } from '@angular/common/http';

import { problemMessage } from './todo.model';

describe('problemMessage', () => {
  it('uses validation errors from a ProblemDto', () => {
    const error = new HttpErrorResponse({
      status: 422,
      error: { message: 'Validation failed.', errors: [{ field: 'title', message: 'Title is required.' }] },
    });
    expect(problemMessage(error)).toBe('Title is required.');
  });

  it('falls back to the problem message, then to a network hint', () => {
    expect(problemMessage(new HttpErrorResponse({ status: 404, error: { message: 'Todo not found.', errors: [] } }))).toBe(
      'Todo not found.',
    );
    expect(problemMessage(new HttpErrorResponse({ status: 0 }))).toContain('backend');
    expect(problemMessage(new Error('x'))).toContain('Something went wrong');
  });
});
