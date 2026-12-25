// The Phase 0 test page. Throwaway: it only answers the questions in ../../phase0-checklist.md.

const LOG_KEY = 'lazylocal-phase0-log';
const BATCH_SIZES = [1, 5, 20, 50];

const byId = (id) => document.getElementById(id);
const statusLine = byId('status');
const progressBar = byId('progress');
const shareButton = byId('share');
const logBox = byId('log');

const megabytes = (bytes) => `${(bytes / 1e6).toFixed(1)} MB`;
const secondsSince = (start) => `${((performance.now() - start) / 1000).toFixed(1)} s`;
const totalBytes = (items) => items.reduce((sum, item) => sum + item.sizeBytes, 0);
const countOf = (count) => `${count} ${count === 1 ? 'file' : 'files'}`;
const describe = (error) => `${error?.name ?? 'Error'}: ${error?.message || '(no message)'}`;

// --- Log. Stored on every line, because a large batch may crash the tab, and that is a result too. ---

function readStoredLog() {
  try {
    return localStorage.getItem(LOG_KEY) ?? '';
  } catch {
    return '';
  }
}

function setLog(text) {
  logBox.value = text;
  logBox.scrollTop = logBox.scrollHeight;
  try {
    localStorage.setItem(LOG_KEY, text);
  } catch {
    // Storage is blocked: the log still works until the page reloads.
  }
}

function log(message) {
  setLog(`${logBox.value}[${new Date().toLocaleTimeString('en-GB')}] ${message}\n`);
}

// --- What this browser says it can do ---

function canShare(files) {
  if (!navigator.canShare) return 'not available';
  try {
    return navigator.canShare({ files }) ? 'yes' : 'no';
  } catch (error) {
    return describe(error);
  }
}

function showEnvironment() {
  const mp3 = (index) => new File(['x'], `Test ${index}.mp3`, { type: 'audio/mpeg' });
  const oneFile = canShare([mp3(1)]);
  const facts = {
    'Secure page (HTTPS)': window.isSecureContext ? 'yes' : 'no',
    'navigator.share': navigator.share ? 'available' : 'not available',
    'canShare, 1 MP3': oneFile,
    'canShare, 50 MP3s': canShare(Array.from({ length: 50 }, (_, index) => mp3(index))),
    'canShare, 1 zip': canShare([new File(['x'], 'Test.zip', { type: 'application/zip' })]),
    'User agent': navigator.userAgent,
  };
  log(`PAGE OPENED ${new Date().toISOString().slice(0, 10)}`);
  for (const [name, value] of Object.entries(facts)) {
    const term = document.createElement('dt');
    const definition = document.createElement('dd');
    term.textContent = name;
    definition.textContent = value;
    byId('environment').append(term, definition);
    log(`  ${name}: ${value}`);
  }
  if (oneFile !== 'yes') {
    showBanner(
      window.isSecureContext
        ? 'This browser cannot share files. Open this page in Safari.'
        : 'File sharing needs HTTPS. Open the https:// address of this page in Safari.',
    );
  }
}

function showBanner(message) {
  byId('banner').textContent = message;
  byId('banner').hidden = false;
}

// --- First tap: prepare. Only the current batch is ever kept. ---

let current;

async function prepare(label, items) {
  if (current) {
    current.download.abort();
    current.files = [];
  }
  const batch = {
    summary: `${label}: ${countOf(items.length)}, ${megabytes(totalBytes(items))}`,
    files: [],
    download: new AbortController(),
  };
  current = batch;
  shareButton.disabled = true;
  shareButton.textContent = 'Share';
  progressBar.max = items.length;
  progressBar.value = 0;
  log(`PREPARE ${batch.summary}`);

  const started = performance.now();
  try {
    for (const item of items) {
      statusLine.textContent = `${batch.summary}. Downloading ${batch.files.length + 1} of ${items.length}...`;
      const response = await fetch(item.url, { signal: batch.download.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${item.url}`);
      const blob = await response.blob();
      if (current !== batch) return;
      if (blob.size !== item.sizeBytes) throw new Error(`${item.url} is incomplete`);
      batch.files.push(new File([blob], item.filename, { type: 'audio/mpeg' }));
      progressBar.value = batch.files.length;
    }
  } catch (error) {
    if (current !== batch) return; // replaced by a newer batch
    batch.files = [];
    statusLine.textContent = `Download failed. ${describe(error)}. Tap Prepare again.`;
    log(`  DOWNLOAD FAILED after ${secondsSince(started)}. ${describe(error)}`);
    return;
  }

  const allowed = canShare(batch.files);
  log(`  ready in ${secondsSince(started)}. canShare: ${allowed}`);
  statusLine.textContent =
    allowed === 'yes'
      ? `${batch.summary}. Ready.`
      : `${batch.summary}. canShare says: ${allowed}. Tap Share anyway to record the error.`;
  shareButton.textContent = `Share ${countOf(items.length)}`;
  shareButton.disabled = false;
}

// --- Second tap: share. iOS wants the call inside the tap itself, so nothing is awaited before it. ---

function share() {
  const batch = current;
  const started = performance.now();
  let result;
  try {
    result = navigator.share({ files: batch.files });
  } catch (error) {
    result = Promise.reject(error);
  }

  log(`SHARE ${batch.summary}`);
  shareButton.disabled = true;
  statusLine.textContent = `${batch.summary}. Waiting for the share sheet...`;

  const finish = (outcome) => {
    log(`  ${outcome}, ${secondsSince(started)} after the tap (${batch.summary})`);
    if (current !== batch) return;
    statusLine.textContent = `${outcome}. ${batch.summary}.`;
    shareButton.disabled = false;
  };
  // AbortError usually means the sheet was closed, but it can also mean iOS had nowhere to share to.
  result.then(
    () => finish('COMPLETED'),
    (error) =>
      finish(`${error?.name === 'AbortError' ? 'ABORTED' : 'FAILED'} (${describe(error)})`),
  );
}

// --- Buttons ---

function addPrepareButton(parent, text, getBatch) {
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = text;
  button.addEventListener('click', () => prepare(...getBatch()));
  parent.append(button);
}

function showBatchButtons(sets) {
  const chosenSize = () => document.querySelector('input[name="size"]:checked').value;
  const render = () => {
    const size = chosenSize();
    byId('batches').replaceChildren();
    for (const count of BATCH_SIZES) {
      const items = sets[size].slice(0, count);
      const text = `Prepare ${count} (${megabytes(totalBytes(items))})`;
      addPrepareButton(byId('batches'), text, () => [`Batch, ${size}`, items]);
    }
  };
  for (const radio of document.querySelectorAll('input[name="size"]')) {
    radio.addEventListener('change', render);
  }
  render();
}

function showCovers(items) {
  for (const item of items) {
    const entry = document.createElement('li');
    const image = document.createElement('img');
    image.src = item.artUrl;
    image.alt = '';
    image.width = item.artPx;
    image.height = item.artPx;
    entry.append(image, item.title);
    byId('covers').append(entry);
  }
}

shareButton.addEventListener('click', share);

byId('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(logBox.value);
    byId('copy-result').textContent = 'Copied.';
  } catch {
    logBox.focus();
    logBox.select();
    byId('copy-result').textContent = 'Could not copy. The log is selected: copy it by hand.';
  }
});

byId('clear').addEventListener('click', () => {
  if (!confirm('Clear the whole log?')) return;
  setLog('');
  byId('copy-result').textContent = 'Cleared.';
});

// --- Start ---

setLog(readStoredLog());
showEnvironment();

try {
  const response = await fetch('media/manifest.json');
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { sets, zip } = await response.json();
  showBatchButtons(sets);
  addPrepareButton(byId('same'), 'Prepare A (low, steady)', () => ['Same name A', [sets.same[0]]]);
  addPrepareButton(byId('same'), 'Prepare B (high, pulsing)', () => [
    'Same name B',
    [sets.same[1]],
  ]);
  showCovers(sets.tags);
  addPrepareButton(byId('tags'), 'Prepare all four', () => ['Tags and art', sets.tags]);
  for (const item of sets.tags) {
    addPrepareButton(byId('tags'), `Only ${item.title}`, () => [item.title, [item]]);
  }
  byId('zip').textContent = `Download the zip (${megabytes(zip.sizeBytes)})`;
  byId('zip').addEventListener('click', () => log(`ZIP link tapped, ${megabytes(zip.sizeBytes)}`));
} catch (error) {
  showBanner(`The test files are missing. Run generate.mjs, then reload. (${describe(error)})`);
}
