import type { Track } from '@lazylocal/contracts';
import type { Delivery } from './delivery.ts';
import { computer } from './device.ts';

export type Screen = Delivery['screen'] | 'malformed_link' | 'cannot_share' | 'guide';

export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`No element #${id}`);
  return element as T;
}

const songs = (count: number): string => (count === 1 ? '1 song' : `${count} songs`);

const sizeOf = (tracks: Track[]): number => tracks.reduce((sum, track) => sum + track.sizeBytes, 0);
/** Rounded up: never less than the space the songs need, and never 0. */
const megabytes = (tracks: Track[]): string => `${Math.ceil(sizeOf(tracks) / 1_000_000)} MB`;

// --- Phone or computer ---

const DEVICE = computer ? 'computer' : 'phone';

/** Once, at the start. Parts of the page that are for one kind of device name it in `data-on`. */
export function showDeviceTexts(): void {
  for (const part of document.querySelectorAll<HTMLElement>('[data-on]')) {
    part.hidden = part.dataset.on !== DEVICE && part.dataset.on !== computer;
  }
  if (computer) byId('share').textContent = 'Download the songs';
}

// --- Which screen ---

interface Message {
  title: string;
  text: string;
  canRetry?: boolean;
}

const ASK_FOR_A_NEW_LINK = 'Ask the person who sent it to you for a new one.';
const LINK_ENDED = `${ASK_FOR_A_NEW_LINK} Songs you already saved stay on your ${DEVICE}.`;
const SOMETHING_WRONG: Message = {
  title: 'Something went wrong',
  text: 'This is not your fault. Wait a moment, then try again.',
  canRetry: true,
};

const MESSAGES: Record<Exclude<Screen, 'guide' | 'pack'>, Message> = {
  loading: { title: 'Opening your songs…', text: '' },
  empty: {
    title: 'No songs yet',
    text: 'Nothing has been added here so far. Come back to this link later.',
    canRetry: true,
  },
  malformed_link: {
    title: 'This link is not complete',
    text: 'Part of it is missing. Go back to the message and tap the whole link, or ask for it again.',
  },
  cannot_share: {
    title: 'Open this link in Safari',
    text: 'This browser cannot save songs to your phone. Go back to the message, touch and hold the link, copy it, and paste it into Safari. If this is Safari already, update your iPhone in Settings.',
  },
  invalid_token: { title: 'This link does not work', text: ASK_FOR_A_NEW_LINK },
  link_revoked: { title: 'This link was turned off', text: LINK_ENDED },
  link_expired: { title: 'This link has expired', text: LINK_ENDED },
  no_network: {
    title: 'No connection',
    text: `Check that your ${DEVICE} is online, then try again.`,
    canRetry: true,
  },
  bad_request: SOMETHING_WRONG,
  not_in_pack: SOMETHING_WRONG,
  damaged: SOMETHING_WRONG,
  unexpected: SOMETHING_WRONG,
};

let shown: Screen = 'loading';

/** Shows one screen. A new screen gets the focus on its heading, so that VoiceOver reads it. */
export function showScreen(screen: Screen): void {
  if (screen === shown) return;
  shown = screen;
  const section = screen === 'guide' || screen === 'pack' ? screen : 'message';
  if (section === 'message') {
    const { title, text, canRetry } = MESSAGES[screen as keyof typeof MESSAGES];
    byId('message-title').textContent = title;
    byId('message-text').textContent = text;
    byId('message-retry').hidden = !canRetry;
  }
  for (const id of ['message', 'guide', 'pack']) byId(id).hidden = id !== section;
  byId(`${section}-title`).focus();
}

// --- The pack ---

export function renderPack(delivery: Delivery, onSendAgain: (sha256: string) => void): void {
  const { batch, phase } = delivery;
  const pending = delivery.pending();
  const saved = delivery.saved();
  const isFinished = phase === 'finished';
  const hasFailed = batch.some((song) => song.state === 'failed');

  setText(byId('pack-title'), delivery.manifest?.title ?? '');
  setText(byId('status'), statusText(delivery, pending));

  const progress = byId<HTMLProgressElement>('progress');
  progress.max = sizeOf(batch.map((song) => song.track)) || 1;
  progress.value = batch.reduce((sum, song) => sum + song.receivedBytes, 0);
  byId<HTMLButtonElement>('share').disabled = phase !== 'ready' || !batch.some((song) => song.file);
  byId('sending').hidden = isFinished;
  showWay(delivery.hasSaved());
  byId('retry').hidden = !(isFinished ? pending.length > 0 : phase === 'ready' && hasFailed);
  // On a computer nothing opens that could be left hanging.
  byId('start-over').hidden = phase !== 'sharing' || computer !== null;
  byId('record-problem').hidden = !delivery.recordFailed;

  const inBatch = new Map(batch.map((song) => [song.track.sha256, song.state]));
  const newRows = pending.map((track) => {
    const state = inBatch.get(track.sha256) ?? (delivery.isSkipped(track) ? 'failed' : 'waiting');
    return songRow(track, STATE_TEXT[state], onSendAgain);
  });
  const savedRows = saved.map((track) => songRow(track, null, onSendAgain));
  setRows(byId('new-songs'), newRows);
  setRows(byId('saved-songs'), savedRows);
  byId('new-section').hidden = pending.length === 0;
  byId('saved-section').hidden = saved.length === 0;
  setText(byId('saved-title'), `Already saved (${saved.length})`);
}

/** The way to the Spotify folder: in full above the button until the first save, then folded away below it. */
function showWay(hasSaved: boolean): void {
  byId('way-first').hidden = hasSaved;
  byId('hint-first').hidden = hasSaved;
  byId('save-again').hidden = !hasSaved;
  const place = byId(hasSaved ? 'way-again' : 'way-first');
  const way = byId('way');
  if (way.parentElement !== place) place.append(way);
}

function statusText(delivery: Delivery, pending: Track[]): string {
  const { batch, phase, shareProblem } = delivery;
  const failed = batch.filter((song) => song.state === 'failed').length;
  const ready = batch.filter((song) => song.file).map((song) => song.track);
  const later = pending.filter((track) => !delivery.isSkipped(track)).length - batch.length;
  const more = later > 0 ? ` ${later} more after this.` : '';

  if (phase === 'downloading') {
    const { downloading } = delivery;
    const size = megabytes(downloading);
    // Not "downloading" on a computer: that is what the button does.
    if (computer) return `Getting ${songs(downloading.length)} ready (${size})…${more}`;
    return `Downloading ${songs(downloading.length)} (${size})…${more}`;
  }
  if (phase === 'sharing') {
    if (computer) return 'Putting the songs in one file…';
    // The share sheet covers the steps below, but normally not this line.
    if (!delivery.hasSaved()) return 'Save to Files, then On My iPhone, then Spotify, then Save.';
    return 'Waiting for you to save the songs…';
  }
  if (phase === 'finished') {
    if (pending.length > 0) return `${songs(pending.length)} could not be downloaded.`;
    if (delivery.sharedCount === 0) return 'Nothing new. You already have every song.';
    if (computer) return 'All done. Now add the songs to Apple Music: the steps are below.';
    return 'All done. In Spotify, open Your Library, then Local Files.';
  }
  if (ready.length === 0) return `The download did not work. Check that your ${DEVICE} is online.`;
  const isRepeated = delivery.sharesWithoutSuccess > 1;
  if (shareProblem === 'cancelled') {
    const text = 'Not saved yet. Your songs are still here: tap again.';
    return isRepeated ? `${text} Does nothing open? Open this link in Safari.` : text;
  }
  if (shareProblem === 'failed' && computer) {
    return 'That did not work. The songs are still here: try again. Also check that your computer has enough free space.';
  }
  if (shareProblem === 'failed') {
    const text =
      'That did not work. Your songs are still here: tap again. Also check that your iPhone has enough free space.';
    return isRepeated ? `${text} Still not working? Open this link in Safari.` : text;
  }
  const missing = failed > 0 ? ` ${songs(failed)} could not be downloaded.` : '';
  const action = computer ? 'download' : 'save';
  return `${songs(ready.length)} ready to ${action} (${megabytes(ready)}).${missing}${more}`;
}

// --- Song rows. They are kept and moved, not rebuilt, so that VoiceOver does not lose its place. ---

const STATE_TEXT = {
  waiting: '',
  downloading: 'Downloading',
  ready: 'Ready',
  failed: 'Not downloaded',
};

const rows = new Map<string, HTMLLIElement>();

/** `state` is the text at the end of the row; `null` puts the Send again button there. */
function songRow(
  track: Track,
  state: string | null,
  onSendAgain: (sha256: string) => void,
): HTMLLIElement {
  let row = rows.get(track.sha256);
  if (!row) {
    row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Send again';
    button.setAttribute('aria-label', `Send again: ${track.title}, ${track.artist}`);
    button.addEventListener('click', () => onSendAgain(track.sha256));
    const song = document.createElement('div');
    song.className = 'song';
    song.append(textElement('title', track.title), textElement('artist', track.artist));
    row.append(song, textElement('state', ''), button);
    rows.set(track.sha256, row);
  }
  setText(row.querySelector<HTMLElement>('.state') as HTMLElement, state ?? '');
  (row.querySelector('button') as HTMLButtonElement).hidden = state !== null;
  return row;
}

function textElement(className: string, text: string): HTMLSpanElement {
  const element = document.createElement('span');
  element.className = className;
  element.dir = 'auto';
  element.textContent = text;
  return element;
}

function setRows(list: HTMLElement, next: HTMLLIElement[]): void {
  const isSame =
    list.children.length === next.length && next.every((row, i) => row === list.children[i]);
  if (!isSame) list.replaceChildren(...next);
}

/** Leaves unchanged text alone: a live region may read it out again. */
function setText(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}
