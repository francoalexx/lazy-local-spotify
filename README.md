# Lazy Local

**Not ready yet.** The three parts work together on one computer, but there is no setup command yet, nothing has been
deployed, and the page has not been tested on an iPhone. You cannot share files with it today.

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
| Sender command (`apps/cli`) | `lazylocal send`, `link`, `links`, `revoke` and `serve`; no `setup` yet |
| Server (`apps/worker`) | The API and the page, on R2 and on a local folder; not deployed yet |
| Recipient page (`apps/web`) | Tested in WebKit against the real server, not on an iPhone yet |
| Shared schemas (`packages/contracts`) | Schemas, fixtures and helpers |

## Working on it

You need [pnpm](https://pnpm.io) 12 and any Node.js from 22 up. pnpm downloads the Node.js version the project
itself runs on (Node 24) and uses it for every script below. The sender command and its tests also need
[FFmpeg](https://ffmpeg.org) (`ffmpeg` and `ffprobe`) on your PATH.

```sh
pnpm install
pnpm --filter @lazylocal/web exec playwright install webkit    # the browser for the tests
pnpm check    # lint, typecheck and tests
```

### Try the whole flow on one computer

No Cloudflare account is needed. A phone cannot reach this server: that takes a deployment.

```sh
pnpm --filter @lazylocal/web build    # the page: once, and again after changing it
pnpm lazylocal serve                   # the server; leave it running
```

It prints its address and the config file it uses. Add the address to that file as `"server"`, next to the
`"adminKey"` it made there. Then, in a second terminal:

```sh
pnpm lazylocal send path/to/a/folder    # prints the share link; open it in a browser on this computer
pnpm lazylocal --help                   # the other commands
```

Rules for contributors and coding agents are in [AGENTS.md](AGENTS.md).

## Licence

[MIT](LICENSE)
