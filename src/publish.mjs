// Publishing for the Docker image: saves the database and standings to the repo's `data` branch
// through GitHub's REST API (no git needed), then asks the repo's track workflow to deploy the
// site with them. Used when PUBLISH_REPO and PUBLISH_TOKEN are set.
//
// PUBLISH_TOKEN: a fine-grained token for that one repo with "Contents: Read and write", which
// covers both the branch update and the deploy request (repository_dispatch).
import { readFileSync, readdirSync, writeFileSync, renameSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';

const API = 'https://api.github.com';

export function publishConfig(env) {
    if (!env.PUBLISH_REPO || !env.PUBLISH_TOKEN) return null;
    return {
        repo: env.PUBLISH_REPO,                 // owner/name
        token: env.PUBLISH_TOKEN,
        branch: env.PUBLISH_BRANCH || 'data',
        // who the data commits are by; GitHub would use the token owner's name and email otherwise
        author: {
            name: env.PUBLISH_AUTHOR_NAME || 'tracker',
            email: env.PUBLISH_AUTHOR_EMAIL || 'tracker@invalid',
        },
    };
}

async function gh(pub, method, path, body, accept = 'application/vnd.github+json') {
    const res = await fetch(`${API}/repos/${pub.repo}${path}`, {
        method,
        headers: {
            authorization: `Bearer ${pub.token}`,
            accept,
            'x-github-api-version': '2022-11-28',
            'user-agent': 'mahjong-consecutive-tracker',
            ...(body ? { 'content-type': 'application/json' } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
        const err = new Error(`GitHub ${method} ${path}: ${res.status} ${(await res.text()).slice(0, 200)}`);
        err.status = res.status;
        throw err;
    }
    return res;
}

// The files that go on the data branch, the same layout the workflow publishes:
//   tracker.sqlite, tournaments.json, data/<id>.json
export function dataFiles(snapshotPath, outDir) {
    const files = [{ path: 'tracker.sqlite', file: snapshotPath }, { path: 'tournaments.json', file: join(outDir, 'tournaments.json') }];
    for (const name of readdirSync(join(outDir, 'data')).sort())
        if (name.endsWith('.json')) files.push({ path: 'data/' + name, file: join(outDir, 'data', name) });
    return files;
}

// Replace the branch with one commit holding these files (history stays one commit long).
export async function publish(pub, files, message) {
    const tree = [];
    for (const f of files) {
        const content = readFileSync(f.file).toString('base64');
        const blob = await (await gh(pub, 'POST', '/git/blobs', { content, encoding: 'base64' })).json();
        tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    const t = await (await gh(pub, 'POST', '/git/trees', { tree })).json();
    const now = new Date().toISOString();
    const commit = await (await gh(pub, 'POST', '/git/commits', {
        message, tree: t.sha, parents: [],
        author: { ...pub.author, date: now }, committer: { ...pub.author, date: now },
    })).json();
    try {
        await gh(pub, 'PATCH', `/git/refs/heads/${pub.branch}`, { sha: commit.sha, force: true });
    } catch (err) {
        if (err.status !== 422 && err.status !== 404) throw err; // the branch doesn't exist yet
        await gh(pub, 'POST', '/git/refs', { ref: `refs/heads/${pub.branch}`, sha: commit.sha });
    }
    // a push made through the API starts no workflow by itself, so ask for the deploy
    await gh(pub, 'POST', '/dispatches', { event_type: 'standings' });
    return commit.sha;
}

// On a fresh disk, start from the database on the data branch. Returns true if one was found.
export async function restoreDb(pub, dbPath) {
    let res;
    try {
        res = await gh(pub, 'GET', `/contents/tracker.sqlite?ref=${encodeURIComponent(pub.branch)}`, null,
            'application/vnd.github.raw+json');
    } catch (err) {
        if (err.status !== 404) throw err;
        // Only start a new database when the branch really doesn't exist yet: a token that can't
        // see the repo also gets 404s, and publishing a new database would replace the real one.
        await gh(pub, 'GET', '');
        try {
            await gh(pub, 'GET', `/branches/${encodeURIComponent(pub.branch)}`);
        } catch (e) {
            if (e.status === 404) return false;
            throw e;
        }
        throw new Error(`${pub.repo}@${pub.branch} exists but has no tracker.sqlite; not starting over a new database.`);
    }
    mkdirSync(dirname(dbPath), { recursive: true });
    const tmp = dbPath + '.tmp';
    writeFileSync(tmp, Buffer.from(await res.arrayBuffer()));
    renameSync(tmp, dbPath);
    return existsSync(dbPath);
}
