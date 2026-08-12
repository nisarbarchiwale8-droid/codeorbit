import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AGENT_TOOLS, toAnthropicTools, toGroqTools, applyToolCall } from '../src/services/ai.js';

test('toAnthropicTools maps parameters to input_schema', () => {
  const mapped = toAnthropicTools(AGENT_TOOLS);
  assert.equal(mapped.length, AGENT_TOOLS.length);
  for (const tool of mapped) {
    assert.equal(typeof tool.name, 'string');
    assert.equal(typeof tool.description, 'string');
    assert.equal(tool.input_schema.type, 'object');
    assert.ok(!('parameters' in tool));
  }
});

test('toGroqTools wraps each tool in the OpenAI-style function envelope', () => {
  const mapped = toGroqTools(AGENT_TOOLS);
  assert.equal(mapped.length, AGENT_TOOLS.length);
  for (const tool of mapped) {
    assert.equal(tool.type, 'function');
    assert.equal(typeof tool.function.name, 'string');
    assert.equal(tool.function.parameters.type, 'object');
  }
});

test('write_file creates a new file and reports it as created', () => {
  const files = new Map();
  const result = applyToolCall(files, 'write_file', { path: 'main.js', content: 'console.log(1)' });
  assert.equal(result.ok, true);
  assert.match(result.message, /Created/);
  assert.equal(files.get('main.js'), 'console.log(1)');
});

test('write_file overwriting an existing file reports it as updated', () => {
  const files = new Map([['main.js', 'old']]);
  const result = applyToolCall(files, 'write_file', { path: 'main.js', content: 'new' });
  assert.equal(result.ok, true);
  assert.match(result.message, /Updated/);
  assert.equal(files.get('main.js'), 'new');
});

test('edit_file replaces the first occurrence of an exact match', () => {
  const files = new Map([['main.js', 'const x = 1;\nconst x = 1;']]);
  const result = applyToolCall(files, 'edit_file', { path: 'main.js', find: 'const x = 1;', replace: 'const x = 2;' });
  assert.equal(result.ok, true);
  assert.equal(files.get('main.js'), 'const x = 2;\nconst x = 1;');
});

test('edit_file returns a tool-result error (not a throw) when the text is not found', () => {
  const files = new Map([['main.js', 'hello world']]);
  const result = applyToolCall(files, 'edit_file', { path: 'main.js', find: 'goodbye', replace: 'x' });
  assert.equal(result.ok, false);
  assert.match(result.message, /Could not find/);
  assert.equal(files.get('main.js'), 'hello world'); // unchanged
});

test('edit_file on a missing file reports a clean not-found error', () => {
  const files = new Map();
  const result = applyToolCall(files, 'edit_file', { path: 'missing.js', find: 'a', replace: 'b' });
  assert.equal(result.ok, false);
  assert.match(result.message, /not found/);
});

test('delete_file removes an existing file but refuses to delete the last one', () => {
  const files = new Map([['a.js', '1'], ['b.js', '2']]);
  const first = applyToolCall(files, 'delete_file', { path: 'a.js' });
  assert.equal(first.ok, true);
  assert.equal(files.has('a.js'), false);

  const second = applyToolCall(files, 'delete_file', { path: 'b.js' });
  assert.equal(second.ok, false);
  assert.equal(files.has('b.js'), true);
});

test('every tool call rejects an invalid or traversal path', () => {
  const files = new Map();
  const result = applyToolCall(files, 'write_file', { path: '../../etc/passwd', content: 'x' });
  assert.equal(result.ok, false);
  assert.match(result.message, /not a valid file path/);
});
