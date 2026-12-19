import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { publishConfig, dataFiles, publish, restoreDb } from '../src/publish.mjs';
import { openDb } from '../src/db.mjs';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

// Answers GitHub API calls from a table of handlers, and records them.
function fakeGitHub(handlers) {
    const calls = [];
    globalThis.fetch = async (url, opts = {}) => {
        const path = url.replace('https://api.github.com/repos/o/r', '');
        const call = { method: opts.method, path, body: opts.body ? JSON.parse(opts.body) : null, headers: opts.headers };
        calls.push(call);
        const h = handlers[`${opts.method} ${path.split('?')[0]}`];
        const [status, body] = h ? h(call) : [404, 'not found'];
        if (status === 204) return new Response(null, { status });
        return new Response(typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body), { status });
    };
    return calls;
}

const pub = publishConfig({ PUBLISH_REPO: 'o/r', PUBLISH_TOKEN: 't' });

test('publishing is off without both a repo and a token', () => {
    assert.equal(publishConfig({}), null);
    assert.equal(publishConfig({ PUBLISH_REPO: 'o/r' }), null);
    assert.equal(pub.branch, 'data');
});

test('publish replaces the branch with one parentless commit, then asks for a deploy', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pub-'));
    mkdirSync(join(dir, 'out', 'data'), { recursive: true });
    writeFileSync(join(dir, 'snap'), 'db');
    writeFileSync(join(dir, 'out', 'tournaments.json'), '{}');
    writeFileSync(join(dir, 'out', 'data', '5.json'), '{"a":1}');
    let n = 0;
    const calls = fakeGitHub({
        'POST /git/blobs': () => [201, { sha: 'blob' + n++ }],
        'POST /git/trees': () => [201, { sha: 'tree1' }],
        'POST /git/commits': () => [201, { sha: 'commit1' }],
        'PATCH /git/refs/heads/data': () => [422, 'Reference does not exist'],
        'POST /git/refs': () => [201, {}],
        'POST /dispatches': () => [204, ''],
    });
    const sha = await publish(pub, dataFiles(join(dir, 'snap'), join(dir, 'out')), 'msg');
    assert.equal(sha, 'commit1');
    const tree = calls.find(c => c.path === '/git/trees').body.tree;
    assert.deepEqual(tree.map(t => t.path), ['tracker.sqlite', 'tournaments.json', 'data/5.json']);
    assert.equal(Buffer.from(calls[0].body.content, 'base64').toString(), 'db');
    const commit = calls.find(c => c.path === '/git/commits').body;
    assert.deepEqual(commit.parents, []);
    assert.equal(commit.author.email, 'tracker@invalid');
    assert.deepEqual(calls.find(c => c.path === '/git/refs').body, { ref: 'refs/heads/data', sha: 'commit1' });
    assert.deepEqual(calls.at(-1).body, { event_type: 'standings' });
    assert.equal(calls[0].headers.authorization, 'Bearer t');
});

test('publish stops on an API error before asking for a deploy', async () => {
    const calls = fakeGitHub({ 'POST /git/blobs': () => [401, 'Bad credentials'] });
    const dir = mkdtempSync(join(tmpdir(), 'pub-'));
    writeFileSync(join(dir, 'f'), 'x');
    await assert.rejects(publish(pub, [{ path: 'f', file: join(dir, 'f') }], 'm'), /401/);
    assert.equal(calls.length, 1);
});

test('restoreDb writes the branch copy, or reports there is none', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pub-'));
    fakeGitHub({ 'GET /contents/tracker.sqlite': () => [200, new Uint8Array([1, 2, 3])] });
    assert.equal(await restoreDb(pub, join(dir, 'sub', 'db.sqlite')), true);
    assert.deepEqual([...readFileSync(join(dir, 'sub', 'db.sqlite'))], [1, 2, 3]);
    fakeGitHub({ 'GET ': () => [200, {}] }); // repo visible, no data branch yet
    assert.equal(await restoreDb(pub, join(dir, 'other.sqlite')), false);
});

test('restoreDb refuses to start over when it cannot tell the branch is new', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pub-'));
    fakeGitHub({}); // token can't see the repo
    await assert.rejects(restoreDb(pub, join(dir, 'a.sqlite')), /404/);
    fakeGitHub({ 'GET ': () => [200, {}], 'GET /branches/data': () => [200, {}] }); // branch without the file
    await assert.rejects(restoreDb(pub, join(dir, 'a.sqlite')), /not starting over/);
});

test('a snapshot holds everything written so far', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pub-'));
    const db = openDb(join(dir, 'live.sqlite'));
    db.setMeta('k', 'v');
    db.snapshot(join(dir, 'snap.sqlite'));
    db.setMeta('k', 'v2');
    db.snapshot(join(dir, 'snap.sqlite')); // overwrites the last one
    db.close();
    const copy = openDb(join(dir, 'snap.sqlite'));
    assert.equal(copy.meta('k'), 'v2');
    copy.close();
});
