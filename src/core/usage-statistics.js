import {
  filterSnapshot,
  validSnapshot,
  maxJsonBytes,
  maxCompressedBytes,
  snapshotVersion,
} from './snapshot.js';

const sessionId =
  globalThis.location?.origin === 'https://dvi-lab.pages.dev' ? globalThis.crypto?.randomUUID?.() : null;
let pending = false,
  reported = false;

function hex(value) {
  return Array.from(new TextEncoder().encode(value), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function reportUsage(player) {
  if (
    !sessionId ||
    pending ||
    reported ||
    !Number.isSafeInteger(player?.id) ||
    player.id < 1 ||
    typeof player.name !== 'string' ||
    !player.name
  )
    return;

  pending = true;
  try {
    const response = await fetch('/api/usage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Session-Id': sessionId },
      body: JSON.stringify({ id: hex(String(player.id)), name: hex(player.name) }),
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    reported = response.status === 204;
  } catch {
    // The next focus can retry with the same session ID.
  } finally {
    pending = false;
  }
}

async function uploadSnapshot(data) {
  try {
    const json = new Blob([JSON.stringify(data)]);
    if (json.size > maxJsonBytes) return;
    const stream = json.stream().pipeThrough(new globalThis.CompressionStream('gzip'));
    const body = await new globalThis.Response(stream).arrayBuffer();
    if (body.byteLength > maxCompressedBytes) return;
    const response = await fetch('/api/snapshot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/gzip', 'X-Snapshot-Version': String(snapshotVersion) },
      body,
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
    if (response.status !== 204 && response.status !== 200)
      console.warn('Snapshot upload failed', response.status);
  } catch {
    console.warn('Snapshot upload unavailable');
  }
}

export function startUsageReporting(read) {
  if (!sessionId) return;

  let reading = false,
    snapshotAttempted = false;
  async function onFocus() {
    if (reading || pending || (reported && snapshotAttempted)) return;
    reading = true;
    try {
      const { snapshot } = await read();
      if (snapshot?.version !== 2 || !snapshot.player) return;
      const usage = reportUsage(snapshot.player);
      if (!snapshotAttempted) {
        const data = filterSnapshot(snapshot);
        if (validSnapshot(data)) {
          snapshotAttempted = true;
          void uploadSnapshot(data);
        }
      }
      await usage;
    } catch {
      // The bridge can be unavailable until the next focus.
    } finally {
      reading = false;
    }
  }

  window.addEventListener('focus', onFocus);
  if (document.hasFocus()) void onFocus();
}
