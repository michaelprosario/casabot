import { ChangeDetectionStrategy, Component, inject, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Todo, TodoFilter } from '../../core/todos/todo.model';
import { TodoStore } from '../../core/todos/todo.store';
import { TodoForm } from './todo-form';

@Component({
  selector: 'app-todo-list',
  imports: [RouterLink, TodoForm],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel todos" aria-labelledby="todos-title">
      <header class="panel-header">
        <h2 id="todos-title">Household todos <span class="badge" aria-label="open items">{{ store.openCount() }}</span></h2>
      </header>

      <app-todo-form [busy]="store.busy()" (submitted)="add($event)" />

      <div class="filters" role="group" aria-label="Filter todos">
        @for (f of filters; track f.value) {
          <button
            type="button"
            class="chip"
            [class.active]="store.filter() === f.value"
            [attr.aria-pressed]="store.filter() === f.value"
            (click)="store.filter.set(f.value)"
          >
            {{ f.label }}
          </button>
        }
      </div>

      @if (store.mutationError(); as error) {
        <p class="error" role="alert">{{ error }}</p>
      }

      @if (store.todos.error()) {
        <p class="error" role="alert">
          Couldn't load todos.
          <button type="button" class="link" (click)="store.reload()">Retry</button>
        </p>
      } @else {
        <ul class="todo-items" [attr.aria-busy]="store.todos.isLoading()">
          @for (todo of store.todos.value(); track todo.id) {
            <li class="todo" [class.done]="todo.status === 'done'">
              <input
                type="checkbox"
                [id]="'todo-' + todo.id"
                [checked]="todo.status === 'done'"
                (change)="store.toggle(todo)"
                [attr.aria-label]="'Mark ' + todo.title + (todo.status === 'done' ? ' as open' : ' as done')"
              />
              <a class="title" [routerLink]="['/todos', todo.id]">{{ todo.title }}</a>
              @if (todo.source === 'agent') {
                <span class="tag" title="Added by CasaBot">🤖</span>
              }
              @if (todo.dueDate) {
                <span class="due">{{ todo.dueDate }}</span>
              }
              <button type="button" class="icon" (click)="remove(todo)" [attr.aria-label]="'Delete ' + todo.title">
                🗑
              </button>
            </li>
          } @empty {
            @if (!store.todos.isLoading()) {
              <li class="empty">{{ emptyText() }}</li>
            }
          }
        </ul>
      }
    </section>
  `,
})
export class TodoList {
  protected readonly store = inject(TodoStore);
  private readonly form = viewChild.required(TodoForm);

  protected readonly filters: { value: TodoFilter; label: string }[] = [
    { value: 'open', label: 'Open' },
    { value: 'done', label: 'Done' },
    { value: 'all', label: 'All' },
  ];

  protected async add(title: string): Promise<void> {
    if (await this.store.add(title)) this.form().reset();
  }

  protected remove(todo: Todo): void {
    if (confirm(`Delete “${todo.title}”?`)) void this.store.remove(todo.id);
  }

  protected emptyText(): string {
    switch (this.store.filter()) {
      case 'open':
        return 'Nothing to do. Add a todo or ask CasaBot!';
      case 'done':
        return 'No completed items yet.';
      default:
        return 'Your list is empty.';
    }
  }
}
