# Routing: where does this task start?

Name each task with a slug: `YYYY-MM-DD-short-name` (e.g. `2026-12-28-cli-scan`). Its brief is
`docs/briefs/<slug>.md` and its branch is `task/<slug>`. Rules for every agent: `AGENTS.md`.

| If the task is… | Start at | Then |
|---|---|---|
| Any new task | branch `task/<slug>` | `docs/briefs/TEMPLATE.md` → `docs/briefs/<slug>.md`, then the matching row |
| Phase 0 device test on a real iPhone | `docs/plan.md` → Phase 0 | results in `docs/device-tests/`; the gate below |
| Test of the real page on an iPhone | `docs/device-tests/page-checklist.md` | after a deployment; the owner does it |
| Anything for the hosted version | `docs/hosted-plan.md` → Phases | its phase's gate; "Limits of the product" there |
| CLI work | `apps/cli`, role `ll-cli-builder` | `docs/plan.md` → Audio pipeline |
| Worker work | `apps/worker`, role `ll-worker-builder` | `docs/plan.md` → Data contracts (R2 keys, API) |
| Page work | `apps/web`, role `ll-web-builder` | `docs/plan.md` → The page |
| A contract change | `packages/contracts` first, with `ecc-change-impact` | the three consumers, then `ll-contract-guard` |
| README or setup check | role `ll-fresh-installer`, in a fresh clone outside the repo | fix what it got stuck on; rerun |
| ffmpeg and tagging commands | `docs/plan.md` → Audio pipeline | no skill yet; Phase 0 has settled the tags, so one can be written |
| "Does the diff match the brief?" | role `ll-scope-reviewer` | plus the cross-provider review (`AGENTS.md`) |
| A tooling or agent-file change | `AGENTS.md` | `pnpm check`, `node scripts/sync-agent-skills.mjs --check` |
| Something that bit us before | `docs/known-issues.md` | `ll-reflect` proposes new entries |

## Skills that start by themselves (agents: when a task matches, load the skill without being asked)
| If the task… | Skill |
|---|---|
| changes a contract (a schema, a fixture, an R2 key, an API route or its errors) | `ecc-change-impact`, before and after |
| ends, or stops part-way | `ll-reflect` |
| is finished and ready to land on `main` | `ll-land` (it runs `ll-reflect` at the right moment) |
| writes code or config against a library, framework, SDK or CLI | Context7 first (`AGENTS.md` non-negotiable 8) |
| touches the Cloudflare Worker, R2 or Wrangler | the Cloudflare skills plugin, if installed |
| builds or changes the page's UI | the design and accessibility skills, if installed |

## Shared resources (load only when the task needs them)
- `docs/plan.md`: the design, platform facts, data contracts, phases, risks and what is out of scope
- `docs/known-issues.md`: things that bit us before (symptom, cause, fix, source)
- `docs/briefs/`: one brief per task; `TEMPLATE.md` has the fields
- `docs/device-tests/`: results from a real iPhone
- `packages/contracts`: the schemas and fixtures every package is tested against

## Gates
- Contracts are frozen before the three builders start (Phases 1 to 3).
- Contracts frozen 2026-12-25, brief `2026-12-25-contracts-freeze`.
- Phase 0 passed 2026-12-25, results in `docs/device-tests/phase0-checklist.md`: share sheet, 5 files per batch,
  ID3v2.3, 600 px art. These match the constants the page and the CLI were built with, so no code is reworked.
- Integration done 2026-12-25, brief `2026-12-25-integration`: `lazylocal serve`, the page served by the Worker, the
  CLI's upload and link commands, and the end-to-end test.
- Phase 4 is built (2026-12-25): `lazylocal setup` (on Wrangler, the owner's call), the README and the edge cases. It
  ran on a real Cloudflare account and on two iPhones on 2026-12-26: `docs/plan.md` → Phase 4 → First real run. None
  of the edge cases in `docs/device-tests/page-checklist.md` has a phone result yet.
- Before the repo is published, the owner settles the author details and the repository name: `docs/plan.md` → "Before
  Phase 4 starts", point 2.
- Any deploy, Cloudflare login or cloud resource needs the owner's explicit OK in that session.
