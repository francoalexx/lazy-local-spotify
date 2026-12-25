import { parseShareLink, type ShareLink } from '@lazylocal/contracts';
import { Api } from './api.ts';
import { Delivery } from './delivery.ts';
import { byId, renderPack, showScreen } from './view.ts';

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
  let isGuideOpen = !isGuideSeen();
  let isRenderPlanned = false;

  const render = () => {
    isRenderPlanned = false;
    renderPack(delivery, (sha256) => {
      delivery.sendAgain(sha256);
      byId('status').focus();
    });
    showScreen(delivery.screen === 'pack' && isGuideOpen ? 'guide' : delivery.screen);
  };
  // Downloads report many small steps: draw at most once per frame.
  const planRender = () => {
    if (!isRenderPlanned) requestAnimationFrame(render);
    isRenderPlanned = true;
  };
  const delivery = new Delivery(new Api(link), planRender);

  const onTap = (id: string, action: () => void) => byId(id).addEventListener('click', action);
  onTap('share', () => void delivery.share());
  onTap('message-retry', () => void delivery.load());
  // These buttons go away when tapped, so the focus moves to the text that says what happens next.
  onTap('retry', () => {
    void delivery.retry();
    byId('status').focus();
  });
  onTap('record-retry', () => {
    void delivery.recordSaved();
    byId('status').focus();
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

  void delivery.load();
}

// Another link to the same pack differs only after the #, which does not reload the page by itself.
window.addEventListener('hashchange', () => location.reload());

// Without the query: some apps add their own to every link.
const link = parseShareLink(location.origin + location.pathname + location.hash);
if (!link) showScreen('malformed_link');
else if (!canShareFiles()) showScreen('cannot_share');
else start(link);
