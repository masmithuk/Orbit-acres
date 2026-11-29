# Orbit Acres

Browser trading/farming game (TypeScript, Vite, Vitest, Playwright). No backend; static build; persistence only in `localStorage`.

## Commands

- `npm run dev` - Vite dev server
- `npm run build` - typecheck + static build to `dist/`
- `npx vitest run <file>` - focused unit test
- `npm run check` - typecheck + eslint + vitest + playwright. Prints only failures, ends `CHECK PASS` / `CHECK FAIL`
- e2e is skipped (prints SKIP) when `e2e/` has no specs or neither Playwright chromium nor /usr/bin/google-chrome exists

**Run `npm run check` before claiming anything is done.**

## Core purity rule

`src/core/**` is pure game logic:

- No imports from `src/ui` or `src/view`.
- No `window`, `document`, `Date`, `Math.random`, timers, or `localStorage` (ESLint enforces this).
- All randomness goes through `src/core/rng.ts`; RNG state lives in `GameState.rng`.
- Same seed + same action sequence must give a deep-equal state.
- All tunable numbers live in `src/core/config.ts`.

## Other constraints

- Mobile-first: usable at 375x667, tap targets >= 44px.
- Markets are keyed by `marketId`; the MVP has one, `'local'`.
- Mini-games: only the `MiniGame` interface ships.

## Paths

- Spec: `docs/superpowers/specs/2026-11-29-space-farm-design.md`
- Plan: `docs/superpowers/plans/2026-11-29-space-farm-mvp.md`
- Tests: `tests/**/*.test.ts` (unit), `e2e/**/*.spec.ts` (Playwright)

## Git

`.claude/settings.json` has a hook blocking `git push --force`, `git reset --hard`, `git clean`, `git branch -D`.
