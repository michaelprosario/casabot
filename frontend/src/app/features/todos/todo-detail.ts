import { DatePipe } from '@angular/common';
import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { Router, RouterLink } from '@angular/router';

import { TodoApiService, TODOS_URL } from '../../core/todos/todo-api.service';
import { Todo, problemMessage } from '../../core/todos/todo.model';
import { TodoStore } from '../../core/todos/todo.store';
import { ConfirmService } from '../shared/confirm.service';

@Component({
  selector: 'app-todo-detail',
  imports: [RouterLink, DatePipe, MatButtonModule, MatCardModule, MatIcon, MatProgressBar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main>
      <a matButton routerLink="/todos"><mat-icon svgIcon="arrow_back" /> Back to todos</a>

      @if (notFound()) {
        <mat-card appearance="outlined">
          <mat-card-content>
            <h1>This item no longer exists</h1>
            <p>It may have been deleted.</p>
          </mat-card-content>
        </mat-card>
      } @else if (todo.error()) {
        <p class="error" role="alert">Couldn't load this todo.</p>
      } @else if (todo.value(); as t) {
        <mat-card appearance="outlined">
          <mat-card-content>
            <h1>{{ t.title }}</h1>
            <dl>
              <dt>Status</dt>
              <dd><span class="status" [class.done]="t.status === 'done'">{{ t.status === 'done' ? 'Done' : 'Open' }}</span></dd>
              <dt>Notes</dt>
              <dd>{{ t.notes || '—' }}</dd>
              <dt>Due</dt>
              <dd>{{ t.dueDate || '—' }}</dd>
              <dt>Added by</dt>
              <dd>{{ t.source === 'agent' ? 'CasaBot' : 'You' }}</dd>
              <dt>Created</dt>
              <dd>{{ t.createdAt | date: 'medium' }}</dd>
            </dl>

            @if (error(); as e) {
              <p class="error" role="alert">{{ e }}</p>
            }
          </mat-card-content>
          <mat-card-actions>
            <button type="button" matButton="filled" (click)="toggle(t)" [disabled]="busy()">
              {{ t.status === 'done' ? 'Mark as open' : 'Mark as done' }}
            </button>
            <button type="button" matButton class="delete" (click)="remove(t)" [disabled]="busy()">
              <mat-icon svgIcon="delete" /> Delete
            </button>
          </mat-card-actions>
        </mat-card>
      } @else {
        <mat-progress-bar mode="indeterminate" aria-label="Loading todo" />
      }
    </main>
  `,
  styles: `
    main { max-width: 640px; margin: 0 auto; padding: max(1rem, env(safe-area-inset-top)) 1rem 1rem; }
    main > a { margin-bottom: 0.75rem; }
    mat-card { padding: 0.5rem; }
    a, button { min-height: 48px; }
    h1 { overflow-wrap: anywhere; }
    dl { display: grid; grid-template-columns: max-content minmax(0, 1fr); gap: 0.75rem 1.25rem; margin: 1.25rem 0 0.5rem; }
    dt { color: var(--mat-sys-on-surface-variant); }
    dd { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
    .status {
      padding: 0.2rem 0.75rem; border-radius: 999px; font: var(--mat-sys-label-large);
      background: var(--mat-sys-primary-container); color: var(--mat-sys-on-primary-container);
    }
    .status.done { background: var(--mat-sys-surface-container-highest); color: var(--casa-success); }
    mat-card-actions { gap: 0.5rem; }
    .delete { --mat-button-text-label-text-color: var(--mat-sys-error); --mat-button-text-state-layer-color: var(--mat-sys-error); }
  `,
})
export class TodoDetail {
  /** Bound from the :id route parameter (withComponentInputBinding). */
  readonly id = input.required<string>();

  private readonly api = inject(TodoApiService);
  private readonly store = inject(TodoStore);
  private readonly router = inject(Router);
  private readonly confirm = inject(ConfirmService);

  protected readonly todo = httpResource<Todo>(() => `${TODOS_URL}/${encodeURIComponent(this.id())}`);
  protected readonly notFound = computed(() => {
    const err = this.todo.error();
    return err instanceof HttpErrorResponse && err.status === 404;
  });
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected async toggle(t: Todo): Promise<void> {
    await this.run(async () => {
      await this.api.setStatus(t.id, t.status === 'open' ? 'done' : 'open');
      this.todo.reload();
      this.store.reload();
    });
  }

  protected async remove(t: Todo): Promise<void> {
    if (!(await this.confirm.askDeleteTodo(t.title))) return;
    await this.run(async () => {
      await this.api.delete(t.id);
      this.store.reload();
      await this.router.navigateByUrl('/todos');
    });
  }

  private async run(op: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await op();
    } catch (e) {
      this.error.set(problemMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
