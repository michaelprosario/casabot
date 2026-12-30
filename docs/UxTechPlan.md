# CasaBot UX: Technical Plan (`UxTechPlan.md`)

| | |
|---|---|
| **Status** | Phases 1–5 built (2026-12-30). Phase 6: the manual checks in §12 are still open |
| **Date** | 2026-12-30 |
| **Scope** | Restyle the CasaBot UI (`frontend/`), then the frame viewer (`agentframe/`), with a dark, gold Google Material Design (Material 3) look. No backend changes. |
| **Governing docs** | [`../agents.md`](../agents.md) (architecture rules, tech stack, standards) |

## 1. Requirements

> As a user, I should enjoy a UX that has gold tones and Google Material Design.

| # | Requirement | Done when |
|---|---|---|
| R1 | Gold tones, Material Design | Controls are Angular Material components (or styled only from its tokens). Gold marks primary actions, selection and focus. |
| R2 | Works well on mobile first | At 360 × 640, chat and todos are each one tap away, nothing scrolls sideways, touch targets are at least 48 × 48 px, and the composer stays visible with the keyboard open. |
| R3 | Adapts well to desktop | From 840 px, chat and todos sit side by side and use the available space. Everything works by keyboard. |
| R4 | Fun, tasteful animations and mouse-overs | The motions in §6 are in place, never delay input, and are reduced when the user asks for reduced motion. |
| R5 | Favor dark mode and white font | Dark is the default whatever the OS setting. Body text is white and meets WCAG AA contrast. |

**Not in scope:** a light theme, new product features, backend or API changes, a native app or PWA.

## 2. Where we are today

- `frontend/` is Angular 22 (standalone, zoneless, signals) with one hand-written stylesheet: light background, green accent, emoji icons, `confirm()` for deletes.
- Below 800 px, todos are stacked under a chat panel at least 60% of the screen tall, so reaching them means scrolling past the chat.
- `agentframe/` is a separate Angular 22 workspace with its own stylesheet. It follows the OS light/dark setting and uses a blue accent.
- Neither app uses Angular Material.

## 3. Key decisions

| # | Decision | Why |
|---|---|---|
| D1 | **Use Angular Material 22 (M3) and the CDK.** | It is Google's own implementation, supports our Angular version, and brings accessible dialogs, ripples and focus handling. |
| D2 | **Theme with `mat.theme()` plus overrides for our exact colors.** | Material's stock yellow is not our gold. Overrides set the `--mat-sys-*` variables that every component reads. |
| D3 | **Dark only.** Set `theme-type: dark` and `color-scheme: dark`. | Meets R5 with one theme to design and test. |
| D4 | **White text on dark surfaces, dark text on gold.** | White on our gold is 1.68:1, which is unreadable. Dark brown on gold is 9.67:1. |
| D5 | **Animate with CSS and Angular's `animate.enter` / `animate.leave`.** | No animation library or `@angular/animations` needed. |
| D6 | **Self-host Roboto Flex; use inline SVG Material Symbols.** | No calls to Google at runtime. The Latin font file is 36 kB. Registering about 20 SVGs with `MatIconRegistry.addSvgIconLiteral` avoids a large icon font and works under `/app/`. |
| D7 | **Restyle `frontend/` first, `agentframe/` last.** | The main app is used most. The theme is proven before it is copied. |

## 4. Visual design

### 4.1 Color

Warm near-black surfaces, white text, and gold used sparingly so that it always means something.

| Role (`--mat-sys-…`) | Value | Used for |
|---|---|---|
| `background` | `#121110` | Page |
| `surface` | `#1C1A17` | Panels, navigation |
| `surface-container-high` | `#2A2722` | Assistant bubbles, dialogs |
| `surface-container-highest` | `#353129` | Inputs, hovered rows |
| `on-surface` | `#FFFFFF` | Body text |
| `on-surface-variant` | `#CFC8BA` | Dates, hints, placeholders |
| `primary` | `#F2C14E` | Main buttons, links, focus ring, selection |
| `on-primary` | `#2A1F00` | Text and icons on gold |
| `primary-container` / `on-primary-container` | `#5A4300` / `#FFFFFF` | User bubbles, selected chips |
| `outline` | `#9A8F7C` | Input borders |
| `outline-variant` | `#4D4639` | Decorative dividers only (too faint for control borders) |
| `error` / `on-error` | `#FFB4AB` / `#690005` | Errors, delete |

App-specific tokens: `--casa-gold-bright: #FFD978` (hover), `--casa-gold-deep: #D9A32B` (gradient end), `--casa-success: #9BD4A0`.

Calculated contrast (AA needs 4.5:1 for text, 3:1 for control borders):

| Pair | Ratio |
|---|---|
| White on surface / on the lightest surface | 17.36 / 12.94 |
| Muted text on surface / on the lightest surface | 10.44 / 7.78 |
| Gold on surface | 10.35 |
| Dark text on gold / on deep gold | 9.67 / 7.13 |
| White on user bubble | 9.39 |
| Error text on surface | 10.23 |
| Input border on surface | 5.45 |

A gold gradient appears in two places only: the CasaBot wordmark and the Send button.

### 4.2 Type, shape, icons

- **Type:** Roboto Flex on the Material type scale. Body and inputs are 16 px, which also stops iOS zooming in on focus.
- **Shape:** 12 px buttons, 16 px panels, 20 px bubbles with one tight corner on the speaker's side.
- **Icons:** Material Symbols replace UI emoji (🔧, 🗑, 🤖, `+`). The 🏡 in the title becomes a small gold house mark, also used as the favicon.

## 5. Layout

Styles are written for phones first and add `min-width` rules, using Material's breakpoints.

| Width | Navigation | Layout |
|---|---|---|
| Under 600 px | Bottom bar: Chat, Todos (with open count) | One full-screen view at a time |
| 600–839 px | Left rail | One view at a time, content up to 720 px wide |
| 840 px and up | None needed | Chat and todos side by side; todos 320–400 px |
| 1200 px and up | None needed | Same, centered, up to 1440 px; chat text capped near 72 characters |

```
 Phone                     Desktop
┌───────────────────┐     ┌──────────────────────────────┬───────────────┐
│ ⌂ CasaBot      ＋ │     │ ⌂ CasaBot         ＋ New chat │ Todos      3  │
│                   │     │                              │ [Add a todo…] │
│ ╭──────────╮      │     │  ╭────────────────╮          │ Open Done All │
│ │ reply    │      │     │  │ reply          │          │ ☐ Buy milk    │
│ ╰──────────╯      │     │  ╰────────────────╯          │ ☐ Call plumber│
│      ╭──────────╮ │     │          ╭────────────────╮  │ ☐ Water plants│
│      │ question │ │     │          │ question       │  │               │
│      ╰──────────╯ │     │          ╰────────────────╯  │               │
│ [Ask CasaBot… ] ➤ │     │ [Ask CasaBot anything…    ] ➤│               │
├─────────┬─────────┤     └──────────────────────────────┴───────────────┘
│  Chat   │ Todos 3 │
└─────────┴─────────┘
```

- **Routes:** `/` shows chat, new `/todos` shows todos, `/todos/:id` stays. On desktop both panels are visible at `/` and `/todos`. The browser Back button therefore works on phones.
- **State:** both panels stay mounted and CSS hides the inactive one, so switching keeps the draft and scroll position. Use `display: none` so the hidden panel also leaves the tab order.
- **Navigation:** Angular Material has no bottom bar or rail component. One small `AppNav` component covers both, built from router links and Material tokens.
- **Phone details:** `100dvh` height, `viewport-fit=cover` with `env(safe-area-inset-*)` padding, and `interactive-widget=resizes-content`. iOS Safari may ignore the last one, so the keyboard needs a check on a real iPhone.

## 6. Motion and mouse-overs

Motion should explain a change or reward an action. Only `transform` and `opacity` move, except for small color fades.

| Moment | Effect | Duration |
|---|---|---|
| Send button hover / press | Brightens, plane icon nudges up and right / scales to 0.96 | 150 ms |
| New message | Fades in, rises 8 px from the speaker's side | 250 ms |
| CasaBot thinking | Three gold dots in a gentle wave; tool label cross-fades | 1.2 s loop |
| Suggestion chips | Appear one after another (40 ms apart); lift 2 px on hover | 200 ms |
| Todo row hover | Surface lightens, gold bar grows on the left, delete icon appears | 150 ms |
| **Todo completed** (signature moment) | Check draws itself, a small gold sparkle bursts, title strikes through, row leaves | 600 ms total |
| Todo added / deleted | Slides in / fades out | 200 ms |
| Open count changes | Badge pops once | 200 ms |
| Phone tab switch, todo detail | Short fade; detail uses the router's `withViewTransitions()` | 200 ms |

Rules:

- **Touch:** hover effects sit inside `@media (hover: hover)`. The delete icon is always visible on touch, and appears on keyboard focus as well as hover.
- **Reduced motion:** under `prefers-reduced-motion: reduce`, movement, loops and the sparkle are removed. State changes still show through color and text.
- **Restraint:** at most one looping animation on screen, no sound, and nothing blocks input.

Timings live in `--casa-motion-fast` (150 ms), `--casa-motion-medium` (250 ms) and one shared easing token.

### Existing behavior that would break these animations

| Finding in current code | Effect | Fix |
|---|---|---|
| `AgentChatService.send()` gives the user's message a temporary ID but doesn't send it, so the server assigns another. The list tracks by ID. | The bubble is recreated and would animate twice. | Include the ID in the submitted message and confirm the server keeps it. |
| `restore()` loads the whole conversation at once. | Every old message would animate on page load. | Animate only messages added after the restore. |
| `TodoStore.toggle()` reloads right after saving, and the Open filter drops the row. | The row vanishes before the completion effect finishes. | Put the effect on the row's `animate.leave`, so the data updates immediately and only the visual lingers. |
| Changing the filter makes `todos` fall back to an empty list while loading. | The whole list would animate out and in. | Keep showing the previous list until the new one arrives, and skip row effects on filter changes. |
| Any message change jumps the chat to the bottom. | It interrupts someone reading earlier messages. | Follow only when already near the bottom; otherwise show a "Jump to latest" button. |

## 7. Implementation

### 7.1 Theme

```scss
// frontend/src/theme/_casabot-theme.scss
@use '@angular/material' as mat;

@mixin casabot-theme {
  color-scheme: dark;
  @include mat.theme(
    (
      color: (
        primary: mat.$yellow-palette,
        tertiary: mat.$orange-palette,
        theme-type: dark,
      ),
      typography: (plain-family: "'Roboto Flex Variable', Roboto, sans-serif"),
      density: 0,
    ),
    (
      primary: #F2C14E,
      on-primary: #2A1F00,
      surface: #1C1A17,
      on-surface: #FFFFFF,
      // …remaining roles from §4.1
    )
  );
}
```

Component adjustments go through Material's `mat.<component>-overrides()` mixins, never through its internal CSS classes.

### 7.2 Component changes

| File | Change |
|---|---|
| `package.json`, `angular.json` | Add `@angular/material`, `@angular/cdk`, `@fontsource-variable/roboto-flex`; switch to `styles.scss`; adjust the size budget (§7.3) |
| `src/index.html` | Viewport settings, `theme-color`, dark background to prevent a white flash, new favicon |
| `src/styles.css` | Becomes `styles.scss`: theme, base styles, markdown. Component styles move beside their components. |
| `app.config.ts`, `app.routes.ts` | Icon registration, view transitions, `/todos` route |
| `features/shell/` | Responsive layout, new `app-nav.ts` |
| `features/chat/chat-panel.ts` | Material buttons, chips and auto-growing text field; new bubbles; scroll fix |
| `features/todos/todo-list.ts`, `todo-form.ts` | Material checkbox, filter chips, icon buttons, badge, loading bar |
| `features/todos/todo-detail.ts` | Material card and buttons |
| `features/shared/confirm-dialog.ts` (new) | Replaces both `confirm()` calls; loaded on demand |
| `core/` | Only the fixes in §6. No Material imports, per `agents.md`. |

Add, toggle and delete failures keep their inline messages, since these stay on screen until resolved.

### 7.3 Bundle size

**As built:** 1.29 MB raw, 280 kB estimated transfer; the confirm dialog is a separate on-demand chunk. The estimate below came first.

Measured with a throwaway production build that added the theme, the font and 11 Material modules (more than we expect to use):

| | Raw | Estimated transfer |
|---|---|---|
| Today | 932 kB | 230 kB |
| With Material | 1.36 MB | 299 kB |

That passes the 1.5 MB error limit but trips the 1 MB warning. Raise the warning to 1.4 MB, keep the error limit, import only the components used, and load the dialog on demand.

### 7.4 agentFrame

Copy the theme file and apply it to the start screen, top and bottom bars, import dialog, diagnostics drawer and media cards. The two apps are separate workspaces and the Docker build copies only `frontend/`, so a copy is simpler than a shared package. A small test should compare the two files so they can't drift.

- On phones, Prev and Next become large bottom buttons and secondary actions move into a menu.
- New frames fade and slide in the direction of travel.
- A gentle gold pulse shows when text is being read aloud, next to the Stop button.
- Keyboard shortcuts, speech and WebSocket behavior stay the same.

## 8. Delivery phases

Each phase leaves the app working and can be its own pull request.

| Phase | Delivers | Finished when |
|---|---|---|
| 1. Foundation | Dependencies, theme, font, icons, dark base | App is dark and gold; tests and production build pass |
| 2. Layout | Mobile navigation, responsive shell, `/todos` | R2 and R3 checks pass at all test widths |
| 3. Components | Chat, todos, detail and dialog on Material | No `confirm()`, UI emoji or old color variables remain |
| 4. Motion | §6 fixes first, then effects | Each effect works once, and reduced motion is respected |
| 5. agentFrame | Same look in the viewer | Existing tests pass; speech and shortcuts still work |
| 6. Polish | Accessibility and device checks, README update | §9 is complete |

## 9. Testing

| Area | Check |
|---|---|
| Unit (Vitest) | Existing suites pass. New tests: stable message ID, no animation on restore, previous list kept while filtering, near-bottom scroll rule, dialog confirm and cancel, `/todos` route. |
| Widths | 360, 412, 600, 840, 1280 and 1920 px: no sideways scroll or clipped controls, including long words, tables and code in replies |
| Accessibility | axe reports no serious issues; full keyboard pass; screen reader announces replies; usable at 200% zoom |
| Motion | Reduced motion on and off; no visible stutter with 4× CPU slowdown |
| Browsers | Chrome, Firefox, Safari; a real iPhone and Android phone for keyboard and safe areas |
| Hosting | Production build under `/app/`, including fonts and a refresh on `/app/todos` |

## 10. Risks

| Risk | Response |
|---|---|
| Gold everywhere looks garish | Keep it for actions, selection and focus. Review phase 1 on a real phone before continuing. |
| Effects become tiring in daily use | Short durations and one signature moment. Timing tokens make them easy to tone down. |
| Material updates change component styling | Use only public tokens and override mixins. |

## 11. Confirmed decisions (2026-12-30)

1. **agentFrame gets the same look**, as phase 5.
2. **Dark mode only.** No light theme.
3. **The gold is `#F2C14E`.**

## 12. Verification status

**Checked** in headless Chromium against the production builds (mock API), plus one chat message through the real backend:

- `frontend/`: no overflow at 360, 412, 600, 840, 1280 and 1920 px. `agentframe/`: 360 and 1280 px.
- axe: no serious issues on the screens tested in either app.
- Each effect plays once, nothing animates on restore or filter change, and completed todos leave promptly with reduced motion on.
- `/app/todos` loads directly from the production build's files.

**Still to do by hand:** Firefox and Safari, a real iPhone and Android phone (keyboard, safe areas), a screen reader pass, a full keyboard pass, 200% zoom, and the 4× CPU slowdown check.
