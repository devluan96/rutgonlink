const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');

test('user deletion runs through one atomic database RPC', () => {
  const source = fs.readFileSync(path.join(root, 'api', 'db.js'), 'utf8');
  const deleteUserBlock = source.slice(
    source.indexOf('async deleteUser(userId)'),
    source.indexOf('async getBioProfileByUserId'),
  );

  assert.match(deleteUserBlock, /rpc\('delete_users_with_owned_workspaces'/);
  assert.match(deleteUserBlock, /p_user_ids:\s*\[id\]/);
  assert.match(deleteUserBlock, /p_user_ids:\s*ids/);
  assert.doesNotMatch(deleteUserBlock, /from\('users'\)\.delete\(\)/);
});

test('user deletion migration removes owned workspaces before users and restricts RPC access', () => {
  const migration = fs.readFileSync(
    path.join(
      root,
      'supabase',
      'migrations',
      '20261130_fix_user_deletion_with_owned_workspaces.sql',
    ),
    'utf8',
  );

  const workspaceDelete = migration.search(/DELETE FROM public\.workspaces/i);
  const userDelete = migration.search(/DELETE FROM public\.users/i);
  assert.ok(workspaceDelete >= 0, 'migration must delete owned workspaces');
  assert.ok(userDelete > workspaceDelete, 'owned workspaces must be deleted before users');
  assert.match(migration, /SECURITY INVOKER/i);
  assert.match(
    migration,
    /REVOKE EXECUTE ON FUNCTION public\.delete_users_with_owned_workspaces\(BIGINT\[\]\)[^;]+FROM PUBLIC, anon, authenticated/i,
  );
  assert.match(
    migration,
    /GRANT EXECUTE ON FUNCTION public\.delete_users_with_owned_workspaces\(BIGINT\[\]\)[^;]+TO service_role/i,
  );
});

test('user deletion IDs reject coercible and unsafe values', () => {
  const { normalizeUserDeletionIds } = require('../api/db');
  assert.deepEqual(
    normalizeUserDeletionIds([
      7,
      '8',
      ' 9 ',
      '164',
      true,
      false,
      [10],
      '1.5',
      '-2',
      '0',
      Number.MAX_SAFE_INTEGER + 1,
      '9007199254740992',
      null,
      undefined,
    ]),
    [7, 8, 9, 164],
  );
});