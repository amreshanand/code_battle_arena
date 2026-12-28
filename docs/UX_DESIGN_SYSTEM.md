# Code Battle Arena — UX Design System

## 1. Visual Identity
- **Aesthetic:** Restrained, high-signal dark developer workspace inspired by competitive esports clarity and crisp code editors.
- **Surface Hierarchy:**
  - Canvas: `#0b0f17` (`bg-canvas`)
  - Elevated Surface / Cards: `#0f172a` / `bg-slate-900/70` with `border-slate-800` / `border-border-subtle`
  - Hover / Active Surface: `bg-slate-800/70`
- **Accent & Semantic Colors:**
  - Primary Accent: Electric Blue (`#3b82f6` / `text-accent`, `bg-accent`)
  - Success / Accepted / Easy: Emerald (`text-emerald-400`, `bg-emerald-500/10`)
  - Warning / Medium / Pending: Amber (`text-amber-400`, `bg-amber-500/10`)
  - Error / Rejected / Hard: Rose/Red (`text-rose-400`, `bg-rose-500/10`)
- **Typography:**
  - UI: **Inter** (`font-sans`) — clear hierarchy, compact labels, tabular numbers (`tabular-nums`) for timers, counts, and ratings.
  - Code / I/O / Invite Codes: **JetBrains Mono** (`font-mono`).

## 2. Anti-Patterns Strictly Avoided
- Excessive gradients, glassmorphism blur layers, or rainbow color palettes.
- Decorative oversized hero cards with low information density.
- Unnecessary emojis in production UI chrome.
- Fake metrics, placeholder charts, or nonfunctional buttons.
- Dead-end links without clear recovery paths.

## 3. Core Component Patterns
| Pattern | Standard Behavior |
| --- | --- |
| Buttons (`ui/Button.tsx`) | `primary`, `secondary`, `ghost`, `danger`; explicit `disabled` and loading labels; visible focus ring (`:focus-visible` `#3b82f6`). |
| Inputs (`ui/Input.tsx`) | Paired `<label>`, inline validation messages, clear placeholder contrast. |
| Tables & Lists | Dense readable rows, sticky headers where long, server-side pagination, horizontal scroll wrapper on mobile. |
| Dialogs | Focus-trapped, `Escape` closes, explicit destructive confirmation (roadmap: migrate remaining `window.confirm()` calls in `AdminPage.tsx`). |
| Status & Verdicts (`VerdictBadge.tsx`) | Semantic color + concise text label (never color alone). |

## 4. Mandatory UI States
Every data-driven screen must implement all four states:
1. **Loading:** Subtle skeleton rows or concise status indicator (no layout shift).
2. **Empty:** Clear explanation + single primary action (e.g., reset filters or create room).
3. **Error:** Human-readable message + retry action (never raw stack traces).
4. **Populated:** Scannable layout with real backend data.

## 5. Accessibility & Responsiveness
- **Breakpoints:** Tested at mobile (`390×844`) and desktop (`1280×800`).
- **Keyboard:** Full Tab navigation, `:focus-visible` outline (`2px solid #3b82f6`), `⌘↵` Run & `⌘⇧↵` Submit in Battle IDE.
- **Reduced Motion:** Respect `prefers-reduced-motion`; keep animations subtle and functional only.
- **Contrast:** Primary text `#f1f5f9` on `#0b0f17` (>15:1); secondary muted text at least `slate-400` on dark surfaces.
- **Theme Roadmap (Phase 1 Slice 3):** Add semantic CSS variables (`--cba-canvas`, `--cba-surface`, `--cba-text`, `--cba-border`) before introducing optional Light/System themes.
