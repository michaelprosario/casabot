import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatIcon } from '@angular/material/icon';
import { RouterLink, RouterLinkActive } from '@angular/router';

import { TodoStore } from '../../core/todos/todo.store';

/** Bottom bar on phones, side rail on tablets; the shell hides it on desktop. */
@Component({
  selector: 'app-nav',
  imports: [RouterLink, RouterLinkActive, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <nav aria-label="Main">
      <a routerLink="/" routerLinkActive="active" [routerLinkActiveOptions]="{ exact: true }" ariaCurrentWhenActive="page">
        <span class="pill"><mat-icon svgIcon="chat" /></span>
        Chat
      </a>
      <a routerLink="/todos" routerLinkActive="active" ariaCurrentWhenActive="page">
        <span class="pill">
          <mat-icon svgIcon="checklist" />
          @if (store.openCount(); as count) {
            <span class="count" aria-hidden="true">{{ count }}</span>
            <span class="sr-only">{{ count }} open</span>
          }
        </span>
        Todos
      </a>
    </nav>
  `,
  styles: `
    nav { display: flex; background: var(--mat-sys-surface); padding-bottom: env(safe-area-inset-bottom); }
    a {
      flex: 1; display: flex; flex-direction: column; align-items: center; gap: 0.2rem;
      padding: 0.6rem 0.5rem; min-height: 64px; outline-offset: -4px;
      color: var(--mat-sys-on-surface-variant); text-decoration: none; font: var(--mat-sys-label-medium);
    }
    .pill {
      position: relative; display: grid; place-items: center; width: 64px; height: 32px; border-radius: 16px;
      transition: background-color var(--casa-motion-fast) var(--casa-ease);
    }
    .count { position: absolute; top: -4px; left: 36px; }
    .active { color: var(--mat-sys-on-surface); font-weight: 700; }
    .active .pill { background: var(--mat-sys-primary-container); color: var(--mat-sys-primary); }
    @media (hover: hover) {
      a:not(.active):hover .pill { background: var(--mat-sys-surface-container-highest); }
    }
    @media (min-width: 600px) {
      nav { flex-direction: column; height: 100%; width: calc(88px + env(safe-area-inset-left)); padding: 1rem 0 0 env(safe-area-inset-left); }
      a { flex: none; }
    }
  `,
})
export class AppNav {
  protected readonly store = inject(TodoStore);
}
