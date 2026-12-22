// Mahjong Soul lobby client: token login and the contest requests the tracker needs.
// Adapted from mahjong-review/mjsoul-to-tenhou/mjsoul-fetch.mjs.
import { randomUUID } from 'node:crypto';
import * as mjs from './proto.mjs';

const NEEDED = [
    'ReqFetchCustomizedContestByContestId', 'ResFetchCustomizedContestByContestId',
    'ReqFetchCustomizedContestGameRecords', 'ResFetchCustomizedContestGameRecords',
    'ReqEnterCustomizedContest', 'ResEnterCustomizedContest',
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

    // The tournament's scoring rules, from its settings (the same ones the game shows).
    async rules(uniqueId) {
        const res = check(await this.conn.call('enterCustomizedContest', 'ReqEnterCustomizedContest',
            'ResEnterCustomizedContest', { unique_id: uniqueId, lang: 'en' }), 'Tournament rules');
        try { await this.conn.call('leaveCustomizedContest', 'ReqCommon', 'ResCommon', {}); } catch { /* not needed */ }
        const rules = rulesFromDetail(res.detail_info);
        if (rules) this.log('Tournament settings: ' + JSON.stringify({ mode: res.detail_info.game_mode.mode, ...res.detail_info.game_mode.detail_rule }));
        return rules && { ...rules, game: gameRulesFromDetail(res.detail_info) };
    }

    // One page of finished games, newest first. Returns { nextIndex, games }.
    // lastIndex 0 (the newest page) is left out of the request by the encoder; sent as an
    // explicit 0, the server would answer with no records.
    async gameRecords(uniqueId, lastIndex = 0) {
        const res = check(await this.conn.call('fetchCustomizedContestGameRecords',
            'ReqFetchCustomizedContestGameRecords', 'ResFetchCustomizedContestGameRecords',
            { unique_id: uniqueId, last_index: lastIndex }), 'Game records');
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

// CustomizedContestDetail.rank_rule -> how the tournament ranks players, as the game's own
// client reads it (EMatchSortwayServerId / convertIndexToSortway in code.js):
//   0 none; 1, 2, 102..110 total of the last 3, 5, 2..10 games;
//   12..15, 206..210 best total of 2..5, 6..10 games in a row; 301 team total.
export function rankRuleInfo(rankRule) {
    const v = Number(rankRule) || 0;
    if (v === 1) return { kind: 'recent', games: 3 };
    if (v === 2) return { kind: 'recent', games: 5 };
    if (v >= 102 && v <= 110) return { kind: 'recent', games: v - 100 };
    if (v >= 12 && v <= 15) return { kind: 'series', games: v - 10 };
    if (v >= 206 && v <= 210) return { kind: 'series', games: v - 200 };
    if (v === 301) return { kind: 'team', games: 0 };
    return { kind: 'none', games: 0 };
}

// CustomizedContestDetail -> the rules that don't affect the score calculation, for the About page.
// A setting the server leaves out is 0 or off, as in proto3. GameDetailRule: fandian = points 1st
// needs for the game to end; can_jifei = the game ends when someone drops below 0; dora_count = red
// fives; shiduan = open tanyao; fanfu = minimum han; have_toutiao = head bump (only the first
// player in turn order wins); have_sanjiahele = a triple ron aborts the hand.
// Checked against the game's own rules screen and setup form (code.js 0.11.252).
export function gameRulesFromDetail(detail) {
    const mode = detail && detail.game_mode;
    const r = mode && mode.detail_rule;
    if (!r) return null;
    const fourPlayer = mode.mode < 10;
    const specialMode = r.dora3_mode ? 'DoraDorara' : r.chuanma ? 'Bloodshed Skirmish'
        : r.wanxiangxiuluo_mode ? 'Limitless Asura' : r.xuezhandaodi ? 'Battle of Asura' : null;
    const ownRules = specialMode && !r.dora3_mode;
    return {
        length: { 1: 'East', 2: 'South' }[mode.mode % 10] || null,
        targetPoints: r.fandian || 0,
        bust: !!r.can_jifei,
        redFives: r.dora_count || 0,
        openTanyao: !!r.shiduan,
        minHan: r.fanfu || 1,
        headBump: !!r.have_toutiao,
        tripleRonAborts: !!r.have_sanjiahele,
        thinkingTime: [r.time_fixed || 0, r.time_add || 0], // seconds per turn, extra per hand
        extraRound: !!r.have_nanruxiru, // play goes on when nobody has the target points
        // The special modes other than DoraDorara have their own rules: the game's own rules screen
        // then leaves out the detailed settings below, though the server still sends their defaults.
        specialMode,
        hands: ownRules ? null : {
            kiriage: !!r.have_qieshangmanguan,
            ippatsu: !!r.have_yifa,
            uraDora: !!r.have_li_dora,
            openKanDoraAtOnce: !!r.ming_dora_immediately_open,
            combinedYakuman: fourPlayer ? !r.disable_composite_yakuman : !r.disable_multi_yukaman,
            countedYakuman: !r.disable_leijiyiman,
            ...(fourPlayer && { // only offered for four players
                doubleYakuman: !r.disable_double_yakuman,
                renhou: ['off', 'mangan', 'yakuman'][r.enable_renhe || 0] || 'off',
                pao: ['daisangen, daisuushi', 'daisangen, daisuushi, suukantsu', 'off'][r.enable_baopai_extend_settings || 0] || 'off',
                swapCalling: !!r.enable_shiti,
                riichiWithoutDraw: !!r.enable_nontsumo_liqi,
                doubleWindFu: r.disable_double_wind_four_fu ? 2 : 4,
                kokushiRobsClosedKan: !r.disable_angang_guoshi,
                localYaku: !!r.guyi_mode,
            }),
        },
        draws: ownRules ? null : {
            nagashiMangan: !!r.have_liujumanguan,
            abortive: [['four winds', fourPlayer && r.have_sifenglianda], ['four kans', r.have_sigangsanle],
                ['four riichi', fourPlayer && r.have_sijializhi], ['nine terminals', r.have_jiuzhongjiupai],
                ['triple ron', fourPlayer && r.have_sanjiahele]].filter(x => x[1]).map(x => x[0]),
            dealerRepeats: [['win', r.have_helelianzhuang], ['tenpai', r.have_tingpailianzhuang]].filter(x => x[1]).map(x => x[0]),
            dealerEnds: [['win', r.have_helezhongju], ['tenpai', r.have_tingpaizhongju]].filter(x => x[1]).map(x => x[0]),
        },
    };
}

// CustomizedContestDetail -> { players, uma, startingPoints, returnPoints, rankRule?, streakLength? }.
// streakLength is set when the tournament ranks by best N games in a row.
// GameDetailRule: init_point = starting points; jingsuanyuandian = the points scores are measured
// from (return points: oka is the difference x players, paid to 1st); shunweima_2..4 = uma for
// 2nd..4th in thousands, 1st getting the rest. fandian is the points 1st needs to end the game,
// not part of the score. Modes 11 and up are three-player.
export function rulesFromDetail(detail) {
    const mode = detail && detail.game_mode;
    const r = mode && mode.detail_rule;
    if (!r) return null;
    const players = mode.mode >= 11 ? 3 : 4;
    const startingPoints = r.init_point || (players === 3 ? 35000 : 25000);
    const returnPoints = r.jingsuanyuandian || startingPoints;
    const lower = [r.shunweima_2, r.shunweima_3, r.shunweima_4].slice(0, players - 1).map(v => Number(v) || 0);
    const first = -lower.reduce((a, b) => a + b, 0);
    const rules = { players, uma: [first, ...lower], startingPoints, returnPoints };
    if (detail.rank_rule) {
        rules.rankRule = detail.rank_rule;
        const rank = rankRuleInfo(detail.rank_rule);
        if (rank.kind === 'series') rules.streakLength = rank.games;
    }
    return rules;
}
