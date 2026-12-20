import { Routes } from '@angular/router';

import { Shell } from './features/shell/shell';

export const routes: Routes = [
  { path: '', component: Shell, title: 'CasaBot' },
  {
    path: 'todos/:id',
    loadComponent: () => import('./features/todos/todo-detail').then((m) => m.TodoDetail),
    title: 'Todo · CasaBot',
  },
  { path: '**', redirectTo: '' },
];
