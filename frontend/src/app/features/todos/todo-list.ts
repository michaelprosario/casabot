import { ChangeDetectionStrategy, Component, inject, signal, viewChild } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxChange, MatCheckboxModule } from '@angular/material/checkbox';
import { MatChipSelectionChange, MatChipsModule } from '@angular/material/chips';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';

import { Todo, TodoFilter } from '../../core/todos/todo.model';
import { TodoStore } from '../../core/todos/todo.store';
import { ConfirmService } from '../shared/confirm.service';
import { TodoForm } from './todo-form';

@Component({
  selector: 'app-todo-list',
  imports: [RouterLink, TodoForm, MatButtonModule, MatCheckboxModule, MatChipsModule, MatIcon, MatProgressBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel todos" aria-labelledby="todos-title">
      <h2 id="todos-title">
        Todos
        <!-- One-item list: a new number is a new element, so it pops. -->
        @for (count of [store.openCount()]; track count) {
          <span class="count" animate.enter="count-pop">{{ count }}<span class="sr-only"> open</span></span>
        }
      </h2>

      <app-todo-form [busy]="store.busy()" (submitted)="add($event)" />

      <mat-chip-listbox aria-label="Filter todos">
        @for (f of filters; track f.value) {
          <mat-chip-option [selected]="store.filter() === f.value" (selectionChange)="onFilter(f.value, $event)">
            {{ f.label }}
          </mat-chip-option>
        }
      </mat-chip-listbox>

      <div class="loading">
        @if (store.todos.isLoading()) {
          <mat-progress-bar mode="indeterminate" aria-label="Loading todos" />
        }
      </div>

      @if (store.mutationError(); as error) {
        <p class="error" role="alert">{{ error }}</p>
      }

      @if (store.todos.error()) {
        <p class="error" role="alert">
          Couldn't load todos.
          <button type="button" matButton (click)="store.reload()">Retry</button>
        </p>
      } @else {
        <ul [attr.aria-busy]="store.todos.isLoading()">
          @for (todo of store.view().items; track todo.id) {
            <li
              [class.done]="todo.status === 'done' || celebrating() === todo.id"
              [animate.enter]="store.view().added.has(todo.id) ? 'row-enter' : ''"
              [animate.leave]="leaveClass(todo)"
            >
              <span class="check">
                <mat-checkbox
                  [checked]="todo.status === 'done'"
                  (change)="toggle(todo, $event)"
                  [aria-label]="'Mark ' + todo.title + (todo.status === 'done' ? ' as open' : ' as done')"
                />
                @if (celebrating() === todo.id) {
                  <span class="sparkle" aria-hidden="true">
                    @for (angle of sparkleAngles; track angle) {
                      <i [style.--angle]="angle + 'deg'"></i>
                    }
                  </span>
                }
              </span>
              <a [routerLink]="['/todos', todo.id]">
                <span class="title">{{ todo.title }}</span>
                @if (todo.dueDate) {
                  <span class="due">Due {{ todo.dueDate }}</span>
                }
              </a>
              @if (todo.source === 'agent') {
                <mat-icon class="agent" svgIcon="smart_toy" role="img" aria-label="Added by CasaBot" aria-hidden="false" />
              }
              <button
                type="button"
                matIconButton
                class="delete"
                (click)="remove(todo)"
                [attr.aria-label]="'Delete ' + todo.title"
              >
                <mat-icon svgIcon="delete" />
              </button>
            </li>
          } @empty {
            @if (store.view().filter) {
              <li class="empty">{{ emptyText() }}</li>
            }
          }
        </ul>
      }
    </section>
  `,
  styleUrl: './todo-list.css',
})
export class TodoList {
  protected readonly store = inject(TodoStore);
  private readonly confirm = inject(ConfirmService);
  private readonly form = viewChild.required(TodoForm);

  protected readonly filters: { value: TodoFilter; label: string }[] = [
    { value: 'open', label: 'Open' },
    { value: 'done', label: 'Done' },
    { value: 'all', label: 'All' },
  ];
  protected readonly sparkleAngles = [0, 60, 120, 180, 240, 300];

  /** The todo the user just completed: shows the sparkle and strikes the title through. */
  protected readonly celebrating = signal<string | null>(null);
  /** Todos the user acted on. Only these animate out; a filter change swaps rows instantly. */
  private readonly departing = new Set<string>();

  protected async add(title: string): Promise<void> {
    if (await this.store.add(title)) this.form().reset();
  }

  protected onFilter(value: TodoFilter, change: MatChipSelectionChange): void {
    if (change.selected) {
      this.departing.clear();
      this.celebrating.set(null);
      this.store.filter.set(value);
    } else if (change.isUserInput && this.store.filter() === value) {
      change.source.select(); // one filter is always active
    }
  }

  protected async toggle(todo: Todo, change: MatCheckboxChange): Promise<void> {
    this.departing.add(todo.id);
    this.celebrating.set(change.checked ? todo.id : null);
    if (await this.store.toggle(todo)) return;
    this.departing.delete(todo.id);
    this.celebrating.set(null);
    change.source.checked = !change.checked; // not saved, so show the real state again
  }

  protected async remove(todo: Todo): Promise<void> {
    if (!(await this.confirm.askDeleteTodo(todo.title))) return;
    this.departing.add(todo.id);
    if (!(await this.store.remove(todo.id))) this.departing.delete(todo.id);
  }

  protected leaveClass(todo: Todo): string {
    if (!this.departing.has(todo.id)) return '';
    return this.celebrating() === todo.id ? 'row-leave-done' : 'row-leave';
  }

  protected emptyText(): string {
    switch (this.store.view().filter) {
      case 'open':
        return 'Nothing to do. Add a todo or ask CasaBot!';
      case 'done':
        return 'No completed items yet.';
      default:
        return 'Your list is empty.';
    }
  }
}
