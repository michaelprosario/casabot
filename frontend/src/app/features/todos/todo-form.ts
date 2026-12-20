import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-todo-form',
  imports: [FormsModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="todo-form" (ngSubmit)="submit()">
      <label for="new-todo" class="sr-only">New todo</label>
      <input
        id="new-todo"
        name="title"
        placeholder="Add a todo…"
        maxlength="200"
        autocomplete="off"
        [ngModel]="title()"
        (ngModelChange)="title.set($event)"
        [disabled]="busy()"
      />
      <button type="submit" aria-label="Add todo" [disabled]="!title().trim() || busy()">+</button>
    </form>
  `,
})
export class TodoForm {
  readonly busy = input(false);
  readonly submitted = output<string>();
  protected readonly title = signal('');

  /** Clears the input; the parent calls it after a successful add. */
  reset(): void {
    this.title.set('');
  }

  protected submit(): void {
    const title = this.title().trim();
    if (title) this.submitted.emit(title);
  }
}
