# The glass look: plan for an experiment

Written 2026-12-26. **An experiment, not a decision.** The owner has nothing against the current look (a cassette's
paper insert) and wants to see the page in dark frosted glass before choosing. Until they choose, the experiment stays
on its own branch, `main` keeps the current look, and no server is updated.

The model is the glass design of another project of the owner's. The values this page needs are copied below, so that
project is useful to look at but not required.

## What the owner chose

| Topic | Choice |
|---|---|
| Light or dark | Dark only, whatever the phone is set to |
| Colour | Build it once, show it in violet, orange and teal, then the owner picks one |
| How far | New look and new layout. Same words, same order of steps, same behaviour |
| How to judge it | Pictures beside today's page, and a preview that also opens on an iPhone over Wi-Fi |

## The idea

A dark room with one light in it. Two deep pools of one colour glow behind everything, one at the top left and one at
the bottom right. Panels of smoked glass lie over them, with a fine light edge along the top. The colour appears only
where it means something: the main button, the progress bar, the Spotify step, the step numbers and the focus ring,
plus one small dot beside the brand. Everything else is white in three strengths. No pictures, no web fonts, no other
decoration.

## Values

One attribute on `<html>`, `data-hue`, sets the two colours. Changing the look from one to another is that one word.

| `data-hue` | `--accent` | `--blob` (the pools; never text or a fill) |
|---|---|---|
| `violet` (starts as this) | `#a78bfa` | `#5c31ab` |
| `orange` | `#fb923c` | `#7e4002` |
| `teal` | `#2dd4bf` | `#026056` |

| Token | Value | For |
|---|---|---|
| `--base` | `#05060a` | the page behind the pools; also the background colour of `html` and `body` |
| `--glass` | `rgb(14 15 21 / 0.7)` | glass panels |
| `--sheet` | `rgb(8 9 13 / 0.82)` | song lists |
| `--solid-glass`, `--solid-sheet` | `#121319`, `#0a0b0f` | the same surfaces without transparency |
| `--ink`, `--ink-muted`, `--ink-faint` | `#ececf1`, `#b6b7c4`, `#a9aab9` | text, hints, quiet marks |
| `--on-accent` | `#0b0b0f` | text and icons on the accent |
| `--warn` | `#f5b544` | the "could not record it" notice |
| `--line`, `--line-strong` | white at 8.5 % and 17 % | hairlines; edges of quiet buttons |
| `--edge` | white at 9 % | the light along a panel's top: `inset 0 1px 0 0` |
| `--wash` | white at 7.5 % | the fill of quiet buttons on glass and on a sheet |
| `--track` | white at 10 % | the empty part of the progress bar |
| Shadow | `0 18px 48px -18px rgb(0 0 0 / 0.75)` | glass panels |
| Blur | `blur(30px) saturate(1.6)` | glass panels only |
| Corners | 16 px panels, 10 px buttons | |

Each pool is a circle of 78vmax, a `radial-gradient(closest-side, …)` from `--blob` at 80 % to nothing. The first sits
at `top: -34vmax; left: -22vmax`, the second at `right: -30vmax; bottom: -38vmax`. They do not move.

These are starting values, and "What turned out different" below lists what was changed. On a phone the panels cover
most of the glow, so if the result looks like flat grey boxes, lower `--glass` towards 0.55 first. If that is not
enough, put one faint, sharper shape behind the panels (thin rings, like the grooves of a record), so that the frost has
something to blur. Leave the rings out if they look busy.

Type: the system font (`system-ui`) everywhere, in place of the serif headings and the rounded text. Titles are heavy
and tight. Sizes stay in `rem`, as now, so that the page follows the text size set on the iPhone.

## The layout

Three kinds of surface, and never one glass panel inside another:

- **Bare**, straight on the background: the brand, the pack's title, the status line. `--ink` only. The titles of the
  message and guide screens are inside their panels.
- **Glass**, blurred: a panel for the thing to do now. At most three on the screen at once.
- **Sheet**, never blurred: the song lists. A list can be 100 songs long, and blur costs work for every pixel.

| Part of the page | Today | In glass |
|---|---|---|
| Top of the page | Three printed stripes, then the brand | Stripes gone. The brand, small, with a dot in the accent |
| A message (loading, no connection, dead link) | Text on paper | One glass panel with the title, the text and the button |
| Get Spotify ready | A ruled list with serif numbers | One glass panel; the numbers in accent circles; a hairline between the steps |
| Title and status line | Text on paper | Bare, at the top: the status line must stay readable above an open share sheet |
| Progress, four taps, Save to Spotify | A cream card | The main glass panel. The bar and the button in the accent; Spotify's circle is filled with it |
| Next batch | Button first, steps folded away | The same, in the same panel |
| Try the download again, Start over, How to get Spotify ready | Outlined buttons | Quiet buttons with a `--line-strong` edge. These three sit on the bare background, so their fill is `--sheet` |
| Could not record it | A stripe down the left side | A glass panel with a `--warn` edge all round |
| New songs | A ruled list | A heading, then one sheet with a hairline between the songs |
| Already saved | A fold-out with a ruled list | One sheet: its heading is the sheet's first row; hints and songs open below |

Elements may be wrapped or grouped in `index.html`. Ids, texts, the order things are read in, roles, and what
`main.ts`, `delivery.ts` and `api.ts` do all stay as they are.

## What is special about this page

1. **Contrast is calculated, not guessed.** The accessibility tests cannot judge text over a gradient. A new test,
   `apps/web/test/contrast.test.ts`, reads the values from `style.css` and checks the worst case for all three colours:
   both pools stacked, with the surface on top. `saturate(1.6)` counts under glass only, where the filter is: not on
   the bare background, and not under a sheet. It asks for 4.5:1 for text and 3:1 for the focus ring, the progress bar
   and the icon circles. Worked out for this plan: every text colour passes on `--glass` down to 0.55 and on `--sheet`,
   but **on the bare background only `--ink` passes** (muted text falls to 4.0:1 on teal). Violet as text also fails on
   a `--wash` over glass at 0.55 (4.1:1), so quiet buttons have `--ink` text.
2. **iPhone Safari does not tell a page that "Reduce Transparency" is on** (caniuse, 2026-12-26). So the glass itself
   has to be readable for everyone. The solid surfaces are for browsers that do tell, for `prefers-contrast: more`
   (Safari has it since 14.1) and for browsers without blur.
3. **Write the blur twice**, as `-webkit-backdrop-filter` and as `backdrop-filter`: Safari before 18 knows only the
   first.
4. **Safari 26 colours its bars from the page**: from the background of `body`, or of a fixed element at the edge of
   the screen. The pools are in a fixed layer, so that layer has the background colour `--base` too. Whether the bars
   look right is something only an iPhone can show.
5. **The page's security policy stays as it is**: no inline styles, no pictures or fonts from anywhere, `data:` URLs
   included. Everything is CSS, plus the SVG icons already in the page.
6. **Old iPhones still have to show the text** that says to update: use plain colours and gradients, with no nesting,
   `color-mix()` or `@property` that the page needs in order to be readable.
7. **The sizes that were tested still count.** At 375 x 547 px the four taps and the button fit without scrolling;
   at 53 px text on a 320 px screen nothing is cut off; every button is at least 44 px. A panel's padding uses up
   this room.
8. **Nothing fades or slides in.** Text that is half faded in is hard to read and makes the accessibility tests fail
   at random.

## Seeing it: the preview

`pnpm --filter @lazylocal/web look` builds the page and serves it with made-up songs. It lives in `apps/web/preview/`
and is not part of the built page.

- It makes a build of its own, in `node_modules/.cache/`, never in `dist/`. The page accepts only links that start with
  `https://` or an address on the same computer, so a phone's `http://192.168.…` would get "This link is not complete".
  The preview's Vite config therefore replaces `location.origin`, which only `main.ts` uses, and only for that check:
  `define: { 'location.origin': JSON.stringify('https://preview.example') }`. Tried for this plan: the build then
  holds that address. The page's code and the contracts stay as they are, and API requests still go to the preview.
- It serves that build with the same security policy as the Worker, and answers the API itself. It does not run Vite's
  dev server, which would offer the source folder to the whole Wi-Fi.
- It prints two addresses: one for this computer and one for a phone on the same Wi-Fi. Windows may ask once whether to
  allow it.
- The first page lists every situation, each in the three colours: first visit, next batch, coming back, nothing new,
  a long list, a download that failed, saved but not recorded, no connection, a link that was turned off. The list of
  screens in `view.ts` says what there is.
- Over plain `http`, Safari offers neither file sharing nor `crypto.subtle`, and the page would only say "Open this link
  in Safari". So the preview puts a small script of its own in front of the page's: it fakes both, asks "saved or
  cancelled?" in place of the share sheet, and sets `data-hue`. It also sets or clears `lazylocal-guide-seen` each time
  a situation opens, or the guide would show only once for all of them. The page's own code does not know about it.
- The song names are invented. No real link, token, server or song.

## Steps

**Stage 1: build it and show it.** Brief: `docs/briefs/2026-12-26-glass-look.md`.

1. The preview, with the page as it is today. Take the "before" pictures at 390 x 844: first visit, guide, next batch,
   all done with "Already saved" open, notice, message.
2. The values, the background and `contrast.test.ts`.
3. The panels and the layout, screen by screen, with the preview open.
4. The page's tests. `page.test.ts` should pass without a change: if it does not, the behaviour changed.
5. The "after" pictures: every screen in violet, and first visit and all done in orange and teal as well.
6. Reviews, push the branch, CI on the branch. **Stop there. Do not land on `main`.** Show the owner the pictures and
   the preview.

**Stage 2: after the owner has looked.** Three ways it can go:

- **Keep it.** Leave only the chosen colour in, bring `docs/plan.md` and `docs/device-tests/page-checklist.md` in line
  (test 20 compares light and dark), decide whether the preview stays (then list `look` in `AGENTS.md` → Commands), land
  with `ll-land`. Updating the live server needs a separate OK.
- **Change it.** The owner says what; stage 1 goes on, on the same branch.
- **Drop it.** The branch is not landed. A small docs task writes the outcome at the top of this file.

## What turned out different (stage 1, 2026-12-26)

The values above are the plan. `style.css` has these instead. `contrast.test.ts` checks the colours:

- **The owner chose teal** (2026-12-26). Violet, orange and `data-hue` are gone; teal's two colours are in `:root`, and
  the preview opens each situation once.
- **Northern lights** (the owner's choice, 2026-12-26): three long soft bands across the whole screen, teal, blue and
  teal, over the two pools. The first try was thin rings like the grooves of a record, which the owner did not like.
  Light beams, ribbed glass and the pools alone were looked at too.
- `--pool` is 45 % (planned: 80 %), to make room for the bands: brighter bands need weaker pools. The tightest text is
  the one on a button that is switched off, at 4.56:1.
- **The light sits behind the panels, not in the corners.** With the pools in the corners, the main panel lay over the
  black middle of the screen and looked like a grey box. They are now at `top: -18vmax` and `bottom: -24vmax`, and fall
  off in four steps instead of two.
- **Thinner glass.** `--glass` is at 0.45. It lets more of the light through; the plan's lowest was 0.55.
- `--edge` is white at 16 % (planned: 9 %).
- Titles stop growing at 14vw. At the largest text size "Spotify" was cut in two, before this change as well.
- **The pictures come from Edge, the tests from WebKit.** Playwright's WebKit on Windows says that it knows
  `backdrop-filter`, but does not draw the blur (`docs/known-issues.md`).

## What only an iPhone can show

- Whether scrolling a long list stays smooth with the panels blurred.
- What Safari's bars look like over the background, and whether the glow has a hard edge there.
- Whether the glass still looks like glass on a bright screen outdoors, and at the lowest brightness.
- The status line above the real share sheet. The preview cannot show this one: it needs the page on a server.
