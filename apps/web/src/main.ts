import { parseShareLink, type ShareLink } from '@lazylocal/contracts';
import { Api } from './api.ts';
import { Delivery } from './delivery.ts';
import { computer } from './device.ts';
import { shareSheet, zipDownload } from './hand-over.ts';
import { byId, renderPack, showDeviceTexts, showScreen } from './view.ts';

// The only thing this page stores.
const GUIDE_SEEN_KEY = 'lazylocal-guide-seen';

function isGuideSeen(): boolean {
  try {
    return localStorage.getItem(GUIDE_SEEN_KEY) !== null;
  } catch {
    return false; // storage is blocked
  }
}

function rememberGuideSeen(): void {
  try {
    localStorage.setItem(GUIDE_SEEN_KEY, '1');
  } catch {
    // Storage is blocked: the guide shows again next time.
  }
}

function canShareFiles(): boolean {
  const files = [new File(['x'], 'test.mp3', { type: 'audio/mpeg' })];
  return navigator.canShare?.({ files }) ?? false;
}

function start(link: ShareLink): void {
  // The guide is about Spotify on a phone.
  let isGuideOpen = !computer && !isGuideSeen();
  let isRenderPlanned = false;
  let isStale = false;

  const render = () => {
    isRenderPlanned = false;
    // Not under an open share sheet, and not before a share that worked is recorded.
    if (isStale && delivery.isRecorded() && delivery.phase !== 'sharing') {
      location.reload();
      return;
    }
    renderPack(delivery, (sha256) => {
      delivery.sendAgain([sha256]);
      byId('status').focus();
    });
    showScreen(delivery.screen === 'pack' && isGuideOpen ? 'guide' : delivery.screen);
  };
  // Downloads report many small steps: draw at most once per frame.
  const planRender = () => {
    if (!isRenderPlanned) requestAnimationFrame(render);
    isRenderPlanned = true;
  };
  const delivery = new Delivery(new Api(link), computer ? zipDownload : shareSheet, planRender);

  const onTap = (id: string, action: () => void) => byId(id).addEventListener('click', action);
  onTap('share', () => void delivery.share());
  onTap('message-retry', () => void delivery.load());
  // These buttons go away when tapped, so the focus moves to the text that says what happens next.
  onTap('retry', () => {
    void delivery.retry();
    byId('status').focus();
  });
  onTap('send-all', () => {
    delivery.sendAgain(delivery.saved().map((track) => track.sha256));
    byId('status').focus();
  });
  onTap('record-retry', () => {
    void delivery.recordSaved();
    byId('status').focus();
  });
  // Shown while the share sheet covers the page: only of use if iOS never says how the share ended.
  onTap('start-over', () => {
    const { shareCount, recordFailed } = delivery;
    void delivery.recordSaved().then(() => {
      // The share may have ended meanwhile, and the next one may be open.
      const isStillStuck = delivery.phase === 'sharing' && delivery.shareCount === shareCount;
      // A reload forgets what is not recorded. The notice says so first; a second tap accepts it.
      if (isStillStuck && (delivery.isRecorded() || recordFailed)) location.reload();
    });
  });
  onTap('guide-open', () => {
    isGuideOpen = true;
    planRender();
  });
  onTap('guide-done', () => {
    isGuideOpen = false;
    rememberGuideSeen();
    planRender();
  });

  // Back from the browser's history, with the list as it was then.
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    isStale = true;
    void delivery.recordSaved();
  });

  void delivery.load();
}

// The page starts with a text for browsers that cannot run this script. This one can.
byId('message-text').textContent = '';
byId('message-text').classList.remove('if-stuck');
showDeviceTexts();

// Another link to the same pack differs only after the #, which does not reload the page by itself.
window.addEventListener('hashchange', () => location.reload());

// Without the query: some apps add their own to every link.
const link = parseShareLink(location.origin + location.pathname + location.hash);
if (!link) showScreen('malformed_link');
else if (!computer && !canShareFiles()) showScreen('cannot_share');
else start(link);
