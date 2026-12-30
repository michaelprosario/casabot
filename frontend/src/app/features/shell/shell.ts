import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { ChatPanel } from '../chat/chat-panel';
import { TodoList } from '../todos/todo-list';
import { AppNav } from './app-nav';

/**
 * Phones and tablets show one view at a time; from 840px both sit side by side.
 * Both stay mounted and CSS hides the inactive one, so drafts and scroll positions survive.
 */
@Component({
  selector: 'app-shell',
  imports: [ChatPanel, TodoList, AppNav],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <h1 class="sr-only">CasaBot</h1>
      <app-chat-panel [class.inactive]="view() === 'todos'" />
      <app-todo-list [class.inactive]="view() !== 'todos'" />
    </main>
    <app-nav />
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100dvh; }
    main { flex: 1; min-height: 0; padding-top: env(safe-area-inset-top); }
    app-chat-panel, app-todo-list { display: block; height: 100%; min-width: 0; min-height: 0; }

    @media (max-width: 839.98px) {
      .inactive { display: none; }
    }
    @media (min-width: 600px) {
      :host { flex-direction: row-reverse; }
      main { min-width: 0; padding: 1rem; }
      app-chat-panel, app-todo-list { max-width: 720px; margin: 0 auto; }
    }
    @media (min-width: 840px) {
      app-nav { display: none; }
      main {
        display: grid; grid-template-columns: minmax(0, 1fr) clamp(320px, 30vw, 400px);
        grid-template-rows: minmax(0, 1fr); gap: 1rem; max-width: 1440px; margin: 0 auto;
      }
      app-chat-panel, app-todo-list { max-width: none; width: 100%; }
    }
  `,
})
export class Shell {
  /** `todos` on /todos, otherwise unset (bound from the route by withComponentInputBinding). */
  readonly view = input<string>();
}
