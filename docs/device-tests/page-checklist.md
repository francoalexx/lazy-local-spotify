# Page checklist: what only a real iPhone can show

For the real page, after `lazylocal setup` and `lazylocal send`. The tests on the throwaway page are done:
[`phase0-checklist.md`](phase0-checklist.md). This file becomes public: leave out names, the page's address and
anything else personal.

Use real songs. For the full list you need a pack of at least 11 songs, so three batches. "Save" means: **Save to
Spotify** > **Save to Files** > On My iPhone > Spotify > Save. Write what you saw, also when it was what you expected.
"Not run" is a good answer.

## Device

| | |
|---|---|
| Date | |
| iPhone model | |
| iOS version | |
| Spotify version | |
| Free storage before the tests | |

## The way it should go

| # | Do this | Expected | What happened |
|---|---|---|---|
| 1 | Tap the link in Messages | It opens in Safari, and the guide comes first | |
| 2 | Compare the guide with the phone: the menu names in Spotify and in Files | The same names | |
| 3 | Continue, wait for "ready to save", save the first batch | The share sheet opens with 5 songs, and the page goes on with the next | |
| 4 | Save the other batches, without a break | Safari never reloads the page by itself | |
| 5 | Look in Files and in Spotify | Every song once, right names, titles and covers; one plays in airplane mode | |
| 6 | Right after the last Save, go to Spotify. Open the link again | "Nothing new" | |
| 7 | On the page, go to another website and back | The list is up to date | |

## Edge cases

| # | Case | Do this | Expected | What happened |
|---|---|---|---|---|
| 8 | Cancelled share | Tap Save to Spotify and close the sheet | "Not saved yet". A second tap works, and nothing was marked as saved | |
| 9 | Cancelled share | While the sheet is open, look at the page behind it | "Start over" is behind the sheet and not needed | |
| 10 | Interrupted download | Turn on airplane mode, with Wi-Fi off, during a download. Wait for the message, turn it off, tap "Try the download again" | It goes on, and the songs that were ready are kept | |
| 11 | Interrupted download | Lock the screen for a minute during a download | It recovers by itself or with the button | |
| 12 | Interrupted download | Go to another app for a minute during a download | The same | |
| 13 | Same name | Under "Already saved", tap Send again for one song and save it | Note word for word what iOS asks. After Replace, the song is there once and plays | |
| 14 | Low storage | Only if the phone is nearly full anyway: save a batch that is bigger than the free space | Note what iOS says, whether the page says "All done" or that it failed, and what is in the folder | |
| 15 | Revoked link | On the computer: `lazylocal revoke`. Open the link | "This link was turned off" | |
| 16 | Revoked link | Revoke while a download is running | The same, during the download | |
| 17 | Expired link | Cannot be made quickly: a link lasts at least a day. Make one with `--days 1` and open it two days later | "This link has expired" | |
| 18 | In-app browser | Open the link inside a chat or mail app that has its own browser | "Open this link in Safari", or it works. If it says neither, note which app and what a tap on Save does | |

If 14 says "All done" with songs missing, that is the most useful result here: the page would then record songs that
are not on the phone.

## Reading it

| # | Do this | Expected | What happened |
|---|---|---|---|
| 19 | Turn on VoiceOver and save one batch | Every step is read out, and the focus does not get lost | |
| 20 | Set the largest text size | Everything can be read, nothing is cut off | |
| 21 | Switch between light and dark | Both can be read | |
| 22 | If there is one: open the link on iOS 14 or older | After about 4 seconds, a text says to update the iPhone | |

## Result

| | |
|---|---|
| Worked from the link to Spotify without help? | |
| Changes needed | |
