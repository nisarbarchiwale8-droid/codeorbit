import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bucketReplayEntries, capBuckets, diffFileLists, buildCommitMessage } from '../src/services/gitExport.js';

test('bucketReplayEntries groups consecutive same-author same-source entries into one bucket', () => {
  const entries = [
    { at: 1000, userId: 'alice', source: 'edit' },
    { at: 1500, userId: 'alice', source: 'edit' },
    { at: 2000, userId: 'alice', source: 'edit' }
  ];
  const buckets = bucketReplayEntries(entries, 10 * 60_000);
  assert.equal(buckets.length, 1);
  assert.equal(buckets[0].count, 3);
  assert.equal(buckets[0].firstAt, 1000);
  assert.equal(buckets[0].lastAt, 2000);
});

test('bucketReplayEntries starts a new bucket when the author changes', () => {
  const entries = [
    { at: 1000, userId: 'alice', source: 'edit' },
    { at: 1500, userId: 'bob', source: 'edit' }
  ];
  const buckets = bucketReplayEntries(entries, 10 * 60_000);
  assert.equal(buckets.length, 2);
  assert.equal(buckets[0].userId, 'alice');
  assert.equal(buckets[1].userId, 'bob');
});

test('bucketReplayEntries starts a new bucket when the source changes even for the same author', () => {
  const entries = [
    { at: 1000, userId: 'alice', source: 'edit' },
    { at: 1500, userId: 'alice', source: 'file_op' }
  ];
  const buckets = bucketReplayEntries(entries, 10 * 60_000);
  assert.equal(buckets.length, 2);
});

test('bucketReplayEntries starts a new bucket after a gap longer than gapMs, even for the same author/source', () => {
  const entries = [
    { at: 0, userId: 'alice', source: 'edit' },
    { at: 20 * 60_000, userId: 'alice', source: 'edit' } // 20 minutes later
  ];
  const buckets = bucketReplayEntries(entries, 10 * 60_000);
  assert.equal(buckets.length, 2);
});

test('bucketReplayEntries returns an empty array for no entries', () => {
  assert.deepEqual(bucketReplayEntries([], 10 * 60_000), []);
});

test('capBuckets leaves the list untouched when under the cap', () => {
  const buckets = [{ userId: 'a', firstAt: 1, lastAt: 1, count: 1 }, { userId: 'b', firstAt: 2, lastAt: 2, count: 1 }];
  assert.equal(capBuckets(buckets, 5), buckets);
});

test('capBuckets squashes the oldest excess buckets into one, keeping the most recent granular', () => {
  const buckets = Array.from({ length: 5 }, (_, i) => ({ userId: `u${i}`, source: 'edit', firstAt: i, lastAt: i, count: 1 }));
  const capped = capBuckets(buckets, 3);
  assert.equal(capped.length, 3);
  assert.equal(capped[0].source, 'squashed');
  assert.equal(capped[0].count, 3); // the 3 oldest merged
  assert.equal(capped[1].userId, 'u3');
  assert.equal(capped[2].userId, 'u4');
  // total entry count preserved across the merge
  assert.equal(capped.reduce((n, b) => n + b.count, 0), 5);
});

test('diffFileLists reports added, removed, and modified paths', () => {
  const before = [{ path: 'a.js', content: '1' }, { path: 'b.js', content: '2' }];
  const after = [{ path: 'a.js', content: '1' }, { path: 'b.js', content: 'changed' }, { path: 'c.js', content: '3' }];
  const diff = diffFileLists(before, after);
  assert.deepEqual(diff.added, ['c.js']);
  assert.deepEqual(diff.modified, ['b.js']);
  assert.deepEqual(diff.removed, []);
});

test('diffFileLists reports a deleted file as removed, not modified', () => {
  const before = [{ path: 'a.js', content: '1' }];
  const after = [];
  const diff = diffFileLists(before, after);
  assert.deepEqual(diff.removed, ['a.js']);
  assert.deepEqual(diff.added, []);
  assert.deepEqual(diff.modified, []);
});

test('diffFileLists reports no changes when file lists are identical', () => {
  const files = [{ path: 'a.js', content: '1' }];
  const diff = diffFileLists(files, files);
  assert.deepEqual(diff, { added: [], removed: [], modified: [] });
});

test('buildCommitMessage attributes to the author name and summarizes the change', () => {
  const bucket = { userId: 'usr_1', source: 'edit' };
  const diff = { added: ['index.js'], modified: [], removed: [] };
  assert.equal(buildCommitMessage(bucket, diff, 'Alice'), 'Alice: created index.js');
});

test('buildCommitMessage attributes AI edits to "AI Copilot" regardless of the passed name', () => {
  const bucket = { userId: 'ai-copilot', source: 'ai' };
  const diff = { added: [], modified: ['app.py'], removed: [] };
  assert.equal(buildCommitMessage(bucket, diff, null), 'AI Copilot: edited app.py');
});

test('buildCommitMessage labels a squashed bucket as "Earlier history"', () => {
  const bucket = { userId: null, source: 'squashed' };
  const diff = { added: ['a.js', 'b.js'], modified: [], removed: [] };
  assert.equal(buildCommitMessage(bucket, diff, null), 'Earlier history: created a.js, b.js');
});

test('buildCommitMessage falls back to a generic summary when the diff is empty', () => {
  const bucket = { userId: 'usr_1', source: 'edit' };
  const diff = { added: [], modified: [], removed: [] };
  assert.equal(buildCommitMessage(bucket, diff, 'Alice'), 'Alice: updated the project');
});

test('buildCommitMessage truncates long file lists rather than listing everything', () => {
  const bucket = { userId: 'usr_1', source: 'edit' };
  const diff = { added: ['a', 'b', 'c', 'd', 'e', 'f', 'g'], modified: [], removed: [] };
  const message = buildCommitMessage(bucket, diff, 'Alice');
  assert.match(message, /and 2 more/);
});
