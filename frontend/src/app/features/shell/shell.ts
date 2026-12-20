import { ChangeDetectionStrategy, Component } from '@angular/core';

import { ChatPanel } from '../chat/chat-panel';
import { TodoList } from '../todos/todo-list';

@Component({
  selector: 'app-shell',
  imports: [ChatPanel, TodoList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="shell">
      <app-chat-panel />
      <app-todo-list />
    </main>
  `,
})
export class Shell {}
