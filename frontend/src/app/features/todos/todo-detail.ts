import { DatePipe } from '@angular/common';
import { HttpErrorResponse, httpResource } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';

import { TodoApiService, TODOS_URL } from '../../core/todos/todo-api.service';
import { Todo, problemMessage } from '../../core/todos/todo.model';
import { TodoStore } from '../../core/todos/todo.store';

@Component({
  selector: 'app-todo-detail',
  imports: [RouterLink, DatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="detail-page">
      <a routerLink="/" class="back">← Back</a>

      @if (notFound()) {
        <section class="panel detail">
          <h1>This item no longer exists</h1>
          <p>It may have been deleted.</p>
        </section>
      } @else if (todo.error()) {
        <p class="error" role="alert">Couldn't load this todo.</p>
      } @else if (todo.value(); as t) {
        <section class="panel detail" [class.done]="t.status === 'done'">
          <h1>{{ t.title }}</h1>
          <dl>
            <dt>Status</dt>
            <dd><span class="status" [class.done]="t.status === 'done'">{{ t.status === 'done' ? 'Done' : 'Open' }}</span></dd>
            <dt>Notes</dt>
            <dd>{{ t.notes || '—' }}</dd>
            <dt>Due</dt>
            <dd>{{ t.dueDate || '—' }}</dd>
            <dt>Added by</dt>
            <dd>{{ t.source === 'agent' ? 'CasaBot 🤖' : 'You' }}</dd>
            <dt>Created</dt>
            <dd>{{ t.createdAt | date: 'medium' }}</dd>
          </dl>

          @if (error(); as e) {
            <p class="error" role="alert">{{ e }}</p>
          }

          <div class="actions">
            <button type="button" (click)="toggle(t)" [disabled]="busy()">
              {{ t.status === 'done' ? 'Mark as open' : 'Mark as done' }}
            </button>
            <button type="button" class="danger" (click)="remove(t)" [disabled]="busy()">Delete</button>
          </div>
        </section>
      } @else {
        <p>Loading…</p>
      }
    </main>
  `,
})
export class TodoDetail {
  /** Bound from the :id route parameter (withComponentInputBinding). */
  readonly id = input.required<string>();

  private readonly api = inject(TodoApiService);
  private readonly store = inject(TodoStore);
  private readonly router = inject(Router);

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
    if (!confirm(`Delete “${t.title}”?`)) return;
    await this.run(async () => {
      await this.api.delete(t.id);
      this.store.reload();
      await this.router.navigateByUrl('/');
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
