# Lazy Local, hosted: the plan

**Status: proposed 2026-12-26, not accepted.** `docs/plan.md` stays the design until the owner accepts this one.
Accepting it lifts three entries of that plan's "Out of scope" list, for the hosted version only: a hosted multi-user
service, accounts, and uploading from a browser.

## What it is

A website where listeners keep the audio files they already have. They sign in, upload songs, get clean titles and
covers, play them in the browser, and save them to Spotify's Local Files on an iPhone with the flow that exists today.
The self-hosted version stays, and shares the code.

## The owner's answers (2026-12-26)

| Question | Answer |
|---|---|
| Who comes first | Listeners who organise their own files. No artists are lined up. |
| Self-hosted version | Stays, next to the hosted one |
| Running costs | Up to $150 a month |
| Income | A one-time $5 that lifts the limits on imports and downloads |
| A song's version, such as V2 | Goes in the album field, not in the title |

## Limits of the product

These are part of the design, not settings.

1. **Songs come from the person's own files, or from a catalogue whose licence allows it.** No import from other sites,
   no scraping, and no ready-made collection of leaked or unreleased songs.
2. **No download from YouTube.** Its terms forbid it. A YouTube link can play in YouTube's own embedded player.
3. **A hosted library is private.** Only its owner can open it. Share links stay in the self-hosted version. Without
   sharing, the service is a personal library and not a file-sharing site.
4. **The $5 pays for the tool:** storage, conversion and delivery. It never buys access to someone else's songs.
5. **An own look and own words.** Other sites are studied for what listeners need, not copied.

## Costs

Prices were read from the providers' pages on 2026-12-26. A song is taken as 3.5 minutes at 320 kbps, about 8.4 MB.

| Part | Price | What it means here |
|---|---|---|
| R2 storage | $0.015 per GB-month, $0.0185 from 2027 | 5 GB (about 600 songs) is $0.09 a month |
| R2 traffic out | Free | Playing and downloading cost almost nothing |
| Workers Paid | $5 a month | Needed for containers |
| D1 | 5 GB included, 10 GB at most per database | Enough for millions of track rows |
| Conversion in a container | about $0.00004 a second (`standard-2`) | about $0.70 per 1,000 songs, if one takes 20 s |

The 20 seconds is a guess until H1 measures it.

**One payment, costs that never end.** Of $5, about $4.25 is left with a merchant of record that charges 5% + 50¢. A
full 5 GB library uses that up in just under four years. 50 GB would use it up in under five months. So the $5 can
lift the count of imports and downloads, but not the storage.

| | Free | $5 once |
|---|---|---|
| Imports | 25 songs in total | No count |
| Downloads to the phone | 25 songs in total | No count, with a fair-use limit against abuse |
| Storage | 250 MB | 5 GB |
| Playing in the browser | Yes | Yes |

$145 a month (the budget without Workers Paid) stores about 7,800 GB: roughly 1,500 full paid libraries, or 31,000
full free ones. More storage can be sold later as a yearly add-on. These numbers are proposals; they live in one
settings file.

## Architecture

```
Browser ── site (static) ── Worker API ──┬── D1: accounts, tracks, playlists, usage, payments
                                         ├── R2: finished MP3s, covers, uploads waiting for conversion
                                         └── Queue ── container with ffmpeg
```

| Part | Choice | Why |
|---|---|---|
| Accounts | Better Auth on D1: e-mail link, and Google | No passwords to keep; it takes a D1 binding directly |
| Records | D1 | The JSON files of the self-hosted version suit one sender, not many users |
| Upload | Through the Worker, 95 MB at most per file | Cloudflare's limit is 100 MB; no separate R2 credentials |
| Conversion | A queue, and a container that runs the CLI's ffmpeg steps | ffmpeg does not run in a Worker |
| Originals | Deleted once the MP3 is checked | About halves the storage or better |
| Payment | A merchant of record | It handles sales tax in each country, which one person should not |
| Phone | The present save flow, 5 songs per batch | Tested on real iPhones |

**Payment provider.** Paddle is a merchant of record, takes 5% + 50¢, and offers other prices for sales under $10.
Stripe has "Managed Payments"; its full fee on $5 was not clear from the page. Lemon Squeezy closes on 2027-03-31.
Stripe lists file-sharing services as restricted, so the provider must approve a description of this product **before**
the payment work starts.

**Shared code.** Moved out of the apps without changing what it does: the title and tag rules, the ffmpeg steps, and
the page's `Delivery` class. New: `apps/hosted` (Worker), `apps/site` (pages), `apps/converter` (container). The present
apps keep working at every step.

**Data (D1).** Better Auth's own tables, plus:

| Table | Holds |
|---|---|
| `tracks` | owner, sha256, title, artist, album, version, track number, length, size, cover, state |
| `playlists`, `playlist_tracks` | name, order |
| `saves` | which track was saved to the phone, and when |
| `usage` | imports, downloads and bytes per account; changed in the same batch as the track |
| `purchases` | provider's id, state; the provider's event id is unique, so a repeated event counts once |

R2 keys start with the account: `users/<userId>/tracks/<sha256>.mp3`. The same song in two accounts is stored twice, on
purpose: nobody can find out what another person has, and deleting an account is simple.

## Clean titles

- Remove emojis, and version marks in brackets at the end: `[V2]`, `(v2)`, `[Version 2]`.
- The version goes to the album: `Album (V2)`, or `V2` when there is no album.
- Keep `feat.`, `Remix`, `Live`, `Demo`, and symbols that are not emojis. If nothing would be left, keep the original.
- Two versions of one song then have the same title. The present rule gives the second file name a ` (2)`.
- Show old and new before anything is written. On the site, every field can be edited by hand.
- **A new title makes a new file with a new hash,** and a recipient would be offered a song they already have. So in
  the CLI, a track that is already in the pack under its old title stays as it is, unless the sender asks.

## Phases

Each has a gate: the next one starts only when it is met.

| Phase | Builds | Done when |
|---|---|---|
| H0: clean titles | The rules above, in the CLI | A folder with messy names arrives clean in Spotify on a phone |
| H1: core | Accounts, upload, conversion, library, limits; invited users only | 5 people import 25 songs each; time and cost per song are measured |
| H2: phone and player | Playlists, player, save flow for a signed-in user | A new user gets from sign-up to a song in Spotify without help |
| H3: launch | Payment, account deletion, terms, privacy, reports, abuse limits, backups, spending alarm | A test purchase and refund work; a lawyer has read the terms |
| H4: discovery | Search over openly licensed music, YouTube's player in playlists | The catalogue's terms allow use in a paid product |

- **H1 is the risky one,** so it starts with a throwaway test: one container, 100 songs, time and cost.
- **H3 needs, even with private libraries:** a registered copyright agent ($6, renewed every three years), a way to
  report, and a rule that closes the accounts of repeat infringers. US law ties the protection for files that users
  store to these.
- **H4 without artists:** Jamendo is one candidate. Its free API was described as non-commercial, by others and not by
  its own terms page. Ask it first. Pages for artists can come later, if artists ask.

## Risks

| Risk | Handling |
|---|---|
| People upload songs they have no rights to | Private libraries, no share links, clear terms, reports, closing accounts |
| Storage grows for years on one payment | The 5 GB limit, originals deleted, a monthly look at cost per account |
| Free accounts made in bulk | A checked e-mail address, limits per address and per network, a cap on new accounts a day |
| A bill nobody expected | At most a few containers at once, a daily cap on conversions, an alarm at $75 and $120 |
| iOS or Spotify changes Local Files | The library and the player are useful without it; retest on each iOS version |
| One person runs it all | Invited users first; no phase starts before the last one's gate |

## Open

1. The owner accepts this plan, and the limits of the free and paid version.
2. The payment provider says yes in writing.
3. Where e-mail is sent from. Not researched.
4. Whether the product's domain can be registered. Not checked.
5. Whether the hosted code lives in this repo, which is meant to become public, or in a private one that uses its
   packages. Proposed: this repo, with all secrets and limits in settings.

## Sources (read 2026-12-26)

- Cloudflare: [R2](https://developers.cloudflare.com/r2/pricing/),
  [D1 prices](https://developers.cloudflare.com/d1/platform/pricing/) and
  [limits](https://developers.cloudflare.com/d1/platform/limits/),
  [Workers prices](https://developers.cloudflare.com/workers/platform/pricing/) and
  [limits](https://developers.cloudflare.com/workers/platform/limits/),
  [Containers](https://developers.cloudflare.com/containers/pricing/).
- Payment: [Stripe](https://stripe.com/pricing) and its
  [restricted businesses](https://stripe.com/legal/restricted-businesses), [Paddle](https://www.paddle.com/pricing),
  [Lemon Squeezy](https://www.lemonsqueezy.com/pricing).
- Law and terms: [17 U.S.C. 512](https://www.law.cornell.edu/uscode/text/17/512),
  [copyright agents](https://www.copyright.gov/dmca-directory/), [YouTube](https://www.youtube.com/t/terms). A summary,
  not legal advice.
- Better Auth with D1 and e-mail links: its documentation, through Context7.
