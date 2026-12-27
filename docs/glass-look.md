# The glass look of the page

Planned and built on 2026-12-26 as an experiment beside the look the page had before, a cassette's paper insert. The
owner looked at both and chose this one the same day. The values are in `apps/web/src/style.css`; this file says what
they are for and what to keep in mind when changing them. Briefs: `2026-12-26-glass-plan`, `2026-12-26-glass-look`.

## What the owner chose

| Topic | Choice |
|---|---|
| Light or dark | Dark only, whatever the phone is set to |
| Colour | Teal. Violet and orange were built too |
| Behind the glass | Northern lights. Thin rings, light beams, ribbed glass and the pools alone were looked at too |
| How far | New look and new layout. Same words, same order of steps, same behaviour |

## The idea

A dark room with northern lights behind smoked glass. Three long soft bands, teal, blue and teal, lie over two pools of
deep teal. In front of them are panels of glass with a fine light edge along the top. The accent appears only where it
means something: the main button, the progress bar, the Spotify step, the step numbers and the focus ring, plus one
small dot beside the brand. Everything else is white in three strengths. No pictures, no web fonts, no movement.

## Values

| Token | Value | For |
|---|---|---|
| `--base` | `#05060a` | the page behind the light; also the background colour of `html` and `body` |
| `--accent` | `#2dd4bf` | what means something, as listed above |
| `--blob`, `--pool` | `#026056`, 45 % | the pools and how strong they are in the middle; never text or a fill |
| `--band`, `--band-cool` | `rgb(45 212 191 / 0.2)`, `rgb(56 160 220 / 0.26)` | the bands at their brightest |
| `--glass` | `rgb(14 15 21 / 0.45)` | glass panels |
| `--sheet` | `rgb(8 9 13 / 0.82)` | song lists |
| `--solid-glass`, `--solid-sheet` | `#121319`, `#0a0b0f` | the same surfaces without transparency |
| `--ink`, `--ink-muted`, `--ink-faint` | `#ececf1`, `#b6b7c4`, `#a9aab9` | text, hints, quiet marks |
| `--on-accent` | `#0b0b0f` | text and icons on the accent |
| `--warn` | `#f5b544` | the "could not record it" notice |
| `--line`, `--line-strong` | white at 8.5 % and 17 % | hairlines; edges of quiet buttons |
| `--edge` | white at 16 % | the light along a panel's top: `inset 0 1px 0 0` |
| `--wash` | white at 7.5 % | the fill of quiet buttons on glass and on a sheet |
| `--track` | white at 10 % | the empty part of the progress bar |
| Shadow | `0 18px 48px -18px rgb(0 0 0 / 0.75)` | glass panels |
| Blur | `blur(30px) saturate(1.6)` | glass panels only |
| Corners | 16 px panels, 10 px buttons | |

The pools are circles of 78vmax that fall off in four steps. They sit **behind the panels**, not in the corners: from
the corners, the main panel lay over the black middle of the screen and looked like a grey box.

The light and the text pull against each other. Brighter bands need weaker pools or darker glass, and the tightest text
today is the one on a button that is switched off, at 4.56:1. Change a value, then run `contrast.test.ts`.

Type: the system font (`system-ui`) everywhere. Titles are heavy and tight. Sizes are in `rem`, so that the page follows
the text size set on the iPhone; titles stop growing at 14vw, or "Spotify" would be cut in two at the largest size.

## The layout

Three kinds of surface, and never one glass panel inside another:

- **Bare**, straight on the background: the brand, the pack's title, the status line. `--ink` only. The titles of the
  message and guide screens are inside their panels.
- **Glass**, blurred: a panel for the thing to do now. At most three on the screen at once.
- **Sheet**, never blurred: the song lists. A list can be 100 songs long, and blur costs work for every pixel.

| Part of the page | Before | In glass |
|---|---|---|
| Top of the page | Three printed stripes, then the brand | Stripes gone. The brand, small, with a dot in the accent |
| A message (loading, no connection, dead link) | Text on paper | One glass panel with the title, the text and the button |
| Get Spotify ready | A ruled list with serif numbers | One glass panel; the numbers in accent circles; a hairline between the steps |
| Title and status line | Text on paper | Bare, at the top: the status line must stay readable above an open share sheet |
| Progress, four taps, Save to Spotify | A cream card | The main glass panel. The bar and the button in the accent; Spotify's circle is filled with it |
| Next batch | Button first, steps folded away | The same, in the same panel |
| Try the download again, Start over, How to get Spotify ready | Outlined buttons | Quiet buttons with a `--line-strong` edge. These three sit on the bare background, so their fill is `--sheet` |
| Could not record it | A stripe down the left side | A glass panel with a `--warn` edge all round |
| Add them to Apple Music (only on a computer, since 2026-12-27) | Not there | A glass panel with the guide's steps |
| New songs | A ruled list | A heading, then one sheet with a hairline between the songs |
| Already saved | A fold-out with a ruled list | One sheet: its heading is the sheet's first row; hints and songs open below |

The change touched only classes in `index.html`. Ids, texts, roles, the order things are read in and the scripts stayed
as they were.

## What is special about this page

1. **Contrast is calculated, not guessed.** The accessibility tests cannot judge text over a gradient.
   `apps/web/test/contrast.test.ts` reads the values from `style.css` and checks the worst case: both pools stacked, a
   band at its brightest over them, and the surface on top. `saturate(1.6)` counts under glass only, where the filter
   is: not on the bare background, and not under a sheet. It asks for 4.5:1 for text and 3:1 for the focus ring, the
   progress bar and the icon circles. **On the bare background only `--ink` passes as text.**
2. **iPhone Safari does not tell a page that "Reduce Transparency" is on** (caniuse, 2026-12-26). So the glass itself
   has to be readable for everyone. The solid surfaces are for browsers that do tell, for `prefers-contrast: more`
   (Safari has it since 14.1) and for browsers without blur.
3. **Write the blur twice**, as `-webkit-backdrop-filter` and as `backdrop-filter`: Safari before 18 knows only the
   first.
4. **Safari 26 colours its bars from the page**: from the background of `body`, or of a fixed element at the edge of
   the screen. The light is in a fixed layer, so that layer has the background colour `--base` too. Whether the bars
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
  `define: { 'location.origin': JSON.stringify('https://preview.example') }`. The page's code and the contracts stay as
  they are, and API requests still go to the preview.
- It serves that build with the same security policy as the Worker, and answers the API itself. It does not run Vite's
  dev server, which would offer the source folder to the whole Wi-Fi.
- It prints two addresses: one for this computer and one for a phone on the same Wi-Fi. Windows may ask once whether to
  allow it.
- The first page lists every situation: first visit, next batch, coming back, nothing new, a long list, a download that
  failed, saved but not recorded, no connection, a link that was turned off and more. The list is `SITUATIONS` in
  `apps/web/preview/situations.ts`.
- Over plain `http`, Safari offers neither file sharing nor `crypto.subtle`, and the page would only say "Open this link
  in Safari". So the preview puts a small script of its own in front of the page's: it fakes both, and asks "saved or
  cancelled?" in place of the share sheet. It also sets or clears `lazylocal-guide-seen` each time a situation opens,
  or the guide would show only once for all of them. The page's own code does not know about it.
- The song names are invented. No real link, token, server or song.
- To take pictures of the page, use Edge or Chrome: Playwright's WebKit on Windows does not draw the blur
  (`docs/known-issues.md`).

## What only an iPhone can show

On 2026-12-26 the owner tried the page on an iPhone and said that it all works, without details for each point:
`docs/device-tests/page-checklist.md` → The glass look. Look at these again after a change to the light or the glass:

- Whether scrolling a long list stays smooth with the panels blurred.
- What Safari's bars look like over the background, and whether the glow has a hard edge there.
- Whether the glass still looks like glass on a bright screen outdoors, and at the lowest brightness.
- The status line above the real share sheet. The preview cannot show this one: it needs the page on a server.
