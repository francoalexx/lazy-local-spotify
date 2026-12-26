# 2026-12-26-glass-look: build the glass look, as an experiment to look at

**Surface:** web (`apps/web`)

**Risk:** low. CSS, the grouping of elements in `index.html`, tests and a preview tool. No token, request, contract,
Worker or CLI change, and the page's security policy stays as it is.

The design and its values: `docs/glass-look.md`. Stage 1 was building the look for the owner to see; stage 2, after the
owner chose it, was landing it.

## In scope

- `apps/web/src/style.css` and `apps/web/index.html`: the glass look for every screen, dark only, in three colours that
  `data-hue` on `<html>` switches between.
- `apps/web/src/view.ts`: only if a class or a wrapper is needed for the look.
- `apps/web/test/contrast.test.ts` (new) and `apps/web/test/look.test.ts`.
- `apps/web/preview/` (new), the `look` script in `apps/web/package.json`, and what `tsconfig.json` needs for it.
- `docs/known-issues.md` and `docs/glass-look.md`, for what turns out different (the main session edits these, not
  a builder).
- Added by the owner after looking (stage 2): teal only, northern lights in place of the rings, landing on `main`, and
  bringing the docs in line: `docs/plan.md`, `docs/device-tests/page-checklist.md`, `docs/glass-look.md`, `AGENTS.md`.

## Out of scope

- Any change to the words on the page, the order of the steps, or what the page does.
- `main.ts`, `delivery.ts`, `api.ts`, `test/page.test.ts`, the other packages, new dependencies.
- Updating a server. (Landing on `main` too, until the owner had looked.)
- A light version, animation, and a switch for the look in the page itself.

## Done when

- [x] Every screen has the glass look, in violet, orange and teal, also on a phone set to light
- [x] `contrast.test.ts` passes for the three colours, for the glass and for the solid surfaces
- [x] `test/page.test.ts` passes without a change
- [x] The accessibility, large text and small iPhone tests in `look.test.ts` pass, with no limit loosened
- [x] `pnpm --filter @lazylocal/web look` opens every situation on this computer, and prints the address for a phone
- [x] Nothing of the preview is in `apps/web/dist` after a build
- [x] The owner has "before" and "after" pictures side by side, and the three colours side by side (not committed)
- [x] `pnpm check` passes
- [x] The branch is pushed and CI passed on it. It is **not** on `main` before the owner says so

## Notes for the hand-off

- After looking, the owner chose teal, and northern lights in place of the rings behind the panels. The other colours
  are out again, so every mention of three colours and of `data-hue` above was true for the first round only.
- Reviews: `ll-scope-reviewer` clean. Cross-provider review by Codex: seven findings, no change in behaviour among them,
  all fixed but one part. The preview does not refuse other methods and has no policy on its own list page: it holds
  only made-up data.
- Second round (teal, the northern lights): `ll-scope-reviewer` had four small findings in docs and the preview, Codex
  had three in tests and docs. All fixed.
- Values that differ from the plan: `docs/glass-look.md`, which now describes what was built.
- The pictures come from Edge, because WebKit on Windows does not draw the blur (`docs/known-issues.md`).
- The owner said on 2026-12-26: put it on `main`, and keep the preview.
- Third round (the fixes of the second, and the docs for landing): `ll-scope-reviewer` had one small finding in this
  brief, Codex had five: three gaps in the tests, two in docs. All fixed. Those last fixes were not reviewed again.
- After landing, on 2026-12-26 and with the owner's OK: the server was updated and a folder of three songs sent. The
  owner says that it all works on an iPhone, and a person new to it saved the songs by following the page. Results:
  `docs/device-tests/page-checklist.md`.
- Fourth round (the iPhone results): `ll-scope-reviewer` had three findings and Codex five, all about lines that said
  more than was reported, and a README status that was behind. Fixed. Those last fixes were not reviewed again.
