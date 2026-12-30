import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';

@Component({
  selector: 'app-todo-form',
  imports: [FormsModule, MatButtonModule, MatFormFieldModule, MatIcon, MatInputModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form (ngSubmit)="submit()">
      <mat-form-field appearance="outline" subscriptSizing="dynamic">
        <input
          matInput
          name="title"
          aria-label="New todo"
          placeholder="Add a todo…"
          maxlength="200"
          autocomplete="off"
          [ngModel]="title()"
          (ngModelChange)="title.set($event)"
          [readonly]="busy()"
        />
        <button matSuffix matIconButton type="submit" aria-label="Add todo" [disabled]="!title().trim() || busy()">
          <mat-icon svgIcon="add" />
        </button>
      </mat-form-field>
    </form>
  `,
  styles: `
    mat-form-field { width: 100%; }
    button:not(:disabled) { color: var(--mat-sys-primary); }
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
    if (title && !this.busy()) this.submitted.emit(title);
  }
}
