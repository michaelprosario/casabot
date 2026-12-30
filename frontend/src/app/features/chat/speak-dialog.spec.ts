import { Injector, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';

import { SpeechInputError, SpeechInputService } from '../../core/speech/speech-input.service';
import { provideIcons } from '../shared/icons';
import { openSpeakDialog } from './speak-dialog';

describe('SpeakDialog', () => {
  const button = (label: string) =>
    [...document.querySelectorAll<HTMLButtonElement>('mat-dialog-container button')].find(
      (b) => b.textContent?.trim() === label,
    );

  async function open() {
    const speech = {
      supported: true,
      listening: signal(true),
      transcript: signal(''),
      error: signal<SpeechInputError | null>(null),
      start: vi.fn(),
      cancel: vi.fn(() => speech.listening.set(false)),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: SpeechInputService, useValue: speech }, provideIcons()],
    });
    const result = openSpeakDialog(TestBed.inject(Injector));
    await vi.waitFor(() => expect(button('Cancel')).toBeDefined());
    return { speech, result };
  }

  afterEach(() => TestBed.inject(MatDialog).closeAll());

  it('closes with the text when speech ends', async () => {
    const { speech, result } = await open();
    await vi.waitFor(() => expect(document.body.textContent).toContain('Listening…'));
    expect(button('Done')!.disabled).toBe(true);
    speech.transcript.set('buy milk');
    speech.listening.set(false);
    expect(await result).toBe('buy milk');
    expect(speech.cancel).toHaveBeenCalled();
  });

  it('Done returns the words so far and stops listening', async () => {
    const { speech, result } = await open();
    speech.transcript.set('buy mi');
    await vi.waitFor(() => expect(button('Done')!.disabled).toBe(false));
    button('Done')!.click();
    expect(await result).toBe('buy mi');
    expect(speech.cancel).toHaveBeenCalled();
  });

  it('Cancel returns nothing, even after words were heard', async () => {
    const { speech, result } = await open();
    speech.transcript.set('buy mi');
    await vi.waitFor(() => expect(document.body.textContent).toContain('buy mi'));
    button('Cancel')!.click();
    expect(await result).toBeFalsy();
    expect(speech.cancel).toHaveBeenCalled();
  });

  it('shows an error with Try again, which restarts', async () => {
    const { speech } = await open();
    expect(button('Try again')).toBeUndefined();
    speech.error.set('blocked');
    speech.listening.set(false);
    await vi.waitFor(() => expect(button('Try again')).toBeDefined());
    expect(document.querySelector('[role=status]')!.textContent).toContain(
      'The microphone is blocked',
    );
    button('Try again')!.click();
    expect(speech.start).toHaveBeenCalledOnce();
  });

  it('keeps words heard before an error, so Done still works', async () => {
    const { speech, result } = await open();
    speech.transcript.set('buy milk');
    speech.error.set('network');
    speech.listening.set(false);
    await vi.waitFor(() => expect(button('Try again')).toBeDefined());
    button('Done')!.click();
    expect(await result).toBe('buy milk');
  });
});
