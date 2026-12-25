import { maxCompressedBytes, maxJsonBytes, snapshotVersion, validSnapshot } from '../../src/core/snapshot.js';

class TooLarge extends Error {}

async function readLimited(stream, limit) {
  const reader = stream.getReader();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => {});
        throw new TooLarge();
      }
      chunks.push(value);
    }
    return await new Blob(chunks).arrayBuffer();
  } finally {
    reader.releaseLock();
  }
}

const empty = (status) => new Response(null, { status });

export async function onRequest({ request, env }) {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  if (
    request.headers.get('Content-Type')?.toLowerCase() !== 'application/gzip' ||
    request.headers.has('Content-Encoding')
  )
    return empty(415);
  if (request.headers.get('X-Snapshot-Version') !== String(snapshotVersion) || !request.body)
    return empty(400);
  if (Number(request.headers.get('Content-Length')) > maxCompressedBytes) return empty(413);

  let compressed, data;
  try {
    compressed = await readLimited(request.body, maxCompressedBytes);
    const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream('gzip'));
    const bytes = await readLimited(stream, maxJsonBytes);
    data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!validSnapshot(data)) return empty(400);
  } catch (error) {
    return empty(error instanceof TooLarge ? 413 : 400);
  }

  try {
    const result = await env.SNAPSHOT_DB.prepare(
      `
      INSERT INTO character_snapshots (id,name,captured_at,updated_at,schema_version,snapshot)
      VALUES (?,?,?,?,?,?)
      ON CONFLICT (id,name) DO UPDATE SET
        captured_at = excluded.captured_at, updated_at = excluded.updated_at,
        schema_version = excluded.schema_version, snapshot = excluded.snapshot
      WHERE excluded.captured_at > character_snapshots.captured_at
    `,
    )
      .bind(data.player.id, data.player.name, data.capturedAt, Date.now(), snapshotVersion, compressed)
      .run();
    if (!result.success) throw Error('Snapshot write failed');
    return result.meta.changes ? empty(204) : Response.json({ stored: false });
  } catch {
    console.error('Character snapshot could not write to D1');
    return empty(503);
  }
}
