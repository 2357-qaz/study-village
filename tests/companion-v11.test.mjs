import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import * as T from '../dist/vendor/three.module.min.js';
import {Builder, LiveSink} from '../dist/models.js';
import {companionModel, teaSpoutLocal} from '../dist/companion.js';
import {loadPreferredSculpt, loadSculpt} from '../dist/sculpt-loader.js';
import {loadCompanion, debug} from '../dist/reading-room.js';

const asset = file => readFile(new URL('../dist/assets/' + file, import.meta.url));
const manifest = JSON.parse(await asset('companion-v11.json'));
const poses = ['read', 'turn', 'look', 'tea'];

function localAssets(t, fail = () => false) {
  const files = [];
  t.mock.method(globalThis, 'fetch', async url => {
    const name = url.split('?')[0].split('/').pop();
    files.push(name);
    if (fail(name)) return new Response(null, {status: 503});
    return new Response(await asset(name));
  });
  return files;
}

function assemble(parts, pose) {
  const actor = new T.Group();
  const material = new T.MeshStandardMaterial({vertexColors: true});
  companionModel(new Builder(new LiveSink(actor, () => material)), {pose, parts});
  actor.updateMatrixWorld(true);
  return actor;
}

test('V11 compressed payload is content-addressed and decodes to the raw Blender export', async () => {
  const packed = await asset(manifest.compressed.file);
  const hash = createHash('sha256').update(packed).digest('hex').slice(0, 16);
  assert.equal(manifest.compressed.file, 'companion-v11.' + hash + '.bin.gz');
  const raw = await asset('companion-v11.bin');
  assert.equal(raw.length, manifest.compressed.decodedBytes);
  assert.ok(gunzipSync(packed).equals(raw));
});

test('the default reading room picks V11 without decoding unused meshes', async t => {
  const files = localAssets(t);
  globalThis.location = {search: ''};
  t.after(() => delete globalThis.location);
  assert.equal(await loadCompanion(), true);
  assert.equal(debug().companion, 'blender-v11-lamplight');
  assert.deepEqual(debug().decodedParts, []);
  assert.deepEqual(files, ['companion-v11.json', manifest.compressed.file]);
});

test('all four V11 poses have their authored props, ground contact and matching stills', async t => {
  const files = localAssets(t);
  const parts = await loadSculpt('./assets/', 'v11');
  assert.equal(Object.keys(parts).length, 18);
  for (const pose of poses) {
    const actor = assemble(parts, pose);
    assert.equal(actor.children.length, 7);
    assert.ok(actor.children.some(x => x.geometry === parts['prop_' + pose]));
    const bounds = new T.Box3().setFromObject(actor, true);
    assert.ok(Math.abs(bounds.min.y) < 0.002);
    assert.ok(Math.abs(bounds.max.y - (pose === 'tea' ? 1.761 : 1.28)) < 0.015);
    const still = await asset('companion-v11-' + pose + '.webp');
    assert.equal(still.toString('ascii', 8, 12), 'WEBP');
  }
  assert.ok(teaSpoutLocal(parts.manifest).distanceTo(new T.Vector3(-0.093725, 1.1257, 0.505929)) < 1e-5);
  assert.equal(files.length, 2);
});

test('raw V11 recovers from a missing gzip, then the original can cover an unavailable V11', async t => {
  t.mock.method(console, 'warn', () => {});
  const files = localAssets(t, name => name.endsWith('.gz') || (name === 'companion-v11.bin' && files.length > 3));
  const raw = await loadPreferredSculpt('raw/', 'v11');
  assert.equal(raw.manifest.generator, 'blender-v11-lamplight');
  assert.deepEqual(files, ['companion-v11.json', manifest.compressed.file, 'companion-v11.bin']);
  const original = await loadPreferredSculpt('legacy/', 'v11');
  assert.ok(original);
  assert.ok(!original.manifest.includesProps);
  assert.equal(files.at(-1), 'companion.bin');
});

test('V10, the original and the procedural fallback can each be assembled without V11', async t => {
  localAssets(t);
  for (const parts of [await loadSculpt('legacy/', 'v10'), await loadSculpt('old/'), null]) {
    for (const pose of poses) {
      const actor = assemble(parts, pose);
      assert.ok(actor.children.length > 0);
      assert.ok(actor.children.every(mesh => mesh.geometry.attributes.position.count > 0));
    }
  }
});
