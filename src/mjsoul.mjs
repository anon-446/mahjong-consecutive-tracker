// Mahjong Soul lobby client: token login and the two contest requests the tracker needs.
// Adapted from mahjong-review/mjsoul-to-tenhou/mjsoul-fetch.mjs.
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';

const mjs = createRequire(import.meta.url)('../vendor/mjs2tenhou.cjs');

const NEEDED = [
    'ReqFetchCustomizedContestByContestId', 'ResFetchCustomizedContestByContestId',
    'ReqFetchCustomizedContestGameRecords', 'ResFetchCustomizedContestGameRecords',
];

class Connection {
    constructor(url, types) {
        this.url = url;
        this.types = types;
        this.index = 0;
        this.waiting = new Map();
        this.open_ = false;
    }
    open() {
        return new Promise((ok, fail) => {
            this.ws = new WebSocket(this.url);
            this.ws.binaryType = 'arraybuffer';
            this.ws.onopen = () => { this.open_ = true; ok(); };
            this.ws.onerror = e => fail(new Error('Could not connect to ' + this.url + ': ' + (e.message || 'error')));
            this.ws.onmessage = ev => this.onMessage(new Uint8Array(ev.data));
            this.ws.onclose = () => {
                this.open_ = false;
                for (const [, w] of this.waiting) w.fail(new Error('connection closed'));
                this.waiting.clear();
            };
        });
    }
    get isOpen() { return this.open_; }
    onMessage(b) {
        if (b[0] !== 3) return; // server notifications are ignored
        const index = b[1] | (b[2] << 8);
        const w = this.waiting.get(index);
        if (!w) return;
        this.waiting.delete(index);
        w.ok(mjs.decodeMessage(this.types, '.lq.Wrapper', b.subarray(3)).data);
    }
    call(method, reqType, resType, body, extra = null) {
        this.index = (this.index % 60000) + 1;
        const index = this.index;
        let data = mjs.encodeMessage(this.types, '.lq.' + reqType, body);
        if (extra) data = new Uint8Array([...data, ...extra]);
        const wrapper = mjs.encodeMessage(this.types, '.lq.Wrapper', {
            name: '.lq.' + (method.includes('.') ? method : 'Lobby.' + method), data });
        const frame = new Uint8Array(3 + wrapper.length);
        frame.set([2, index & 0xff, index >> 8]);
        frame.set(wrapper, 3);
        return new Promise((ok, fail) => {
            const timer = setTimeout(() => { this.waiting.delete(index); fail(new Error(method + ' timed out')); }, 30000);
            this.waiting.set(index, {
                ok: d => { clearTimeout(timer); ok(mjs.decodeMessage(this.types, '.lq.' + resType, d)); },
                fail: e => { clearTimeout(timer); fail(e); },
            });
            this.ws.send(frame);
        });
    }
    close() { try { this.ws.close(); } catch (_) { /* already closed */ } this.open_ = false; }
}

function check(res, what) {
    if (res.error && res.error.code) throw new Error(`${what} refused (Mahjong Soul error ${res.error.code})`);
    return res;
}

export class MjsClient {
    constructor(cfg, log = console.error) {
        this.cfg = cfg;
        this.log = log;
        this.conn = null;
    }

    get connected() { return !!(this.conn && this.conn.isOpen); }

    async gatewayUrl(schema) {
        if (this.cfg.gateway) return this.cfg.gateway;
        const r = await fetch(`${this.cfg.base}/v${schema.version}/config.json`);
        const config = await r.json();
        const urls = (config.ip[0].gateways || []).map(g => g.url);
        if (!urls.length) throw new Error('No gateway in the site config; set MJS_GATEWAY.');
        return urls[0].replace(/^http/, 'ws').replace(/\/$/, '') + '/gateway';
    }

    async connect() {
        this.close();
        if (!this.cfg.token) throw new Error('No MJS_ACCESS_TOKEN: put it in mjsoul.env (see README.md).');
        const schema = this.schema = await mjs.loadSchema(this.cfg.base);
        const missing = NEEDED.filter(t => !schema.types['.lq.' + t]);
        if (missing.length) throw new Error('The game schema no longer has: ' + missing.join(', '));
        const conn = new Connection(await this.gatewayUrl(schema), schema.types);
        await conn.open();
        // The web client opens a route before logging in; without it the login is refused (error 151).
        // Field 6 ("Web") is what the client sends; it is not in the published schema.
        const route = await conn.call('Route.requestConnection', 'ReqRequestConnection', 'ResRequestConnection',
            { type: 1, route_id: this.cfg.routeId, timestamp: Date.now() }, [0x32, 3, 0x57, 0x65, 0x62]);
        if (route.error && route.error.code) this.log(`Route request answered with error ${route.error.code}; logging in anyway.`);
        const login = await conn.call('oauth2Login', 'ReqOauth2Login', 'ResLogin', {
            type: this.cfg.loginType,
            access_token: this.cfg.token,
            reconnect: false,
            device: { platform: 'pc', hardware: 'pc', os: 'windows', os_version: 'win10', is_browser: true,
                software: 'Chrome', sale_platform: 'web' },
            random_key: randomUUID(),
            client_version: { resource: schema.version },
            gen_access_token: false,
            currency_platforms: [2, 6, 8, 10, 11],
            client_version_string: schema.clientVersion,
        });
        if (login.error && login.error.code) {
            conn.close();
            const err = new Error(`Login refused (Mahjong Soul error ${login.error.code}). The token has probably expired.`);
            err.fatal = true;
            throw err;
        }
        this.conn = conn;
        this.log(`Logged in as ${login.account ? login.account.nickname : login.account_id}.`);
    }

    async contest(contestId) {
        const res = check(await this.conn.call('fetchCustomizedContestByContestId',
            'ReqFetchCustomizedContestByContestId', 'ResFetchCustomizedContestByContestId',
            { contest_id: contestId, lang: 'en' }), `Contest ${contestId}`);
        const info = res.contest_info;
        if (!info || !info.unique_id) throw new Error(`No tournament with ID ${contestId}.`);
        return { uniqueId: info.unique_id, contestId: info.contest_id || contestId, name: info.contest_name || '' };
    }

    // One page of finished games, newest first. Returns { nextIndex, games }.
    // For the first page leave last_index out: the encoder writes an explicit 0, which the
    // server reads as "records before index 0" and answers with an empty list.
    async gameRecords(uniqueId, lastIndex = 0) {
        const req = { unique_id: uniqueId };
        if (lastIndex) req.last_index = lastIndex;
        const res = check(await this.conn.call('fetchCustomizedContestGameRecords',
            'ReqFetchCustomizedContestGameRecords', 'ResFetchCustomizedContestGameRecords',
            req), 'Game records');
        return { nextIndex: res.next_index || 0, games: (res.record_list || []).map(toGame) };
    }

    close() {
        if (this.conn) this.conn.close();
        this.conn = null;
    }
}

// RecordGame -> { uuid, startTime, endTime, results: [{ seat, accountId, nickname, points, serverTotalPoint }] }
export function toGame(rec) {
    const bySeat = new Map((rec.accounts || []).map(a => [a.seat || 0, a]));
    const results = ((rec.result && rec.result.players) || []).map(p => {
        const seat = p.seat || 0;
        const acc = bySeat.get(seat);
        return {
            seat,
            accountId: acc ? acc.account_id : 0,
            nickname: acc ? acc.nickname : 'AI',
            points: p.part_point_1,
            serverTotalPoint: p.total_point,
        };
    });
    return { uuid: rec.uuid, startTime: rec.start_time, endTime: rec.end_time, results };
}
