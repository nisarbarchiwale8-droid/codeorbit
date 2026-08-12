import * as Y from 'yjs';
import { snapshotProjectFromDoc } from './state.js';

// FileStore stores update bytes as a base64 string; MongoStore stores them as a
// real Buffer — normalized here so replay.js doesn't need to know which store
// adapter is active.
function decodeUpdate(record) {
  return record.update instanceof Uint8Array
    ? record.update
    : new Uint8Array(Buffer.from(record.update, 'base64'));
}

// Reconstructs project state at a point in time by replaying stored update
// bytes into a fresh scratch Y.Doc — never touches the live room's doc.
export async function reconstructProjectAt(store, roomId, upto) {
  const entries = await store.listReplayUpdates(roomId, { upto });
  const scratch = new Y.Doc();
  for (const entry of entries) Y.applyUpdate(scratch, decodeUpdate(entry));
  const files = snapshotProjectFromDoc(scratch);
  scratch.destroy();
  return { files, entryCount: entries.length, lastEventAt: entries.at(-1)?.at ?? null };
}

// Lightweight metadata for the scrubber — timestamps/userId/source only, never
// the update bytes themselves, so the timeline fetch stays small regardless of
// how much history a room has accumulated.
export async function listReplayTimeline(store, roomId) {
  const entries = await store.listReplayUpdates(roomId);
  return entries.map(({ id, at, userId, source }) => ({ id, at, userId, source }));
}
