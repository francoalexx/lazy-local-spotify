# Lazy Local

**Not ready yet.** This repository holds the plan and an empty scaffold. Nothing here can be installed or used to
share files today.

Lazy Local will let one person share their own audio files privately with someone who only has an iPhone, so the
files end up in Spotify's Local Files on that phone and play offline. The sender runs one command. The recipient
taps one link, and a web page hands the new tracks to the iPhone share sheet.

It is general-use software that you host yourself on your own Cloudflare account. It is not a hosted service, and it
is not affiliated with Spotify.

Only share files you have the right to share.

## Status

| Part | State |
|---|---|
| Design and phases | [docs/plan.md](docs/plan.md) |
| Sender command (`apps/cli`) | `lazylocal send` into a local folder; does not upload yet |
| Server (`apps/worker`) | API routes on R2 and on a local folder; does not serve the page yet |
| Recipient page (`apps/web`) | Skeleton only |
| Shared schemas (`packages/contracts`) | Schemas, fixtures and helpers |

## Working on it

You need [pnpm](https://pnpm.io) 12 and any Node.js from 22 up. pnpm downloads the Node.js version the project
itself runs on (Node 24) and uses it for every script below.

```sh
pnpm install
pnpm check    # lint, typecheck and tests
```

Rules for contributors and coding agents are in [AGENTS.md](AGENTS.md).

## Licence

[MIT](LICENSE)
