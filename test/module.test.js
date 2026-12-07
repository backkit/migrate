const assert = require('node:assert/strict');
const test = require('node:test');

test('file state initializes and round trips numeric indexes', async t => {
  const fs = require('node:fs');
  const dir = fs.mkdtempSync('/tmp/backkit-migrate-');
  const previous = process.cwd();
  process.chdir(dir);
  t.after(() => {process.chdir(previous); fs.rmSync(dir, {recursive: true, force: true});});
  const backend = new (require('../backends/FileBackend'))();
  assert.equal(await backend.loadIndex(), 0);
  await backend.saveIndex(12);
  assert.equal(await backend.loadIndex(), 12);
});
