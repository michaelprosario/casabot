import { Routes, UrlMatchResult, UrlSegment } from '@angular/router';

import { Shell } from './features/shell/shell';

/**
 * Matches both `/` and `/todos` with one route, so switching views keeps the shell
 * (and with it the chat draft and scroll positions) alive.
 */
export function shellMatcher(segments: UrlSegment[]): UrlMatchResult | null {
  if (segments.length === 0) return { consumed: [] };
  if (segments.length === 1 && segments[0].path === 'todos') {
    return { consumed: segments, posParams: { view: segments[0] } };
  }
  return null;
}

export const routes: Routes = [
  { matcher: shellMatcher, component: Shell, title: 'CasaBot' },
  {
    path: 'todos/:id',
    loadComponent: () => import('./features/todos/todo-detail').then((m) => m.TodoDetail),
    title: 'Todo · CasaBot',
  },
  { path: '**', redirectTo: '' },
];
