import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canEdit, canSpeak, canUseAi, soleAdmin, aiAutoApplyEnabled, canEditFile } from '../src/realtime/permissions.js';

test('viewer cannot edit even when document is unlocked', () => {
  const room = { closed: false, docLocked: false };
  assert.equal(canEdit(room, { role: 'viewer' }), false);
});

test('editor cannot edit a locked document, admin still can', () => {
  const room = { closed: false, docLocked: true };
  assert.equal(canEdit(room, { role: 'editor' }), false);
  assert.equal(canEdit(room, { role: 'admin' }), true);
});

test('a revoked participant cannot speak regardless of role', () => {
  const room = { closed: false };
  assert.equal(canSpeak(room, { role: 'admin', voiceRevoked: true }), false);
  assert.equal(canSpeak(room, { role: 'editor', voiceRevoked: false }), true);
});

test('AI policy disabled for the room blocks every participant', () => {
  const room = { closed: false, aiPolicy: { enabled: false, allowedUserIds: null } };
  assert.equal(canUseAi(room, { role: 'admin' }, 'u1'), false);
});

test('AI policy restricted to specific users blocks everyone else', () => {
  const room = { closed: false, aiPolicy: { enabled: true, allowedUserIds: ['u1'] } };
  assert.equal(canUseAi(room, { role: 'editor' }, 'u1'), true);
  assert.equal(canUseAi(room, { role: 'editor' }, 'u2'), false);
});

test('the sole admin of a room is correctly identified', () => {
  const room = { members: { u1: { role: 'admin' }, u2: { role: 'editor' } } };
  assert.equal(soleAdmin(room, 'u1'), true);
  const room2 = { members: { u1: { role: 'admin' }, u2: { role: 'admin' } } };
  assert.equal(soleAdmin(room2, 'u1'), false);
});

test('AI auto-apply defaults to off and is read from aiPolicy.autoApply', () => {
  assert.equal(aiAutoApplyEnabled({ aiPolicy: { enabled: true } }), false);
  assert.equal(aiAutoApplyEnabled({ aiPolicy: { enabled: true, autoApply: false } }), false);
  assert.equal(aiAutoApplyEnabled({ aiPolicy: { enabled: true, autoApply: true } }), true);
});

test('canEditFile only restricts files claimed by a breakout group, never widens canEdit', () => {
  const room = {
    closed: false, docLocked: false,
    breakout: { active: true, groups: [{ id: 'g1', path: 'breakout/a/exercise.js', memberUserIds: ['u1'] }] }
  };
  // A viewer is still blocked everywhere, breakout or not.
  assert.equal(canEditFile(room, { role: 'viewer' }, 'u1', 'breakout/a/exercise.js'), false);
  // An editor who is a group member can edit their own group's file.
  assert.equal(canEditFile(room, { role: 'editor' }, 'u1', 'breakout/a/exercise.js'), true);
  // An editor who is NOT a group member is blocked from that specific file...
  assert.equal(canEditFile(room, { role: 'editor' }, 'u2', 'breakout/a/exercise.js'), false);
  // ...but unaffected files outside any group are untouched by breakout mode.
  assert.equal(canEditFile(room, { role: 'editor' }, 'u2', 'main.js'), true);
  // An admin can always edit any file regardless of group membership.
  assert.equal(canEditFile(room, { role: 'admin' }, 'u2', 'breakout/a/exercise.js'), true);
});

test('canEditFile ignores breakout groups entirely when breakout is not active', () => {
  const room = {
    closed: false, docLocked: false,
    breakout: { active: false, groups: [{ id: 'g1', path: 'breakout/a/exercise.js', memberUserIds: ['u1'] }] }
  };
  assert.equal(canEditFile(room, { role: 'editor' }, 'u2', 'breakout/a/exercise.js'), true);
});
