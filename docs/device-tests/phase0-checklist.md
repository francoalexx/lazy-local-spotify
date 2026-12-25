# Phase 0 checklist: share-sheet tests on a real iPhone

The page and how to deploy it: [`phase0/README.md`](phase0/README.md). The reasons behind the tests: `docs/plan.md` →
Phase 0. This file becomes public, so leave out names, the page's address and anything else personal.

All sizes were measured on the generated files. 1 MB = 1,000,000 bytes.

## Status

Done on 2026-12-25, in one session. The page outcomes come from the log at the end; everything about Files and Spotify
is what the owner saw and reported afterwards. "Not noted" means it was not written down, "not run" that the log shows
no attempt.

**Main finding besides the gate:** the first files were not saved into the Spotify folder. They reached Spotify when the
owner imported them by hand through its Local Files playlist. A later download, saved straight into
On My iPhone > Spotify, appeared in Local Files without importing. That download is not in the log below, and how many
files it had was not noted.

## Device

| | |
|---|---|
| Date | 2026-12-25 |
| iPhone model | iPhone 16 |
| iOS version (Settings > General > About) | 26.3 |
| Spotify version (bottom of Spotify's settings) | not noted |
| Spotify plan (Free or Premium) | Premium |
| Free storage before the tests | not noted |

## Before you start

- [ ] At least 2 GB is free on the iPhone, and it is on Wi-Fi.
- [ ] In Spotify: Settings and privacy > Apps and devices > Local audio files is on.
- [ ] In Files: On My iPhone > Spotify exists. If not, open Local Files in Spotify or restart the phone.
- [ ] Real music already in that folder is copied somewhere else. You will be deleting test files there.

How the page works:

- **Prepare** downloads a batch. **Share** at the bottom opens the share sheet. Keep the screen on while it downloads.
- "Save" below means: Share > **Save to Files** > On My iPhone > Spotify > Save.
- **COMPLETED** only means that iOS reported success. Always count the files in the Spotify folder.
- **ABORTED** normally means the share sheet was closed. If you did not close it, write that down: iOS may have had
  nowhere to share to.
- If the page reloads by itself, the log survives. Its last lines before the new "PAGE OPENED" show how far it got.
- To delete test files: Files > On My iPhone > Spotify, select only files that start with `Lazy Local Test`, delete.
  They keep using storage in Recently Deleted. There, again select only those files and delete them. **Never use
  Delete All**: Recently Deleted can hold your own files, also from iCloud Drive, and that cannot be undone.

Do the tests in the order below. Test 6 comes first because it is how you open the page.

## Test 6: open the link from Messages

1. Send the page's address to the iPhone with Messages and tap it.
2. Look at "This phone" on the page.
3. Optional: do the same from another chat app.
4. For every other test, use Safari itself. If the page opened inside another app or another browser, open the address
   in Safari, and check there that "canShare, 1 MP3" says yes.

| Opened from | Opens in (Safari or inside the app) | canShare, 1 MP3 | canShare, 50 MP3s | "Open in Safari" message shown? |
|---|---|---|---|---|
| Not noted | Safari, going by the browser name in the log | yes | yes | not noted |
| Other app | not run | | | |

## Test 1: one file, played offline

1. Choose Small. Tap Prepare 1, then Share 1 file, and save it.
2. In Files, check that `Lazy Local Test - Small 01.mp3` is in the Spotify folder.
3. In Spotify, open Your Library > Local Files and look for "Small 01".
4. Turn on airplane mode, also turn Wi-Fi off, and play it. You should hear a steady low tone for 25 seconds.
5. Turn airplane mode off, turn Wi-Fi back on, and check that it is connected. Test 2 downloads about 700 MB.

| Question | Result |
|---|---|
| Page outcome (COMPLETED, ABORTED or FAILED, with the message) | not run with the Small file; see the realistic 5 in test 2 |
| File is in the Spotify folder? | not at first, imported by hand; later download: yes |
| Spotify lists it? After how long, and did Spotify need a restart? | yes, no restart; how long was not noted |
| Plays in airplane mode? | yes, one song tried |

## Test 3: does Files reopen at the Spotify folder?

Do this right after test 1.

1. Tap Share 1 file again and choose Save to Files. Before tapping anything else, note which folder is open.
2. Cancel. Note what the page says.
3. Close Safari fully, open the page again, prepare 1 file, share it, and note the folder again.

| Question | Result |
|---|---|
| Folder shown the second time | reopened by itself, per the owner; the first saves went elsewhere, so which folder is unclear |
| Folder shown after closing Safari | not noted |
| Page outcome after cancelling | not run |

## Test 2: where do batches break?

The two sizes separate "too many files" from "too many megabytes": 50 small files are close in size to 5 realistic ones.

For each row:

1. Delete the test files from the Spotify folder. Batches reuse the same names.
2. Choose the size, tap Prepare, wait until the Share button can be tapped, then tap it and save. Tap it also when the
   page says that canShare is "no": the error is a result.
3. Note the page's outcome and count the files in the folder.
4. If it failed, note the last step that worked: downloading, "ready", share sheet opened, or saving. Check the free
   storage. Then close the tab, open the page in a new one and try that batch once more.

| Files | Size of each | Total | Page outcome | Files in the folder | Last step that worked, and notes |
|---|---|---|---|---|---|
| 5 | Small | 5.0 MB | not run | | |
| 20 | Small | 20.1 MB | not run | | |
| 50 | Small | 50.4 MB | not run | | |
| 1 | Realistic | 8.4 MB | not shared | | Ready in 1.3 s |
| 5 | Realistic | 42.0 MB | COMPLETED, once | 5, per the owner; imported by hand | Ready in 5.1 s; 21.5 s from tap to done |
| 20 | Realistic | 168.2 MB | not run | | |
| 50 | Realistic | 420.5 MB | not run | | |

Repeat the largest batch that worked, to be sure.

| Question | Result |
|---|---|
| Largest batch that worked twice (files and MB) | none shown twice; 5 files, 42.0 MB worked once |
| Does Spotify list every file of that batch? | yes, after the import by hand |
| Does "Large 01" play to the end (3:30)? | not noted |

Delete the test files from the Spotify folder before going on.

## Test 4: the same filename twice

Both files are called `Lazy Local Test - Same Name.mp3`.

| | Title in Spotify | Sound | Cover |
|---|---|---|---|
| A | Same Name A low steady | low, steady tone | orange, 1 bar |
| B | Same Name B high pulsing | high, pulsing tone | black, 5 bars |

1. Prepare A, share it and save it. Check in Spotify that A is listed.
2. Prepare B, share it and save it in the same folder. Note exactly what iOS asks. If it offers a choice, pick
   Keep Both.
3. Look at the folder in Files, then at Spotify.
4. If iOS offered Replace: delete both files and repeat, this time picking Replace.

| Question | Result |
|---|---|
| What iOS asked, word for word (or "nothing") | from memory: replace, keep both or cancel |
| Filenames in the folder afterwards | not noted |
| Titles Spotify lists, and what each one sounds like | after Keep Both: both listed; the sound was not noted |
| After Replace: which one plays, A or B? Which title and cover does Spotify show? | not run |

## Test 5: ID3 version and cover art size

1. Prepare all four, share them and save them. If that fails, use the four "Only..." buttons, one at a time.
2. In Files, check that all four are in the Spotify folder.
3. In Spotify, compare each title, artist ("Lazy Local Test") and cover with the page. Look at the list and at the
   full-screen player.

| Title | Expected cover | Listed? | Title and artist right? | Cover in the list? | Cover in the player? |
|---|---|---|---|---|---|
| ID3v2.3 Art 300 | red, 1 bar | yes | title yes, artist not noted | right; list or player not noted | see left |
| ID3v2.3 Art 600 | green, 2 bars | yes | title yes, artist not noted | right; list or player not noted | see left |
| ID3v2.4 Art 300 | blue, 3 bars | yes | title yes, artist not noted | right; list or player not noted | see left |
| ID3v2.4 Art 600 | purple, 4 bars | yes | title yes, artist not noted | right; list or player not noted | see left |

The owner reported all four titles and covers as correct, without separate answers for the artist, the list and the
player.

If a cover is wrong, write down which one it shows: a cover from another test file means Spotify mixed them up, not
that it refused this one.

## Test 7: zip fallback

1. Tap Download the zip (5 MP3s, 5.1 MB) and allow the download.
2. In Files, find `lazy-local-test.zip` (usually in Downloads) and move it to On My iPhone > Spotify.
3. Tap it to unzip it. Note whether the MP3s land in a new subfolder.
4. If they do, check whether Spotify lists "Zip 01" to "Zip 05" while they are still in the subfolder.
5. Move the MP3s into the Spotify folder itself and check Spotify again.

| Question | Result |
|---|---|
| Where Safari put the zip | Downloads; Safari offered no choice of folder |
| Unzipped into a subfolder? | not noted |
| Spotify lists files that are in a subfolder? | not noted |
| Spotify lists all five after moving them? | not moved: imported by hand through Local Files, which worked |
| How many taps, and would the recipient manage it? | not noted |

## Gate decision

A suggested rule: take the largest batch of realistic files that worked twice with every file in the folder. Write down
both its file count and its megabytes: together they are what was shown to work. A larger batch that failed does not say
why (download, Safari's memory, storage or the share sheet), so call the cause unknown unless the log shows it. If even
5 realistic files fail, look at 1 realistic file and at the small batches before choosing the zip.

| Decision | Choice |
|---|---|
| Share sheet or zip fallback | share sheet |
| Batch size (files) | 5 |
| Megabytes in that batch | 42.0 |
| Why larger batches failed, if known | 20 and 50 were not tried, so the limit is unknown |
| ID3 version (2.3 is the plan's starting rule) | 2.3 (2.4 worked too) |
| Cover art size (600 is the plan's starting rule) | 600 (300 worked too) |
| Changes needed in `docs/plan.md` | results filled in; no design change |

The suggested rule asked for the batch to work twice. The log shows it once. 5 was chosen anyway: it is the smallest
batch in the plan and the size the page already uses.

## Afterwards

- [x] The log is copied below.
- [ ] The test files are deleted from the Spotify folder and from Recently Deleted.
- [x] The deployed page is deleted ([`phase0/README.md`](phase0/README.md), step 4).

## Log

Tap Copy log on the page and paste it here.

```text
[14:09:54] PAGE OPENED 2026-12-25
[14:09:54]   Secure page (HTTPS): yes
[14:09:54]   navigator.share: available
[14:09:54]   canShare, 1 MP3: yes
[14:09:54]   canShare, 50 MP3s: yes
[14:09:54]   canShare, 1 zip: yes
[14:09:54]   User agent: Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.3 Mobile/15E148 Safari/604.1
[14:10:22] PREPARE Batch, large: 1 file, 8.4 MB
[14:10:23]   ready in 1.3 s. canShare: yes
[14:10:25] PREPARE Batch, large: 5 files, 42.0 MB
[14:10:30]   ready in 5.1 s. canShare: yes
[14:10:35] SHARE Batch, large: 5 files, 42.0 MB
[14:10:57]   COMPLETED, 21.5 s after the tap (Batch, large: 5 files, 42.0 MB)
[14:11:03] PREPARE Same name A: 1 file, 1.0 MB
[14:11:03]   ready in 0.9 s. canShare: yes
[14:11:05] SHARE Same name A: 1 file, 1.0 MB
[14:11:09]   COMPLETED, 4.6 s after the tap (Same name A: 1 file, 1.0 MB)
[14:11:11] PREPARE Same name B: 1 file, 1.0 MB
[14:11:14]   ready in 2.2 s. canShare: yes
[14:11:14] SHARE Same name B: 1 file, 1.0 MB
[14:11:23]   COMPLETED, 8.9 s after the tap (Same name B: 1 file, 1.0 MB)
[14:11:31] PREPARE Tags and art: 4 files, 4.0 MB
[14:11:33]   ready in 2.5 s. canShare: yes
[14:11:34] SHARE Tags and art: 4 files, 4.0 MB
[14:11:37]   COMPLETED, 3.6 s after the tap (Tags and art: 4 files, 4.0 MB)
[14:11:41] ZIP link tapped, 5.1 MB
```
