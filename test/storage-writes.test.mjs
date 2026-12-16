import test from 'node:test'
import assert from 'node:assert/strict'
import { makeStorage } from '../storage.js'

function runtime(t, methods) {
  const previous = globalThis.window
  globalThis.window = { mobius: { storage: methods } }
  t.after(() => {
    if (previous === undefined) delete globalThis.window
    else globalThis.window = previous
  })
  return makeStorage(1, 'fixture')
}

test('an artifact cannot acknowledge a refused write through the legacy save result', async t => {
  const storage = runtime(t, {
    async set() { return { synced: true } },
    async durableWrite() { throw new Error('quota exceeded') },
  })
  await assert.rejects(storage.artifactDataSet('page', 'counter', 7), /quota exceeded/)
})

test('string values use JSON storage even when the durable writer would infer text', async t => {
  const writes = []
  const storage = runtime(t, {
    async set() { return { queued: true } },
    async durableWrite(path, value, options) {
      writes.push([path, value, options.kind])
      return { durability: 'queued' }
    },
  })
  await storage.artifactDataSet('page', 'label', 'draft')
  assert.deepEqual(writes, [['artifact-data/page/label.json', 'draft', 'json']])
})

test('a runtime without durable writes still stores the original JSON value', async t => {
  const storage = runtime(t, {
    async set(path, value) {
      assert.equal(path, 'artifact-data/page/counter.json')
      assert.equal(value, 0)
      return { synced: true }
    },
  })
  await storage.artifactDataSet('page', 'counter', 0)
})

test('JSON writes distinguish a queued edit from one the server has confirmed', async t => {
  const storage = runtime(t, {
    async set(_, value) { return { [value]: true } },
    async durableWrite(_, value) { return { durability: value } },
  })
  assert.deepEqual(await storage.setJSON('page.json', 'queued'), { queued: true })
  assert.deepEqual(await storage.setJSON('page.json', 'synced'), { synced: true })
})
