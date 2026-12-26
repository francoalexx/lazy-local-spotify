// Runs in the browser, before the page's own code. Over plain http, Safari has neither file sharing nor
// `crypto.subtle`, so both are played here. The page does not know about it.

const query = new URLSearchParams(location.search);

document.documentElement.dataset.hue = query.get('hue') ?? 'violet';

// Every situation starts the same way, whatever was opened before it.
try {
  if (query.has('first')) localStorage.removeItem('lazylocal-guide-seen');
  else localStorage.setItem('lazylocal-guide-seen', '1');
} catch {
  // Storage is blocked: the guide shows every time.
}

/** The preview's songs start with the hash that the page expects, so nothing has to be worked out. */
const digest = async (_algorithm: string, data: ArrayBuffer): Promise<ArrayBuffer> => {
  const hash = new TextDecoder().decode(data.slice(0, 64));
  return Uint8Array.from(hash.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16)).buffer;
};
Object.defineProperty(crypto, 'subtle', { value: { digest } });

Object.defineProperty(navigator, 'canShare', { value: () => !query.has('cannot-share') });
Object.defineProperty(navigator, 'share', { value: askHowItEnded });

/** Stands where the share sheet would be. Like the real one, it leaves the top of the page in sight. */
function askHowItEnded(): Promise<void> {
  const sheet = document.createElement('div');
  Object.assign(sheet.style, {
    position: 'fixed',
    inset: 'auto 0 0',
    padding: '20px 20px 40px',
    borderRadius: '16px 16px 0 0',
    background: '#fff',
    color: '#000',
    font: '17px system-ui, sans-serif',
    textAlign: 'center',
  });
  sheet.append('Preview: the iPhone’s share sheet opens here. How does it end?');
  document.body.append(sheet);
  return new Promise((resolve, reject) => {
    const addButton = (text: string, end: () => void) => {
      const button = document.createElement('button');
      button.textContent = text;
      Object.assign(button.style, {
        display: 'block',
        width: '100%',
        marginTop: '12px',
        border: '0',
        background: '#e4e4ea',
        color: '#000',
      });
      button.addEventListener('click', () => {
        sheet.remove();
        end();
      });
      sheet.append(button);
    };
    addButton('Saved', resolve);
    addButton('Cancelled', () => reject(new DOMException('Share canceled', 'AbortError')));
  });
}
