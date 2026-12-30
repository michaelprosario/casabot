import { Injectable, Injector, inject } from '@angular/core';

import type { ConfirmData } from './confirm-dialog';

@Injectable({ providedIn: 'root' })
export class ConfirmService {
  private readonly injector = inject(Injector);

  /** Resolves to true only when the user confirms. */
  async ask(data: ConfirmData): Promise<boolean> {
    const { openConfirmDialog } = await import('./confirm-dialog');
    return openConfirmDialog(this.injector, data);
  }

  askDeleteTodo(title: string): Promise<boolean> {
    return this.ask({ title: 'Delete this todo?', message: `“${title}” will be removed.`, confirmLabel: 'Delete' });
  }
}
