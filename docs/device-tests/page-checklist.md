# Page checklist: what only a real iPhone can show

For the real page, after `lazylocal setup` and `lazylocal send`. The tests on the throwaway page are done:
[`phase0-checklist.md`](phase0-checklist.md). This file becomes public: leave out names, the page's address and
anything else personal.

Make a folder of at least 11 songs, so three batches, **whose names are not on the phone yet**. If one of them is,
**Replace** in test 12 would overwrite the person's own file. "Save" means: **Save to Spotify** > **Save to Files** >
On My iPhone > Spotify > Save. Write what you saw, also when it was what you expected. "Not run" is a good answer.

Every link keeps its own list of what is saved, so a new link offers every song again. Make them on the computer:

```sh
pnpm lazylocal link <folder> --label "test A"    # prints the link and its id (lk_…)
pnpm lazylocal revoke <folder> <link id>
```

Open such a link and leave the songs unsaved, unless a test says to save them.

## Status

First run on 2026-12-26, with a folder of two songs, so one batch. What the phone showed is what the owner reported
afterwards. "Not noted" means it was not written down. A second person did the same with a link of their own. Empty
rows have no recorded result. That run used the page from before it showed the way to the folder (tests 22 to 27).

Second run, later on 2026-12-26: the owner had the server updated and saved a new folder of six songs, so two batches,
with a new link. It filled in tests 3, 5, 22, 23, 25 and 26. The phone and its versions were not noted again.

Third run, later still on 2026-12-26, with the glass look: the owner had the server updated again and sent a new
folder of three songs, so one batch. A third person, who had never used it, also got the link, downloaded the songs
and followed the page. The owner was asked about tests 28 to 32, and whether the songs show up and play in Spotify,
and gave one answer for all of it: "it all works". That is what "in the overall answer" means below. The phones and
versions were not noted.

## Device

| | |
|---|---|
| Date | 2026-12-26 |
| iPhone model | iPhone 16; the second person's was not noted |
| iOS version | 26.3; the second person's was not noted |
| Spotify version | 9.2.10.3040; the second person's was not noted |
| Free storage before the tests | not noted |

## The way it should go

| # | Do this | Expected | What happened |
|---|---|---|---|
| 1 | Tap the link in Messages | It opens in Safari, and the guide comes first | not noted how it was opened |
| 2 | Compare the guide with the phone: the menu names in Spotify and in Files | The same names | yes, everything matched |
| 3 | Continue, wait for "ready to save", save the first batch | The share sheet opens with 5 songs, and the page goes on with the next | first run: both songs saved, in one batch; second run: five songs, then the page offered the sixth |
| 4 | Save the other batches, without a break | Safari never reloads the page by itself | |
| 5 | Look in Files and in Spotify | Every song once, right names, titles and covers; one plays in airplane mode | first run: both there, all details right, both play; second run: the same for all six, in Spotify (Files not noted); third run: in Spotify and playing, in the overall answer (names, covers and Files not noted); airplane mode: not noted |
| 6 | Right after the last Save, go to Spotify. Open the link again | "Nothing new" | not noted; the server had both songs recorded as saved |
| 7 | On the page, go to another website and back | The list is up to date | |

## Edge cases

Tests 8 to 11 use one new link, test A, and so do the last ones. Tests 14 and 15 each end the link they use, so
make a new one for each.

| # | Case | Do this | Expected | What happened |
|---|---|---|---|---|
| 8 | Cancelled share | Link A: tap Save to Spotify and close the sheet, twice | "Not saved yet", and the second time also a line about Safari. The songs are still there to save | |
| 9 | Interrupted download | Link A, reloaded: turn on airplane mode, with Wi-Fi off, during a download. Wait for the message (up to two minutes), turn it off, tap "Try the download again" | It goes on, and the songs that were ready are kept | |
| 10 | Interrupted download | Link A, reloaded: lock the screen for a minute during a download | It recovers by itself or with the button | |
| 11 | Interrupted download | Link A, reloaded: go to another app for a minute during a download | The same | |
| 12 | Same name | The first link: under "Already saved", tap Send again for one song **of this test** and save it | Note word for word what iOS asks. After Replace, the song is there once and plays | |
| 13 | Low storage | Only if the phone is nearly full anyway: with a new link, save a batch that is bigger than the free space | Note what iOS says, whether the page goes on or says that it failed, and what is in the folder | |
| 14 | Revoked link | Revoke a new link, then open it | "This link was turned off" | on the phone: not noted; the server answers `link_revoked` |
| 15 | Revoked link | Open a new link and revoke it while the first songs of a batch download | The same screen, as soon as the page asks for the next song. Songs that had started may still finish | |
| 16 | Expired link | `pnpm lazylocal link <folder> --days 1`; open it after more than a day | "This link has expired" | |
| 17 | In-app browser | Open the link inside a chat or mail app that has its own browser | "Open this link in Safari", and copying and pasting the link as it says works; or the page works right there. If neither, note which app and what a tap on Save does | |

If 13 goes on although songs are missing, that is the most useful result here: the page would then record songs that
are not on the phone.

## Reading it

| # | Do this | Expected | What happened |
|---|---|---|---|
| 18 | Link A: turn on VoiceOver and save one batch | Every step is read out, and the focus does not get lost | |
| 19 | Link A: set the largest text size | Everything can be read, nothing is cut off | |
| 20 | Link A: switch the phone between light and dark | The page stays dark and can be read in both | |
| 21 | If there is one: open the link on iOS 14 or older | After about 4 seconds, a text says to update the iPhone | |

## Finding the Spotify folder

The page got these steps after the first run, so it needs `lazylocal setup` again first. Use a new link with at least
six songs, so two batches.

| # | Do this | Expected | What happened |
|---|---|---|---|
| 22 | Open the new link and wait for "ready to save" | The four taps are drawn above the button, and the names match the save screen | yes, both |
| 23 | Tap Save to Spotify, and look at the page behind the share sheet | The line at the top says the four taps and can still be read | yes |
| 24 | If the save screen does not show On My iPhone: tap the arrow at the top left | It leads to On My iPhone. Note which folder was open first | second run: not noted; arrow seen when sharing a photo from Photos: from the Spotify folder it led to On My iPhone |
| 25 | Save the first batch | For the next batch the button comes first, and the steps are behind "It does not say Spotify?" | yes, and the steps open |
| 26 | Close Safari fully, open the link again, tap Save to Spotify > Save to Files | Note which folder opens. Save the batch there if it is Spotify | the Spotify folder; saved there |
| 27 | A day later, or after saving something else to another folder, the same with new songs | Note which folder opens | |

## The glass look

The page got this look on 2026-12-26, after the tests above, so a deployed page needs `lazylocal setup` again first.
Tests 28 to 31 also work with the preview, over Wi-Fi: `pnpm --filter @lazylocal/web look`. Test 32 needs the real page.
Turn Increase Contrast off first (Settings > Accessibility > Display & Text Size): with it on, the page has no blur and
no bands, on purpose.

| # | Do this | Expected | What happened |
|---|---|---|---|
| 28 | Scroll a long list up and down (preview: A long list) | It scrolls smoothly, and what is behind the panels is blurred | works, in the overall answer; whether with a long list was not noted |
| 29 | Scroll until Safari's bars get smaller, and back | The bars match the page, and the light has no hard edge there | works, in the overall answer |
| 30 | Look at the light behind the panels | Soft bands, with no steps in the colour | works, in the overall answer |
| 31 | Read the page outdoors or in bright light, and at the lowest brightness | Everything can be read, and it still looks like glass | works, in the overall answer; in which light was not noted |
| 32 | Tap Save to Spotify, and look at the page behind the share sheet | The line at the top can still be read | works, in the overall answer |

## Apple Music

The page got this on 2026-12-27, so a deployed page needs `lazylocal setup` again first. Use a new link: every link has
its own list of what is saved. Test 33 needs only an MP3 and an iPhone, no page. The other person's computer counts too:
note which one, and whether they have an Apple Music subscription.

| # | Do this | Expected | What happened |
|---|---|---|---|
| 33 | On an iPhone with the Music app: save an MP3 to Files, touch and hold it, tap Share, and look at all apps and actions | No Music there. If there is: note its exact name, and whether the song then plays in Music | 2026-12-27: no Music there; the phone and its versions were not noted |
| 34 | Open the link on the computer and click Download the songs | One ZIP file with every song. On a Mac with Safari, note whether it is unpacked already | |
| 35 | Follow steps 1 and 2 of the page | The menu names match, and the songs are in the library with the right titles, artists and covers | |
| 36 | With a subscription: step 3 | The songs appear on the iPhone. Note how long it took, and the way to Sync Library in the iPhone's settings | |
| 37 | Without one: step 3, with a cable | The songs appear on the iPhone. Stop if it asks to erase and sync. Note whether other music on it stayed | |
| 38 | Turn on airplane mode and play one song in Music | It plays. With Sync Library, it may have to be downloaded in Music first | |
| 39 | Send a folder with one more song and open the link on the computer again | Only the new song is offered | |

## Afterwards

Revoke the test links. From the Spotify folder, delete only the test songs.

## Result

| | |
|---|---|
| Worked from the link to Spotify without help? | worked for the first two people; whether anyone needed help was not noted. The third, new to it, downloaded the songs and followed the page with no problem; whether they looked in Spotify was not noted |
| Which folder does Save to Files open at the next save? | the Spotify folder, also from the Photos app and after closing Safari, all on the same day |
| Changes needed | clearer help with finding the Spotify folder the first time (the second person's only complaint): built on 2026-12-26, and worked as intended in tests 22, 23, 25 and 26. After the third run nobody asked for a change; the third person liked the design |
