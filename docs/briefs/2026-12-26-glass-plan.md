# 2026-12-26-glass-plan: a plan for trying the page in a glass look

**Surface:** docs

**Risk:** none. No code, contract or deploy change.

## In scope

- `docs/glass-look.md`: the design and the steps, with the owner's four choices of 2026-12-26.
- `docs/briefs/2026-12-26-glass-look.md`: the brief for the task that builds it.
- `docs/plan.md`: one paragraph that points to the experiment.

## Out of scope

- Building any of it, and any change to the current look.
- Deciding that the page will have the glass look.

## Done when

- [x] The owner's four choices are in the plan
- [x] The plan can be followed without access to the other project
- [x] No name, machine path or address in the diff
- [x] `pnpm check` passes
- [x] CI passed on the branch, and the task is on `main`

## Notes for the hand-off

- `ll-scope-reviewer`: four unclear places in the plan and the next brief, all fixed.
- Cross-provider review by Codex: six findings, all fixed. The important one: over Wi-Fi the preview would only have
  said "This link is not complete". The way around it was tried in a build, not on a phone. The fixes for both reviews
  were not reviewed again.
- `pnpm check` was run as its parts: the page's tests on their own, the others side by side. CI runs it as it is.
- `ll-reflect`: nothing to propose. What the reviews taught is in the plan itself.
