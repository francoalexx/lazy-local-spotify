# Lazy Local

Share your own audio files privately with someone who only has an iPhone, so the files end up in Spotify's Local Files
on that phone and play offline. You run one command. They tap one link, and a web page hands the new songs to the
iPhone share sheet.

Do they use Apple Music? Then they open the same link [on a computer](#with-apple-music).

It is general-use software that you host yourself, on your own Cloudflare account. It is not a hosted service, and it
is not affiliated with Spotify or Apple.

**Only share files you have the right to share.**

## Status

New, and tried by few people. What has been tested, and what has not:

| Part | Tested | Not tested yet |
|---|---|---|
| Sending, links, the server, the page | Automated tests, from a folder to the saved list, on one computer and with a stand-in for the iPhone's share sheet | |
| `lazylocal setup` | Automated tests with a stand-in for Cloudflare's tool. One real Cloudflare account, which already had R2 and a `workers.dev` name | An account without them, and what `setup` says when Cloudflare refuses something |
| The page on a computer, for Apple Music | Automated tests, and one real download in Edge on Windows, which Windows could unpack, names in other scripts included | Everything after that: adding the songs to Apple Music and getting them on an iPhone. A real Mac. Whether an iPhone can do it without a computer after all: Apple's guides name no way |
| The page on an iPhone | A simpler test page (iPhone 16, iOS 26.3): the share sheet took 5 songs in one go, once. Spotify showed the right titles and covers, and one song was played offline. The first songs had to be imported by hand. Then the real page, by two people with a folder of two songs: it worked from the link to Spotify. Then six songs in two batches, by one of them. Then three songs with the look the page has now, by the same one and by someone new to it, who followed the page with no problem | Many batches in a row, and the edge cases, such as an interrupted download or a full phone |

## What you need

- A computer with Windows, macOS or Linux.
- [Git](https://git-scm.com).
- [Node.js](https://nodejs.org) 24, or at least 22.13, and [pnpm](https://pnpm.io/installation) 12. pnpm downloads the
  version of Node.js the project itself runs on (24) if yours is another one.
- [FFmpeg](https://ffmpeg.org/download.html): both `ffmpeg` and `ffprobe` must work in your terminal. It must be able to
  make MP3s, which the usual downloads can: `ffmpeg -encoders` then lists `libmp3lame`.
- A [Cloudflare account](https://dash.cloudflare.com/sign-up), prepared once in its dashboard:
  - Open **Storage & databases > R2 > Overview** and complete the checkout. R2 is where the songs are stored.
    Cloudflare asks for a payment method, also if you stay within the free amount.
  - Open **Workers & Pages** once. That gives your account its `workers.dev` name, shown as **Your subdomain**. Your
    links will start with `https://lazylocal.<your subdomain>.workers.dev`. If you don't want to share that name, select
    **Change** beside it before you go on.
- For the other person: an iPhone with Spotify. For Apple Music: an iPhone, and a Mac or a Windows PC.

No Cloudflare account yet? [Try it on one computer](#try-the-whole-flow-on-one-computer) first.

### What it costs

Lazy Local is free. Cloudflare's free amounts, as of December 2026:

| | Free | In practice | Above that |
|---|---|---|---|
| Storage (R2) | 10 GB, averaged over the month | About 1,200 songs of 8 MB | Cloudflare bills it |
| Writes and reads in storage (R2) | 1 million and 10 million a month | Each song and each visit takes a few | Cloudflare bills it |
| Requests to your server (Workers) | 100,000 a day | Opening the page takes a handful, each song one | Refused until midnight UTC, on the free plan |
| Download traffic | No charge | | |

Current numbers: [R2](https://developers.cloudflare.com/r2/pricing/),
[Workers](https://developers.cloudflare.com/workers/platform/limits/).

## Set it up

Used Cloudflare before? Check first that you have no bucket called `lazylocal-bucket` and no Worker called `lazylocal`
for something else: `setup` would put songs in that bucket, and could replace that Worker.

```sh
git clone <address of this repository> lazylocal
cd lazylocal
pnpm install
pnpm --filter @lazylocal/worker exec wrangler login
pnpm lazylocal setup
```

The login opens your browser, where you allow access to your account. `setup` builds the page, makes your admin key, and
creates two things in your Cloudflare account: a Worker (the server) called `lazylocal` and a storage bucket called
`lazylocal-bucket`. It prints the server's address and saves it, with the key, in the config file
`.lazylocal/config.json` in your home folder.

Keep that file to yourself, and keep a copy of it in a safe place: whoever has the admin key can change what you
share, and Cloudflare does not show it to you again. On Windows the file is as private as the folder it is in: your
home folder is normally closed to other accounts, so choose such a folder too if you use `--config`. Do not start two
commands at the same moment: both can change this file, and one can undo the other's change. `serve` can stay running
once it has printed its address.

If `setup` stops, it says what to do. It is safe to run again.

## Send songs

Put the songs in a folder and send it. A path with spaces needs quotes:

```sh
pnpm lazylocal send "path/to/the folder"
```

It takes `.mp3`, `.m4a`, `.wav`, `.flac` and `.mp4` files, turns them into tagged MP3s and uploads them. Your own files
are never changed. Titles and artists come from the files' own tags, or else from a name such as `Artist - Title.wav`.
Covers come from the file, or else from a `cover.jpg` in the folder.

The first time, it prints a **share link**. It is shown only once: send it to the other person, for example with
Messages. Whoever has the link can download the songs.

Added songs to the folder? Run the same command again. It uploads only what is new, and the same link shows the new
songs. Songs you take out of the folder also leave the page, but not the other person's phone, and their files stay in
your storage. An empty folder is not sent: to stop sharing everything in it, stop its [links](#links).

Leave the folder where it is: at another path, it counts as a new folder with a new link.

## On the iPhone

This is what the other person does. The page explains it too.

1. Open the link in Safari. If another app opens it, copy the link and paste it into Safari.
2. The first time, the page shows **Get Spotify ready**. In Spotify, open **Settings and privacy > Apps and devices**
   and turn on **Local audio files**. In the Files app, check that **On My iPhone** has a folder called **Spotify**. If
   it does not, open **Your Library > Local Files** in Spotify, or restart the phone. Then tap **Continue**.
3. Wait until the songs are ready, then tap **Save to Spotify**.
4. Choose **Save to Files**, then **On My iPhone**, then **Spotify**, and tap **Save**. If **On My iPhone** is not
   there, tap the arrow at the top left first. The page shows these steps until the first save. The next time, the
   iPhone usually opens the same folder: check that it says **Spotify** before you tap **Save**. Songs come five at a
   time, so repeat this until the page says that everything is done.
5. In Spotify, open **Your Library > Local Files**.

## With Apple Music

Apple's guides add your own files to Apple Music on a computer, and name no way on the iPhone itself. You send the
songs in the same way, with the same link. The other person opens that link on a Mac or a Windows PC, and the page
shows them these steps:

1. Click **Download the songs**. All new songs come in one ZIP file (above 1 GB, in more than one).
2. Unpack it, and keep the folder: depending on its settings, Apple Music plays the songs from there.
3. Add the folder to Apple Music. On Windows: the **Sidebar Actions** button **> Library > Add Folder to Library**. On
   a Mac: **File > Import** or **File > Add To Library**.
4. Get the songs on the iPhone:
   - With an Apple Music or iTunes Match subscription: turn on **Sync Library** in Apple Music on the computer and in
     the iPhone's settings for Music, with the same Apple Account.
   - Without one: leave Sync Library off, connect the iPhone with a cable, and sync music with the **Apple Devices** app
     (Windows) or the **Finder** (Mac). If it asks to erase and sync, stop there to keep the music that is on the
     iPhone now: it would be replaced.

When you add songs later, the same link offers only the new ones. The page counts a song as saved once the browser got
the file. Lost it? Open **Already saved** and click **Download all again**. Give someone who uses both Spotify and Apple
Music a [link](#links) for each: every link has its own list of what is saved.

## Links

Give each person their own link, so that you can stop one without the others. This makes another link, with a name for
your own list:

```sh
pnpm lazylocal link "path/to/the folder" --label "Second phone"
```

With `--days 30`, it stops working after 30 days. To list the links with their ids, and to stop one:

```sh
pnpm lazylocal links "path/to/the folder"
pnpm lazylocal revoke "path/to/the folder" lk_1
```

A link that was stopped shows a message and no songs. Songs that were already saved stay on the phone.

`pnpm lazylocal --help` lists every command and setting. It calls a folder that you share a **pack**.

## Update

```sh
git pull
pnpm install
pnpm lazylocal setup
```

This keeps your key, your songs and your links.

## Remove everything

1. Delete the server, `lazylocal`. All links stop working. Wrangler asks you to confirm:

   ```sh
   pnpm --filter @lazylocal/worker exec wrangler delete
   ```

2. Delete the songs: in Cloudflare's dashboard, open **Storage & databases > R2 > Overview**, select
   `lazylocal-bucket`, and open **Settings**. Under **Empty Bucket**, select **Empty**, and delete the bucket when that
   has finished. This deletes everything in it, so look first if you had a bucket with that name before.
3. Not using R2 for anything else? You can cancel it in the dashboard, under **Billing > Subscriptions**.
4. Log Wrangler out, unless you use it for other projects:

   ```sh
   pnpm --filter @lazylocal/worker exec wrangler logout
   ```

5. Delete the folder `.lazylocal` in your home folder (the config file, the key and the converted songs) and the
   folder you cloned.

Songs on the other person's phone stay there. They can delete them in the Files app.

## Try the whole flow on one computer

No Cloudflare account is needed. A phone cannot reach this server: that takes a deployment.

```sh
git clone <address of this repository> lazylocal
cd lazylocal
pnpm install
pnpm --filter @lazylocal/web build
pnpm lazylocal serve --config ../lazylocal-try/config.json
```

The last command is the server: leave it running. `serve` prints its address and the config file it made. Open that file
in a text editor and replace the `null` after `"server"` with the address, in quotes:

```json
"server": "http://127.0.0.1:8787",
```

Then, in a second terminal in the same folder:

```sh
pnpm lazylocal send "path/to/the folder" --config ../lazylocal-try/config.json
```

It prints a share link. Open it in a browser on this computer. On Windows and on a Mac you see the page [for Apple
Music](#with-apple-music). On Linux it may say "Open this link in Safari", and that is as far as it goes there. The
commands under [Links](#links) work too, with the same `--config` at the end.

To clean up, stop the server with Ctrl+C and delete the folder `lazylocal-try`, beside the folder you cloned.

## Working on it

The tests need a browser, once. Then `pnpm check` runs lint, typecheck and tests:

```sh
pnpm --filter @lazylocal/web exec playwright install webkit
pnpm check
```

The design is in [docs/plan.md](docs/plan.md), the rules for contributors and coding agents in [AGENTS.md](AGENTS.md).

## Licence

[MIT](LICENSE)
