import { httpResource } from '@angular/common/http';
import { Injectable, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';

import { AgentChatService } from '../agent/agent-chat.service';
import { TodoApiService, TODOS_URL } from './todo-api.service';
import { TodoView, nextTodoView } from './todo-view';
import { Todo, TodoFilter, problemMessage } from './todo.model';

@Injectable({ providedIn: 'root' })
export class TodoStore {
  private readonly api = inject(TodoApiService);
  private readonly chat = inject(AgentChatService);

  readonly filter = signal<TodoFilter>('open');

  readonly todos = httpResource<Todo[]>(
    () => {
      const f = this.filter();
      return f === 'all' ? { url: TODOS_URL } : { url: TODOS_URL, params: { status: f } };
    },
    { defaultValue: [] },
  );

  /** What the list shows: the previous todos stay visible while a new filter loads. */
  readonly view = linkedSignal<Todo[] | null, TodoView>({
    source: () => (this.todos.status() === 'resolved' ? this.todos.value() : null),
    computation: (loaded, previous) => nextTodoView(previous?.value, loaded, untracked(this.filter)),
  });

  /** Counts open items across all filters, for the header badge. */
  private readonly openTodos = httpResource<Todo[]>(() => ({ url: TODOS_URL, params: { status: 'open' } }), {
    defaultValue: [],
  });
  readonly openCount = computed(() => (this.openTodos.hasValue() ? this.openTodos.value().length : 0));

  readonly mutationError = signal<string | null>(null);
  readonly busy = signal(false);

  constructor() {
    // The agent may have added todos during a chat run → refresh after every run.
    effect(() => {
      if (this.chat.runCompleted() > 0) untracked(() => this.reload());
    });
  }

  reload(): void {
    this.todos.reload();
    this.openTodos.reload();
  }

  add(title: string): Promise<boolean> {
    return this.mutate(() => this.api.add({ title }));
  }

  toggle(todo: Todo): Promise<boolean> {
    return this.mutate(() => this.api.setStatus(todo.id, todo.status === 'open' ? 'done' : 'open'));
  }

  remove(id: string): Promise<boolean> {
    return this.mutate(() => this.api.delete(id));
  }

  clearError(): void {
    this.mutationError.set(null);
  }

  private async mutate(op: () => Promise<unknown>): Promise<boolean> {
    this.mutationError.set(null);
    this.busy.set(true);
    try {
      await op();
      this.reload();
      return true;
    } catch (e) {
      this.mutationError.set(problemMessage(e));
      return false;
    } finally {
      this.busy.set(false);
    }
  }
}
