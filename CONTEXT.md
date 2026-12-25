# Routing: where does this task start?

Name each task with a slug: `YYYY-MM-DD-short-name` (e.g. `2026-12-28-cli-scan`). Its brief is
`docs/briefs/<slug>.md` and its branch is `task/<slug>`. Rules for every agent: `AGENTS.md`.

| If the task is… | Start at | Then |
|---|---|---|
| Any new task | branch `task/<slug>` | `docs/briefs/TEMPLATE.md` → `docs/briefs/<slug>.md`, then the matching row |
| Phase 0 device test on a real iPhone | `docs/plan.md` → Phase 0 | results in `docs/device-tests/`; the gate below |
| CLI work | `apps/cli`, role `ll-cli-builder` | `docs/plan.md` → Audio pipeline |
| Worker work | `apps/worker`, role `ll-worker-builder` | `docs/plan.md` → Data contracts (R2 keys, API) |
| Page work | `apps/web`, role `ll-web-builder` | `docs/plan.md` → The page |
| A contract change | `packages/contracts` first, with `ecc-change-impact` | the three consumers, then `ll-contract-guard` |
| README or setup check | role `ll-fresh-installer`, in a fresh clone outside the repo | fix what it got stuck on; rerun |
| ffmpeg and tagging commands | `docs/plan.md` → Audio pipeline | no skill yet: write one once Phase 0 has settled them |
| "Does the diff match the brief?" | role `ll-scope-reviewer` | plus the cross-provider review (`AGENTS.md`) |
| A tooling or agent-file change | `AGENTS.md` | `pnpm check`, `node scripts/sync-agent-skills.mjs --check` |
| Something that bit us before | `docs/known-issues.md` | `ll-reflect` proposes new entries |

## Skills that start by themselves (agents: when a task matches, load the skill without being asked)
| If the task… | Skill |
|---|---|
| changes a contract (a schema, a fixture, an R2 key, an API route or its errors) | `ecc-change-impact`, before and after |
| ends, or stops part-way | `ll-reflect` |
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
- Phase 0 picks the share-sheet batch size, or the zip fallback. The page and the CLI may be built meanwhile
  (owner's call, 2026-12-25), so the batch size, the ID3 version and the art size are each one constant. If Phase 0
  picks the zip fallback or changes the tags, the plan is updated first and the affected code is reworked.
- Integration (`lazylocal serve`, the page served by the Worker, the CLI's upload and link commands, the end-to-end
  run) starts only when Phases 1 to 3 are merged.
- Phase 4 starts only after the points under "Before Phase 4 starts" in the plan are settled.
- Any deploy, Cloudflare login or cloud resource needs the owner's explicit OK in that session.
