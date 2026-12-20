import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchNewTweetsForUser } from '../lib/social/x-provider';

const window = { username: 'desk', sinceUnixSeconds: 100, untilUnixSeconds: 200 };

test('the X collector only reads one page and records the actual provider', async (t) => {
  const original = process.env;
  process.env = { ...original, X_SIGNALS_PROVIDER: 'blipbird', BLIPBIRD_API_KEY: 'new', TWITTERAPI_IO_KEY: 'old' };
  t.after(() => { process.env = original; });
  const tweet = { id: '7', text: 'news', createdAt: '2026-12-19T10:00:00Z' };
  const request = t.mock.method(globalThis, 'fetch', async () => Response.json({
    tweets: [tweet, tweet, { ...tweet, id: '8', isReply: true }],
    has_next_page: true,
    next_cursor: 'unused',
  }));

  const posts = await fetchNewTweetsForUser(window);
  assert.deepEqual(posts, [{ ...tweet, authorUsername: 'desk', provider: 'blipbird' }]);
  assert.equal(request.mock.callCount(), 1);
  const [address, options] = request.mock.calls[0].arguments;
  const url = new URL(String(address));
  assert.equal(url.origin + url.pathname, 'https://api.blipbird.com/twitter/tweet/advanced_search');
  assert.equal(url.searchParams.get('query'), 'from:desk -filter:replies since_time:100 until_time:200');
  assert.equal(url.searchParams.get('queryType'), 'Latest');
  assert.deepEqual(options?.headers, { 'X-API-Key': 'new' });
  assert.equal(options?.redirect, 'error');

  delete process.env.X_SIGNALS_PROVIDER;
  assert.equal((await fetchNewTweetsForUser(window))[0].provider, 'twitterapi.io');
  const [legacy, init] = request.mock.calls[1].arguments;
  assert.equal(new URL(String(legacy)).origin, 'https://api.twitterapi.io');
  assert.deepEqual(init?.headers, { 'X-API-Key': 'old' });
});

test('a missing key or failed search never falls back to a different host', async (t) => {
  const original = process.env;
  process.env = { ...original, X_SIGNALS_PROVIDER: 'blipbird', TWITTERAPI_IO_KEY: 'old', BLIPBIRD_API_KEY: '' };
  t.after(() => { process.env = original; });
  t.mock.method(console, 'error', () => {});
  const request = t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 429 }));
  assert.deepEqual(await fetchNewTweetsForUser(window), []);
  assert.equal(request.mock.callCount(), 0);
  process.env.BLIPBIRD_API_KEY = 'new';
  assert.deepEqual(await fetchNewTweetsForUser(window), []);
  assert.equal(request.mock.callCount(), 1);
});
