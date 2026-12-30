import { TestBed } from '@angular/core/testing';

import { ConfirmService } from './confirm.service';

describe('ConfirmService', () => {
  async function answer(label: string): Promise<boolean> {
    const result = TestBed.inject(ConfirmService).askDeleteTodo('Buy milk');
    const button = await vi.waitFor(() => {
      const found = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label);
      if (!found) throw new Error('dialog not open yet');
      return found;
    }, 4000); // the dialog code is loaded on demand
    expect(document.body.textContent).toContain('Buy milk');
    button.click();
    return result;
  }

  it('resolves true on Delete', async () => expect(await answer('Delete')).toBe(true));
  it('resolves false on Cancel', async () => expect(await answer('Cancel')).toBe(false));
});
