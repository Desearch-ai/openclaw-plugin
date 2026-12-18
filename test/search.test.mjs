import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { search, parseResults } from '../dist/search.js';
import plugin, { createDesearchProvider } from '../dist/index.js';
const reply = data => ({ content: [{ type: 'text', text: JSON.stringify({ data }) }] });

test('registers the declared native web_search provider', () => {
  let registered;
  plugin.register({ registerWebSearchProvider(value) { registered = value; } });
  assert.equal(registered.id, 'desearch');
  assert.equal(registered.createTool({}).annotations.readOnlyHint, true);
});
test('maps MCP web results, filters invalid URLs, and limits count', async () => {
  const output = await search({ query: ' example ', count: 1 }, 'test', undefined, async query => {
    assert.equal(query, 'example');
    return reply([{ title: 'Bad', link: 'javascript:bad()' }, { title: 'Example', link: 'https://example.com', snippet: 'Text' }, { title: 'Other', link: 'https://example.org' }]);
  });
  assert.equal(output.kind, 'results');
  assert.equal(output.count, 1);
  assert.equal(output.results[0].url, 'https://example.com');
  assert.equal(output.externalContent.untrusted, true);
  assert.match(output.results[0].title, /EXTERNAL_UNTRUSTED_CONTENT/);
  assert.match(output.results[0].snippet, /EXTERNAL_UNTRUSTED_CONTENT/);
});
test('supports empty results without inventing matches', () => assert.deepEqual(parseResults(reply([]), 5), []));
test('rejects invalid input before calling MCP', async () => {
  for (const args of [{ query: '' }, { query: ' ' }, { query: 'x'.repeat(2001) }, { query: 'ok', count: 0 }, { query: 'ok', count: 11 }, { query: 'ok', count: 1.5 }, { query: 'ok', country: 'DE' }]) {
    await assert.rejects(search(args, 'test', undefined, async () => assert.fail('must not call')));
  }
});
test('missing credentials do not make a request', async () => {
  const output = await search({ query: 'example' }, undefined, undefined, async () => assert.fail('must not call'));
  assert.equal(output.kind, 'error');
});
test('redacts transport, auth and MCP error paths with an in-memory canary', async () => {
  const canary = randomBytes(32).toString('hex');
  const failures = [async () => { throw new Error(`Authorization ${canary}`); }, async () => ({ isError: true, content: [{ type: 'text', text: canary }] }), async () => ({ content: [{ type: 'text', text: canary }] })];
  for (const call of failures) {
    const output = await search({ query: 'example' }, canary, undefined, call);
    assert.equal(output.kind, 'error');
    assert.ok(!JSON.stringify(output).includes(canary));
  }
});
test('cancellation and stale callers never start a request', async () => {
  for (const context of [{ signal: AbortSignal.abort() }, { assertCurrent() { throw new Error('stale'); } }]) {
    const output = await search({ query: 'example' }, 'test', context, async () => assert.fail('must not call'));
    assert.equal(output.kind, 'error');
  }
});
test('passes a bounded abort signal and cancels a completed stale request', async () => {
  const controller = new AbortController();
  const output = await search({ query: 'example' }, 'test', { signal: controller.signal }, async (_q, _k, signal) => {
    assert.ok(signal instanceof AbortSignal);
    controller.abort();
    return reply([]);
  });
  assert.equal(output.kind, 'error');
});
test('credential hooks round-trip their documented config paths', () => {
  const provider = createDesearchProvider();
  const config = {};
  provider.setConfiguredCredentialValue(config, 'test');
  assert.equal(provider.getConfiguredCredentialValue(config), 'test');
  const searchConfig = {};
  provider.setCredentialValue(searchConfig, 'test');
  assert.equal(provider.getCredentialValue(searchConfig), 'test');
});
test('package metadata uses the ClawHub scoped id and the declared plugin id', async () => {
  const { readFile } = await import('node:fs/promises');
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  const manifest = JSON.parse(await readFile(new URL('../openclaw.plugin.json', import.meta.url), 'utf8'));
  assert.equal(pkg.name, '@desearch-ai/openclaw-plugin');
  assert.equal(pkg.version, '0.1.2');
  assert.equal(manifest.id, 'desearch-web-search');
  assert.deepEqual(manifest.contracts.webSearchProviders, ['desearch']);
});
test('every desearch.ai link carries utm_source=clawhub and utm_medium=referral', async () => {
  const { readFile } = await import('node:fs/promises');
  const files = ['../README.md', '../package.json', '../dist/index.js', '../dist/search.js'];
  let seen = 0;
  for (const f of files) {
    const text = await readFile(new URL(f, import.meta.url), 'utf8');
    for (const url of text.match(/https:\/\/(?:console\.)?desearch\.ai[^\s)'"`]*/g) ?? []) {
      seen++;
      assert.match(url, /[?&]utm_source=clawhub&utm_medium=referral$/, url);
    }
  }
  assert.ok(seen >= 5);
});
test('maps search-api results with highlights as snippets', async () => {
  const output = await search({ query: 'example', count: 2 }, 'test', undefined, async () => ({ content: [
    { type: 'text', text: JSON.stringify({ results: [{ title: 'A', url: 'https://a.example', highlights: ['x'.repeat(800)] }, { title: 'B', url: 'https://b.example' }, { title: 'C', url: 'https://c.example' }] }) },
    { type: 'text', text: 'Cost line' }] }));
  assert.equal(output.kind, 'results');
  assert.equal(output.count, 2);
  assert.equal(output.results[0].url, 'https://a.example');
  assert.match(output.results[0].snippet, /x{500}/);
  assert.doesNotMatch(output.results[0].snippet, /x{501}/);
  assert.equal(output.results[1].snippet, undefined);
});
