import { ChangeDetectionStrategy, Component, Injector, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialog, MatDialogModule } from '@angular/material/dialog';
import { firstValueFrom } from 'rxjs';

export interface ConfirmData {
  title: string;
  message: string;
  confirmLabel: string;
}

@Component({
  selector: 'app-confirm-dialog',
  imports: [MatDialogModule, MatButtonModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content>{{ data.message }}</mat-dialog-content>
    <mat-dialog-actions align="end">
      <button type="button" matButton [mat-dialog-close]="false">Cancel</button>
      <button type="button" matButton="filled" class="confirm" [mat-dialog-close]="true">{{ data.confirmLabel }}</button>
    </mat-dialog-actions>
  `,
  styles: `
    mat-dialog-content { overflow-wrap: anywhere; }
    .confirm {
      --mat-button-filled-container-color: var(--mat-sys-error);
      --mat-button-filled-label-text-color: var(--mat-sys-on-error);
    }
  `,
})
export class ConfirmDialog {
  protected readonly data = inject<ConfirmData>(MAT_DIALOG_DATA);
}

/** Loaded through ConfirmService so the dialog code stays out of the initial bundle. */
export async function openConfirmDialog(injector: Injector, data: ConfirmData): Promise<boolean> {
  const ref = injector
    .get(MatDialog)
    .open<ConfirmDialog, ConfirmData, boolean>(ConfirmDialog, { data, maxWidth: 'min(28rem, 92vw)' });
  return (await firstValueFrom(ref.afterClosed())) === true;
}
