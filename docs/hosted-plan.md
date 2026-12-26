# Lazy Local, hosted: the plan

**Status: direction accepted by the owner on 2026-12-26.** The points under "Open" are not settled. This file is the
design of the hosted version. `docs/plan.md` stays the design of the self-hosted one, and its "Out of scope" list
stays in force there. Nothing here is built yet.

## What it is

A music site with two sides, and one account for both:

- **Public side.** Artists and producers upload songs they made or have permission to share: demos, other versions,
  loose tracks that are on no streaming service. Each has a page. Listeners play the songs, follow, and make playlists.
- **Private side.** Anyone can upload audio files they already have. They get clean titles and covers, and only their
  owner can see, play or download them.

From both sides, a song goes to Spotify's Local Files on an iPhone with the save flow that exists today. That, and
files that arrive with clean names, is what sets it apart from other upload sites. The self-hosted version stays, and
shares the code.

For an artist: "Put your unreleased song in your fans' Spotify, without officially releasing it."

## The owner's answers (2026-12-26)

| Question | Answer |
|---|---|
| The model | Uploaders build the public catalogue, as on SoundCloud |
| Who comes first | Listeners who organise their own files. No artists are lined up yet. |
| Self-hosted version | Stays, next to the hosted one |
| Running costs | Up to $150 a month |
| Income | A one-time $5 that lifts the limits on imports and downloads |
| A song's version, such as V2 | Goes in the album field, not in the title |

## Limits of the product

These are part of the design, not settings.

1. **A public song is there because its uploader made it or has permission to share it.** Nobody running the site adds
   songs without that permission: no import from other sites, no scraping, no collection of leaks.
2. **What the site says about itself is true.** It is not presented as user-uploaded if it is not, and it is not
   promoted as a place to find leaks.
3. **A file is private until its owner publishes it.** Publishing is its own step. Nobody else can play or download a
   private file, and there are no share links to one.
4. **No download from YouTube.** Its terms forbid it. A YouTube link can play in YouTube's own embedded player.
5. **The $5 pays for the tool:** storage, conversion and delivery. It is not a price for anyone's songs.
6. **An own look and own words.** Other sites are studied for what listeners need, not copied.

## The public side

**Publishing a song.** The uploader picks one of their files and then:

1. says that they made it or have permission from everyone who owns a part of it, samples and beats included. The
   text they agreed to and the time are stored;
2. fills in title, artist, version and era. They are separate fields, so the file always has a clean title;
3. chooses whether listeners can download it, or only play it.

They can take it back at any time. Copies already saved to a phone cannot be called back, and the site says so before
publishing.

**Artist page.** Songs by era, with the versions of one song together. A page in the name of a known artist needs
proof, such as a message from that artist's official account.

**Profiles and playlists.** Private until the person makes them public. Importing someone's playlist copies the list:

| Song in the playlist | What the importer gets |
|---|---|
| Public | The song, to play, and to save if its uploader allows downloads |
| Someone's private file | The name only. It is matched with the importer's own files, if they have it. |
| Taken down or taken back | The name, marked as not available |

Songs whose owner keeps them private show their names in a public playlist only. The site never says where to find a
missing song.

**Keeping it honest.**

- **Reports and takedowns.** A report button on every song, a copyright form, a counter-notice, and a record of each.
  A song named in a valid notice goes offline quickly.
- **Repeat infringers lose their account.** Proposed: at the third valid notice, sooner for an obvious case.
- **A new uploader's first songs are checked** by hand before they are public, and so is anything with a known artist's
  name on it. What the site clearly should not have does not wait for a notice.
- **Automatic matching** against released music, if a service fits the budget. It will miss songs that were never
  released, so it does not replace the points above.
- Blocking, reporting of profiles, and rules for names and texts.

**Finding the first artists.** One small scene the owner already listens to: write to 20 or 30 smaller artists and offer
free pages. Ten artists with five songs each are enough to test it. This can start while H1 is being built.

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
| Publishing own songs | 1 GB, outside the limits above | The same |

$145 a month (the budget without Workers Paid) stores about 7,800 GB: roughly 1,500 full paid libraries, or 31,000
full free ones, or 7,800 full artist pages. A public song is stored once, however many libraries it is in. More storage
can be sold later as a yearly add-on. These numbers are proposals; they live in one settings file.

## Architecture

```
Browser ── site (static) ── Worker API ──┬── D1: accounts, songs, playlists, reports, payments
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
| `tracks` | owner, sha256, title, artist, album, version, era, track number, length, size, cover, state |
| `publications` | track, the statement agreed to and when, downloads allowed or not, state: waiting, public, taken back, taken down |
| `library_items` | someone else's public song in a person's library: a reference, not a copy |
| `profiles`, `follows`, `blocks` | name, page, public or not |
| `playlists`, `playlist_items` | name, order, public or not; an item is a track, or only a name |
| `reports`, `notices`, `strikes` | what was reported, by whom, what was done and when |
| `saves` | which track was saved to the phone, and when |
| `usage` | imports, downloads and bytes per account; changed in the same batch as the track |
| `purchases` | provider's id, state; the provider's event id is unique, so a repeated event counts once |

R2 keys start with the account: `users/<userId>/tracks/<sha256>.mp3`. The same song in two accounts is stored twice, on
purpose: nobody can find out what another person has, and deleting an account is simple.

Every request for audio is checked in the Worker: the person owns the track, or its publication is public. A download
also needs the uploader's yes. Taking a song down is one change in `publications`, and it works at once for everyone.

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
| H1: core | Accounts, upload, conversion, private library, limits; invited users only | 5 people import 25 songs each; time and cost per song are measured |
| H2: phone and player | Playlists, player, save flow for a signed-in user | A new user gets from sign-up to a song in Spotify without help |
| H3: artists | Artist pages, publishing, reports, takedowns, strikes; invited artists only | 10 artists have 5 songs each; a test notice takes a song offline everywhere |
| H4: launch | Public profiles, following, playlist import, search, payment, account deletion, abuse limits, backups, spending alarm | A test purchase and refund work; open sign-up |

- **H1 is the risky one to build,** so it starts with a throwaway test: one container, 100 songs, time and cost.
- **Before the first public song (H3):** a registered copyright agent ($6, renewed every three years), working
  takedowns, the rule for repeat infringers, and terms and a privacy page that a lawyer has read. US law ties the
  protection for files that users store to several of these. That protection covers what users choose to upload. It
  probably does not cover songs that the site's owner adds.
- **H0 to H2 are useful with no artists at all.** If H3 does not find its ten, H4 can open with the private side only.
- **Later, not planned:** comments, messages, paying artists, openly licensed music from other catalogues, YouTube's
  player in playlists.

## Risks

| Risk | Handling |
|---|---|
| Someone publishes a song they have no rights to | The statement, checks of first uploads, reports, quick takedowns, closing accounts |
| The public side fills with leaks anyway | Stop new publishing until it is clean: one switch in the settings |
| No artists come | The private side works without them; ask 20 or 30 before H3 is built |
| Checking uploads takes too much of one person's time | Invited artists first, a daily cap on new publications |
| Storage grows for years on one payment | The 5 GB limit, originals deleted, a monthly look at cost per account |
| Free accounts made in bulk | A checked e-mail address, limits per address and per network, a cap on new accounts a day |
| A bill nobody expected | At most a few containers at once, a daily cap on conversions, an alarm at $75 and $120 |
| iOS or Spotify changes Local Files | The library and the player are useful without it; retest on each iOS version |
| One person runs it all | Invited users first; no phase starts before the last one's gate |

## Open

1. The numbers: the limits of the free and the paid version, 1 GB for an artist, three notices.
2. Whether saving a public song counts towards the free 25 downloads. Proposed: yes. Artists must be told plainly that
   the site charges listeners $5 and pays artists nothing.
3. Questions for the lawyer: whether the $5 weakens the protection for users' uploads, how checking uploads by hand
   affects it, and the licence that uploaders give the site.
4. The payment provider says yes in writing, with the public side in the description.
5. A service that matches uploads against released music, and its price. Not researched.
6. Where e-mail is sent from. Not researched.
7. Whether the product's domain can be registered. Not checked.
8. Whether the hosted code lives in this repo, which is meant to become public, or in a private one that uses its
   packages. Proposed: this repo, with all secrets and limits in settings.
9. Which music scene to start with.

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
