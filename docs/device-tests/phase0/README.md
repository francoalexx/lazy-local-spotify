# Phase 0 test page

A throwaway page for the seven iPhone tests in `docs/plan.md` → Phase 0. Fill in the results in
[`../phase0-checklist.md`](../phase0-checklist.md). Run every command below from the repo root, after `pnpm install`.

## 1. Make the test files

```
node docs/device-tests/phase0/generate.mjs
```

This needs `ffmpeg` and `ffprobe` on the PATH. It makes 111 MP3s, their covers and one zip in `public/media/`
(487 MB, gitignored), then checks them all. It is safe to re-run: it replaces its own output folder. To repeat only
the checks, run `node docs/device-tests/phase0/verify.mjs`.

## 2. Look at it on the computer (optional)

```
pnpm --filter @lazylocal/worker exec wrangler dev --local --config ../../docs/device-tests/phase0/wrangler.jsonc
```

This runs locally and needs no Cloudflare login. The iPhone tests do need the deployed page: Safari only shares files
from an HTTPS address.

## 3. Deploy it (the owner's OK is needed first)

Deployed on 2026-12-25 with the owner's OK, and deleted the same day (step 4). These commands log in to Cloudflare and put the page on the public internet.

```
pnpm --filter @lazylocal/worker exec wrangler login
pnpm --filter @lazylocal/worker exec wrangler deploy --config ../../docs/device-tests/phase0/wrangler.jsonc
```

- It creates one Worker, `lazylocal-phase0`, that only serves static files. No bucket, no secret, no script.
- It uploads everything in `public/`, about 487 MB. Generate the files first, or the page has nothing to share.
- Wrangler prints the address, which ends in `.workers.dev`. Send it to the iPhone with Messages (test 6).
- Anyone with the address can open the page. It holds only synthesized tones, and asks search engines not to list it.
- Do not commit the address: it contains the name of your Cloudflare subdomain.

## 4. Delete it after the tests

Done on 2026-12-25: the address answers 404, and the generated files are gone from the computer that made them.

```
pnpm --filter @lazylocal/worker exec wrangler delete --config ../../docs/device-tests/phase0/wrangler.jsonc
```

Wrangler asks for confirmation, then deletes `lazylocal-phase0`. Open the address again to check that it is gone. The
local files can go too: delete `docs/device-tests/phase0/public/media/`.

## What gets uploaded

Checked on 2026-12-25 with Wrangler 4.177.0, without deploying:

- **Gitignored audio is uploaded.** Wrangler reads the assets folder from disk and skips only what an `.assetsignore`
  file lists. It does not look at `.gitignore`. There is no `.assetsignore` here. Source: Wrangler's own upload code
  (`buildAssetManifest`). `wrangler dev` also served the ignored files.
- **The config and the scripts are not served.** They sit beside `public/`, not in it. `wrangler dev` answered 404 for
  `wrangler.jsonc`, the three `.mjs` files and `README.md`.
- **No file is too big.** Cloudflare's limit is 25 MiB for one static file. The largest file here is 8.4 MB, and
  `verify.mjs` checks the limit.
