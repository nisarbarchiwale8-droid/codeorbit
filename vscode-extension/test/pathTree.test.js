const { test } = require('node:test');
const assert = require('node:assert/strict');
const { buildPathTree, resolveDir, resolveFile, listDir } = require('../out/filesystem/pathTree.js');

// Same nesting algorithm as client/src/components/FileTree.jsx's buildTree,
// exercised directly against flat {path} lists like the ones the server sends.

test('a flat list of paths nests into directories correctly', () => {
  const tree = buildPathTree(['main.js', 'src/index.js', 'src/lib/util.js']);
  const root = listDir(tree).map(([name]) => name);
  assert.deepEqual(root, ['src', 'main.js']); // directories sorted before files
});

test('resolveDir finds a nested directory by relative path', () => {
  const tree = buildPathTree(['src/index.js', 'src/lib/util.js']);
  const dir = resolveDir(tree, 'src/lib');
  assert.ok(dir);
  assert.equal(dir.kind, 'dir');
  assert.deepEqual(listDir(dir).map(([name]) => name), ['util.js']);
});

test('resolveDir returns null for a path that does not exist', () => {
  const tree = buildPathTree(['main.js']);
  assert.equal(resolveDir(tree, 'nope'), null);
});

test('resolveFile finds a file by its full path', () => {
  const tree = buildPathTree(['main.js', 'src/index.js']);
  const file = resolveFile(tree, 'src/index.js');
  assert.ok(file);
  assert.equal(file.kind, 'file');
  assert.equal(file.path, 'src/index.js');
});

test('resolveFile returns null for a directory path (not a file)', () => {
  const tree = buildPathTree(['src/index.js']);
  assert.equal(resolveFile(tree, 'src'), null);
});

test('listDir sorts directories before files, then alphabetically within each group', () => {
  const tree = buildPathTree(['zebra.js', 'apple/util.js', 'banana.js', 'apple/index.js']);
  const names = listDir(tree).map(([name]) => name);
  assert.deepEqual(names, ['apple', 'banana.js', 'zebra.js']);
});
