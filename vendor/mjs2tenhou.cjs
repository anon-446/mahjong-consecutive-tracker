// mjs2tenhou: turn a Mahjong Soul replay into a tenhou.net/6 JSON log.
//
// Paste it into the browser console of the Mahjong Soul web client (see README.md). It
// listens on the game's own connection: when you open a replay in the game, or call
// mjs2tenhou.get('<replay link>'), the record is converted and saved as a .json file.
// No password, token or extra software is involved. It can also be loaded in Node:
//   const { toTenhou } = require('./mjs2tenhou.js')
//
// The conversion (toTenhou and helpers) is adapted from Equim-chan/tensoul convert.js,
// MIT License, Copyright (c) 2021 Equim (https://github.com/Equim-chan/tensoul), which in
// turn credits the "majplus" script from https://repo.riichi.moe/library.html.
// Changes here: no module-level state, names looked up from the game's own tables when
// available, the rule title is prefixed with 雀魂 (as Miai expects for Mahjong Soul logs),
// and a browser front end that reads the record from the game's own WebSocket.

(function (root) {
'use strict';

// Japanese names for yaku, ranks and rooms, taken from tensoul's data.json. Used only
// when the game's own config tables (the global `cfg`) are not available, e.g. in Node.
const FALLBACK = {"fan":{"1":"門前清自摸和","2":"立直","3":"槍槓","4":"嶺上開花","5":"海底摸月","6":"河底撈魚","7":"役牌 白","8":"役牌 發","9":"役牌 中","10":"役牌:自風牌","11":"役牌:場風牌","12":"断幺九","13":"一盃口","14":"平和","15":"混全帯幺九","16":"一気通貫","17":"三色同順","18":"ダブル立直","19":"三色同刻","20":"三槓子","21":"対々和","22":"三暗刻","23":"小三元","24":"混老頭","25":"七対子","26":"純全帯幺九","27":"混一色","28":"二盃口","29":"清一色","30":"一発","31":"ドラ","32":"赤ドラ","33":"裏ドラ","34":"抜きドラ","35":"天和","36":"地和","37":"大三元","38":"四暗刻","39":"字一色","40":"緑一色","41":"清老頭","42":"国士無双","43":"小四喜","44":"四槓子","45":"九蓮宝燈","46":"八連荘","47":"純正九蓮宝燈","48":"四暗刻単騎","49":"国士無双十三面待ち","50":"大四喜","51":"燕返し","52":"槓振り","53":"十二落抬","54":"五門斉","55":"三連刻","56":"一色三順","57":"一筒摸月","58":"九筒撈魚","59":"人和","60":"大車輪","61":"大竹林","62":"大数隣","63":"石の上にも三年","64":"大七星","1000":"根","1001":"嶺上開花","1002":"嶺上放銃","1003":"無番和","1004":"槍槓","1005":"対々和","1006":"清一色","1007":"七対子","1008":"帯幺九","1009":"金勾釣","1010":"清対","1011":"将対","1012":"龍七対","1013":"清七対","1014":"清金勾釣","1015":"清龍七対","1016":"十八羅漢","1017":"清十八羅漢","1018":"天和","1019":"地和","1020":"清幺九","1021":"海底摸月"},"level":{"10101":"初心★1","10102":"初心★2","10103":"初心★3","10201":"雀士★1","10202":"雀士★2","10203":"雀士★3","10301":"雀傑★1","10302":"雀傑★2","10303":"雀傑★3","10401":"雀豪★1","10402":"雀豪★2","10403":"雀豪★3","10501":"雀聖★1","10502":"雀聖★2","10503":"雀聖★3","10601":"魂天","10701":"魂天Lv1","10702":"魂天Lv2","10703":"魂天Lv3","10704":"魂天Lv4","10705":"魂天Lv5","10706":"魂天Lv6","10707":"魂天Lv7","10708":"魂天Lv8","10709":"魂天Lv9","10710":"魂天Lv10","10711":"魂天Lv11","10712":"魂天Lv12","10713":"魂天Lv13","10714":"魂天Lv14","10715":"魂天Lv15","10716":"魂天Lv16","10717":"魂天Lv17","10718":"魂天Lv18","10719":"魂天Lv19","10720":"魂天Lv20","20101":"初心★1","20102":"初心★2","20103":"初心★3","20201":"雀士★1","20202":"雀士★2","20203":"雀士★3","20301":"雀傑★1","20302":"雀傑★2","20303":"雀傑★3","20401":"雀豪★1","20402":"雀豪★2","20403":"雀豪★3","20501":"雀聖★1","20502":"雀聖★2","20503":"雀聖★3","20601":"魂天","20701":"魂天Lv1","20702":"魂天Lv2","20703":"魂天Lv3","20704":"魂天Lv4","20705":"魂天Lv5","20706":"魂天Lv6","20707":"魂天Lv7","20708":"魂天Lv8","20709":"魂天Lv9","20710":"魂天Lv10","20711":"魂天Lv11","20712":"魂天Lv12","20713":"魂天Lv13","20714":"魂天Lv14","20715":"魂天Lv15","20716":"魂天Lv16","20717":"魂天Lv17","20718":"魂天Lv18","20719":"魂天Lv19","20720":"魂天Lv20"},"room":{"1":"銅の間","2":"銅の間","3":"銅の間","4":"銀の間","5":"銀の間","6":"銀の間","7":"金の間","8":"金の間","9":"金の間","10":"玉の間","11":"玉の間","12":"玉の間","13":"乱闘の間","14":"乱闘の間","15":"王座の間","16":"王座の間","17":"銅の間","18":"銅の間","19":"銀の間","20":"銀の間","21":"金の間","22":"金の間","23":"玉の間","24":"玉の間","25":"王座の間","26":"王座の間","29":"交流の間","30":"交流の間","31":"交流の間","32":"交流の間","33":"ドラさんモード","34":"配牌公開","35":"龍の割目","36":"試練の道","37":"","38":"","39":"","40":"修羅の戦","41":"赤血の戦","42":"特別対局","43":"特別対局","44":"明鏡の戦","45":"闇夜の戦","46":"幻界の戦"}};

function lookup(table, id) {
    const g = root.cfg;
    try {
        if (g) {
            if (table === 'fan') {
                const row = g.fan.fan.get ? g.fan.fan.get(id) : g.fan.fan.map_[id];
                if (row && row.name_jp) return row.name_jp;
            } else if (table === 'level') {
                const t = g.level_definition.level_definition;
                const row = t.get ? t.get(id) : t.map_[id];
                if (row && row.full_name_jp) return row.full_name_jp;
            } else if (table === 'room') {
                const t = g.desktop.matchmode;
                const row = t.get ? t.get(id) : t.map_[id];
                if (row && row.room_name_jp !== undefined) return row.room_name_jp;
            }
        }
    } catch (_) { /* fall through */ }
    const v = FALLBACK[table][String(id)];
    return v === undefined ? '' : v;
}

const R = {
    mangan: '満貫', haneman: '跳満', baiman: '倍満', sanbaiman: '三倍満', yakuman: '役満',
    kazoeyakuman: '数え役満', agari: '和了', ryuukyoku: '流局', nagashimangan: '流し満貫',
    suukaikan: '四開槓', sanchahou: '三家和', kyuushukyuuhai: '九種九牌', suufonrenda: '四風連打',
    suuchariichi: '四家立直', fu: '符', han: '飜', points: '点', all: '∀',
    tonpuu: '東喰', hanchan: '南喰', friendly: '友人戦', tournament: '大会戦', sanma: '三', red: '赤',
};

const DAISANGEN = 37; // fan ids that can carry pao
const DAISUUSHI = 50;
const TSUMOGIRI = 60;

const padRight = (a, l, f) => { while (a.length < l) a.push(f); return a; };

// '2m' -> 12, '0p' -> 52 (red five), '7z' -> 47
function tm2t(str) {
    const num = parseInt(str[0]);
    const tcon = { m: 1, p: 2, s: 3, z: 4 };
    return num ? 10 * tcon[str[1]] + num : 50 + tcon[str[1]];
}
function deaka(t) { return 5 === ~~(t / 10) ? 10 * (t % 10) + ~~(t / 10) : t; }
function makeaka(t) { return 5 === t % 10 ? 10 * (t % 10) + ~~(t / 10) : t; }
// seat1 relative to seat0: 0 kamicha, 1 toimen, 2 shimocha
function relativeseating(seat0, seat1) { return (seat0 - seat1 + 4 - 1) % 4; }

function typeName(e) {
    return (e && e.$type && e.$type.name) || (e && e.constructor && e.constructor.name) || '';
}

function toTenhou(record) {
    let TSUMOLOSSOFF = false; // sanma with tsumo loss off (friendly / tournament rules)
    const tlround = x => TSUMOLOSSOFF ? 100 * Math.ceil(x / 100) : 0;

    const WINDS = ['1z', '2z', '3z', '4z'].map(tm2t);
    const DRAGS = ['5z', '6z', '7z', '0z'].map(tm2t);
    let kyoku = null;

    function newKyoku(leaf) {
        const k = {};
        k.nplayers = leaf.scores.length;
        k.round = [4 * leaf.chang + leaf.ju, leaf.ben, leaf.liqibang];
        k.initscores = padRight(Array.from(leaf.scores), 4, 0);
        k.doras = leaf.dora ? [tm2t(leaf.dora)] : Array.from(leaf.doras).map(tm2t);
        k.draws = [[], [], [], []];
        k.discards = [[], [], [], []];
        k.haipais = k.draws.map((_, i) => Array.from(leaf['tiles' + i] || []).map(tm2t));
        // the dealer's 14th tile is written as the first draw
        k.poppedtile = k.haipais[leaf.ju].pop();
        k.draws[leaf.ju].push(k.poppedtile);
        k.dealerseat = leaf.ju;
        k.ldseat = -1;
        k.nriichi = 0;
        k.priichi = false;
        k.nkan = 0;
        k.nowinds = [0, 0, 0, 0];
        k.nodrags = [0, 0, 0, 0];
        k.paowind = -1;
        k.paodrag = -1;
        return k;
    }
    function dump(uras) {
        const entry = [kyoku.round, kyoku.initscores, kyoku.doras, uras];
        kyoku.haipais.forEach((f, i) => { entry.push(f, kyoku.draws[i], kyoku.discards[i]); });
        return entry;
    }
    function countpao(tile, owner, feeder) {
        if (WINDS.includes(tile)) { if (4 === ++kyoku.nowinds[owner]) kyoku.paowind = feeder; }
        else if (DRAGS.includes(tile)) { if (3 === ++kyoku.nodrags[owner]) kyoku.paodrag = feeder; }
    }
    function settleRiichi() {
        if (kyoku.priichi) { kyoku.priichi = false; kyoku.nriichi++; }
    }

    function parsehule(h, isHeadBump) {
        const res = [h.seat, h.zimo ? h.seat : kyoku.ldseat, h.seat];
        let delta = [];
        let points = 0;
        const rp = isHeadBump ? 1000 * (kyoku.nriichi + kyoku.round[2]) : 0;
        const hb = isHeadBump ? 100 * kyoku.round[1] : 0;
        let pao = false, liableseat = -1, liablefor = 0;
        const fans = Array.from(h.fans || []);

        if (h.yiman) {
            fans.forEach(e => {
                if (DAISUUSHI === e.id && -1 !== kyoku.paowind) { pao = true; liableseat = kyoku.paowind; liablefor += e.val; }
                else if (DAISANGEN === e.id && -1 !== kyoku.paodrag) { pao = true; liableseat = kyoku.paodrag; liablefor += e.val; }
            });
        }
        if (h.zimo) {
            delta = new Array(kyoku.nplayers).fill(-hb - h.point_zimo_xian - tlround(h.point_zimo_xian / 2));
            if (h.seat === kyoku.dealerseat) {
                delta[h.seat] = rp + (kyoku.nplayers - 1) * (hb + h.point_zimo_xian) + 2 * tlround(h.point_zimo_xian / 2);
                points = h.point_zimo_xian + tlround(h.point_zimo_xian / 2);
            } else {
                delta[h.seat] = rp + hb + h.point_zimo_qin + (kyoku.nplayers - 2) * (hb + h.point_zimo_xian) + 2 * tlround(h.point_zimo_xian / 2);
                delta[kyoku.dealerseat] = -hb - h.point_zimo_qin - tlround(h.point_zimo_xian / 2);
                points = h.point_zimo_xian + '-' + h.point_zimo_qin;
            }
        } else {
            delta = new Array(kyoku.nplayers).fill(0);
            delta[h.seat] = rp + (kyoku.nplayers - 1) * hb + h.point_rong;
            delta[kyoku.ldseat] = -(kyoku.nplayers - 1) * hb - h.point_rong;
            points = h.point_rong;
        }

        const OYA = 0, KO = 1, RON = 2;
        const YSCORE = [[0, 16000, 48000], [16000, 8000, 32000]];
        if (pao) {
            res[2] = liableseat;
            if (h.zimo) {
                if (h.qinjia) {
                    delta[liableseat] -= 2 * hb + liablefor * 2 * YSCORE[OYA][KO] + tlround(liablefor * YSCORE[OYA][KO] / 2);
                    delta.forEach((e, i) => {
                        if (liableseat !== i && h.seat !== i && kyoku.nplayers >= i)
                            delta[i] += hb + liablefor * YSCORE[OYA][KO] + tlround(liablefor * YSCORE[OYA][KO] / 2);
                    });
                    if (3 === kyoku.nplayers) delta[h.seat] += TSUMOLOSSOFF ? 0 : liablefor * YSCORE[OYA][KO];
                } else {
                    delta[liableseat] -= (kyoku.nplayers - 2) * hb + liablefor * (YSCORE[KO][OYA] + YSCORE[KO][KO]) + tlround(liablefor * YSCORE[KO][KO] / 2);
                    delta.forEach((e, i) => {
                        if (liableseat !== i && h.seat !== i && kyoku.nplayers >= i) {
                            if (kyoku.dealerseat === i) delta[i] += hb + liablefor * YSCORE[KO][OYA] + tlround(liablefor * YSCORE[KO][KO] / 2);
                            else delta[i] += hb + liablefor * YSCORE[KO][KO] + tlround(liablefor * YSCORE[KO][KO] / 2);
                        }
                    });
                }
            } else {
                delta[liableseat] -= (kyoku.nplayers - 1) * hb + liablefor * YSCORE[h.qinjia ? OYA : KO][RON] / 2;
                delta[kyoku.ldseat] += (kyoku.nplayers - 1) * hb + liablefor * YSCORE[h.qinjia ? OYA : KO][RON] / 2;
            }
        }
        points += R.points + ((h.zimo && h.qinjia) ? R.all : '');

        const fuhan = h.fu + R.fu + h.count + R.han;
        if (h.yiman) res.push(R.yakuman + points);
        else if (13 <= h.count) res.push(R.kazoeyakuman + points);
        else if (11 <= h.count) res.push(R.sanbaiman + points);
        else if (8 <= h.count) res.push(R.baiman + points);
        else if (6 <= h.count) res.push(R.haneman + points);
        else if (5 <= h.count || (4 <= h.count && 40 <= h.fu) || (3 <= h.count && 70 <= h.fu)) res.push(R.mangan + points);
        else res.push(fuhan + points);

        // Tenhou lists no 0-han entries (Mahjong Soul records 裏ドラ(0飜) for every riichi win).
        fans.filter(e => h.yiman || e.val > 0).forEach(e => res.push(lookup('fan', e.id) + '(' + (h.yiman ? R.yakuman : e.val + R.han) + ')'));
        return [padRight(delta, 4, 0), res];
    }

    function generatelog(mjslog) {
        const log = [];
        mjslog.forEach((e, leafidx) => {
            switch (typeName(e)) {
            case 'RecordNewRound':
                kyoku = newKyoku(e);
                return;
            case 'RecordDiscardTile': {
                let symbol = e.moqie ? TSUMOGIRI : tm2t(e.tile);
                if (e.seat === kyoku.dealerseat && !kyoku.discards[e.seat].length && symbol === kyoku.poppedtile)
                    symbol = TSUMOGIRI;
                if (e.is_liqi) { kyoku.priichi = true; symbol = 'r' + symbol; }
                kyoku.discards[e.seat].push(symbol);
                kyoku.ldseat = e.seat;
                if (e.doras && e.doras.length > kyoku.doras.length) kyoku.doras = Array.from(e.doras).map(tm2t);
                return;
            }
            case 'RecordDealTile':
                settleRiichi();
                if (e.doras && e.doras.length > kyoku.doras.length) kyoku.doras = Array.from(e.doras).map(tm2t);
                kyoku.draws[e.seat].push(tm2t(e.tile));
                return;
            case 'RecordChiPengGang': {
                settleRiichi();
                const tiles = Array.from(e.tiles).map(tm2t);
                if (e.type === 0) { // chi: called tile first
                    kyoku.draws[e.seat].push('c' + tiles[2] + tiles[0] + tiles[1]);
                } else if (e.type === 1) { // pon
                    const idx = relativeseating(e.seat, kyoku.ldseat);
                    countpao(tiles[0], e.seat, kyoku.ldseat);
                    tiles.splice(idx, 0, 'p' + tiles.pop());
                    kyoku.draws[e.seat].push(tiles.join(''));
                } else if (e.type === 2) { // daiminkan
                    const idx = relativeseating(e.seat, kyoku.ldseat);
                    countpao(tiles[0], e.seat, kyoku.ldseat);
                    tiles.splice(2 === idx ? 3 : idx, 0, 'm' + tiles.pop());
                    kyoku.draws[e.seat].push(tiles.join(''));
                    kyoku.discards[e.seat].push(0);
                    kyoku.nkan++;
                } else {
                    throw new Error('Unknown call type ' + e.type + ' at record ' + leafidx);
                }
                return;
            }
            case 'RecordAnGangAddGang': {
                let til = tm2t(e.tiles);
                kyoku.ldseat = e.seat;
                if (e.type === 3) { // ankan
                    countpao(til, e.seat, -1);
                    const same = t => deaka(t) === deaka(til);
                    const ankantiles = kyoku.haipais[e.seat].filter(same)
                        .concat(kyoku.draws[e.seat].filter(t => typeof t === 'number' && same(t)));
                    til = ankantiles.pop();
                    kyoku.discards[e.seat].push(ankantiles.join('') + 'a' + til);
                    kyoku.nkan++;
                } else if (e.type === 2) { // shouminkan
                    const nakis = kyoku.draws[e.seat].filter(w =>
                        typeof w === 'string' && (w.includes('p' + deaka(til)) || w.includes('p' + makeaka(til))));
                    kyoku.discards[e.seat].push(nakis[0].replace(/p/, 'k' + til));
                    kyoku.nkan++;
                } else {
                    throw new Error('Unknown kan type ' + e.type + ' at record ' + leafidx);
                }
                return;
            }
            case 'RecordBaBei': // kita
                kyoku.discards[e.seat].push('f44');
                kyoku.ldseat = e.seat;
                return;
            case 'RecordLiuJu': { // abortive draw
                settleRiichi();
                const entry = dump([]);
                if (1 === e.type) entry.push([R.kyuushukyuuhai]);
                else if (2 === e.type) entry.push([R.suufonrenda]);
                else if (4 === kyoku.nriichi) entry.push([R.suuchariichi]);
                else if (4 <= kyoku.nkan) entry.push([R.suukaikan]);
                else entry.push([R.sanchahou]);
                log.push(entry);
                return;
            }
            case 'RecordNoTile': { // exhaustive draw
                const entry = dump([]);
                const delta = [0, 0, 0, 0];
                const scores = Array.from(e.scores || []);
                if (scores[0] && scores[0].delta_scores && scores[0].delta_scores.length)
                    scores.forEach(f => Array.from(f.delta_scores).forEach((g, i) => { delta[i] += g; }));
                entry.push([e.liujumanguan ? R.nagashimangan : R.ryuukyoku, delta]);
                log.push(entry);
                return;
            }
            case 'RecordHule': {
                const agari = [];
                let ura = [];
                let isHeadBump = true;
                Array.from(e.hules).forEach(f => {
                    if (ura.length < (f.li_doras ? f.li_doras.length : 0)) ura = Array.from(f.li_doras).map(tm2t);
                    agari.push(parsehule(f, isHeadBump));
                    isHeadBump = false;
                });
                const entry = dump(ura);
                entry.push([R.agari].concat(agari.flat()));
                log.push(entry);
                return;
            }
            default:
                // records that do not change the tenhou log (e.g. RecordSelectGap, RecordGangResult) are skipped
                if (root.console) console.warn('mjs2tenhou: skipped ' + typeName(e) + ' (' + leafidx + ')');
            }
        });
        return log;
    }

    const head = record.head;
    const nplayers = head.result.players.length;
    const meta = head.config.meta || {};
    const mode = head.config.mode || {};
    const detail = mode.detail_rule || {};
    let nakas = nplayers - 1;
    let ruledisp = '雀魂';
    let lobby = '';
    const res = {};

    if (3 === nplayers) ruledisp += R.sanma;
    if (meta.mode_id) {
        ruledisp += lookup('room', meta.mode_id);
    } else if (meta.room_id) {
        lobby = ': ' + meta.room_id;
        ruledisp += R.friendly;
        nakas = detail.dora_count;
        TSUMOLOSSOFF = 3 === nplayers ? !detail.have_zimosun : false;
    } else if (meta.contest_uid) {
        lobby = ': ' + meta.contest_uid;
        ruledisp += R.tournament;
        nakas = detail.dora_count;
        TSUMOLOSSOFF = 3 === nplayers ? !detail.have_zimosun : false;
    }
    if (1 === mode.mode || 11 === mode.mode) ruledisp += R.tonpuu;
    else if (2 === mode.mode || 12 === mode.mode) ruledisp += R.hanchan;

    res.ver = '2.3';
    res.ref = head.uuid;
    res.log = generatelog(record.data);
    res.ratingc = 'PF' + nplayers;
    if (!meta.mode_id && !detail.dora_count) {
        res.rule = { disp: ruledisp, aka53: 0, aka52: 0, aka51: 0 };
    } else {
        ruledisp += R.red;
        res.rule = { disp: ruledisp, aka53: 1, aka52: 4 === nakas ? 2 : 1, aka51: 4 === nplayers ? 1 : 0 };
    }
    res.lobby = 0;
    const accounts = Array.from(head.accounts || []);
    res.dan = ['', '', '', ''];
    accounts.forEach(e => { res.dan[e.seat || 0] = lookup('level', e.level && e.level.id); });
    res.rate = [0, 0, 0, 0];
    accounts.forEach(e => { res.rate[e.seat || 0] = (e.level && e.level.score) || 0; });
    res.sx = ['C', 'C', 'C', 'C'];
    res.name = ['AI', 'AI', 'AI', 'AI'];
    accounts.forEach(e => { res.name[e.seat || 0] = e.nickname; });
    if (3 === nplayers) { res.name[3] = ''; res.sx[3] = ''; }
    res.sc = [0, 0, 0, 0, 0, 0, 0, 0];
    Array.from(head.result.players).forEach(e => {
        const seat = e.seat || 0;
        res.sc[2 * seat] = e.part_point_1;
        res.sc[2 * seat + 1] = e.total_point / 1000;
    });
    res.title = [ruledisp + lobby, new Date(Number(head.end_time) * 1000).toUTCString()];
    return res;
}

// Paipu ids: "<uuid>_a<account>" names whose view the link shows; "<id>_<acct>_2" is an
// anonymized link whose uuid must be decoded first.
function decodeLogID(id) {
    const zero = 48, alpha = 97;
    let ret = '';
    for (let i = 0; i < id.length; i++) {
        const code = id.charCodeAt(i);
        let o;
        if (code >= zero && code < zero + 10) o = code - zero;
        else if (code >= alpha && code < alpha + 26) o = code - alpha + 10;
        else { ret += id.charAt(i); continue; }
        o = (o + 55 - i) % 36;
        ret += String.fromCharCode(o < 10 ? o + zero : o + alpha - 10);
    }
    return ret;
}
const decodeAccountID = id => ((id - 1358437 ^ 86216345) - 1117113) / 7;

function parsePaipu(text) {
    text = String(text || '').trim();
    const m = text.match(/[?&]paipu=([^&#\s]+)/);
    if (m) text = decodeURIComponent(m[1]);
    const seps = text.split('_');
    let uuid = seps[0];
    let account = null;
    if (seps.length >= 3 && seps[2] === '2') uuid = decodeLogID(uuid);
    if (seps.length >= 2 && seps[1]) {
        account = seps[1].charAt(0) === 'a' ? decodeAccountID(parseInt(seps[1].substring(1))) : parseInt(seps[1]);
    }
    return { uuid, account };
}

// ---------------------------------------------------------------- protobuf (liqi.json schema)

// The game's message schema (liqi.json) is served by the site itself; it is read once.
let SCHEMA = null;

function schemaTypes(liqi) {
    const types = {};
    const walk = (node, path) => {
        for (const [name, child] of Object.entries(node.nested || {})) {
            const full = path + '.' + name;
            if (child.fields || child.values) types[full] = child;
            walk(child, full);
        }
    };
    walk(liqi, '');
    return types;
}

// Resolve a field's type name the way protobuf does: innermost scope first.
function resolveType(types, scope, name) {
    if (name.startsWith('.')) return name;
    const parts = scope.split('.');
    while (parts.length > 1) {
        const candidate = parts.join('.') + '.' + name;
        if (types[candidate]) return candidate;
        parts.pop();
    }
    return '.' + name;
}

const SCALAR_DEFAULT = { string: '', bytes: new Uint8Array(0), bool: false };
const VARINT_TYPES = new Set(['int32', 'uint32', 'int64', 'uint64', 'sint32', 'sint64', 'bool', 'enum']);

function readVarint(buf, pos) {
    let result = 0n, shift = 0n, byte;
    do {
        if (pos.i >= buf.length) throw new Error('truncated varint');
        byte = buf[pos.i++];
        result |= BigInt(byte & 0x7f) << shift;
        shift += 7n;
    } while (byte & 0x80);
    return result;
}

function decodeMessage(types, typeName, buf) {
    const type = types[typeName];
    if (!type) throw new Error('unknown message type ' + typeName);
    const byId = {};
    const out = { $type: { name: typeName.slice(typeName.lastIndexOf('.') + 1) } };
    for (const [name, field] of Object.entries(type.fields)) {
        byId[field.id] = [name, field];
        if (field.rule === 'repeated') out[name] = [];
        else if (field.type in SCALAR_DEFAULT) out[name] = SCALAR_DEFAULT[field.type];
        else if (!types[resolveType(types, typeName, field.type)] || types[resolveType(types, typeName, field.type)].values) out[name] = 0;
    }
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const pos = { i: 0 };
    const scalar = (ftype, wire) => {
        switch (ftype) {
        case 'float': { const v = view.getFloat32(pos.i, true); pos.i += 4; return v; }
        case 'double': { const v = view.getFloat64(pos.i, true); pos.i += 8; return v; }
        case 'fixed32': { const v = view.getUint32(pos.i, true); pos.i += 4; return v; }
        case 'sfixed32': { const v = view.getInt32(pos.i, true); pos.i += 4; return v; }
        }
        const v = readVarint(buf, pos);
        switch (ftype) {
        case 'int32': return Number(BigInt.asIntN(32, v));
        case 'uint32': return Number(BigInt.asUintN(32, v));
        case 'int64': return Number(BigInt.asIntN(64, v));
        case 'sint32': case 'sint64': return Number((v >> 1n) ^ -(v & 1n));
        case 'bool': return v !== 0n;
        default: return Number(v); // uint64, enums
        }
    };
    while (pos.i < buf.length) {
        const key = Number(readVarint(buf, pos));
        const id = key >>> 3, wire = key & 7;
        const known = byId[id];
        if (!known) { // skip unknown field
            if (wire === 0) readVarint(buf, pos);
            else if (wire === 1) pos.i += 8;
            else if (wire === 2) { const n = Number(readVarint(buf, pos)); pos.i += n; }
            else if (wire === 5) pos.i += 4;
            else throw new Error('unsupported wire type ' + wire);
            continue;
        }
        const [name, field] = known;
        const full = resolveType(types, typeName, field.type);
        const sub = types[full];
        let values;
        if (wire === 2) {
            const n = Number(readVarint(buf, pos));
            const begin = pos.i;
            const chunk = buf.subarray(begin, begin + n);
            pos.i += n;
            if (field.type === 'string') values = [new TextDecoder().decode(chunk)];
            else if (field.type === 'bytes') values = [chunk.slice()];
            else if (sub && sub.fields) values = [decodeMessage(types, full, chunk)];
            else { // packed repeated numbers
                const after = pos.i;
                values = [];
                pos.i = begin;
                while (pos.i < begin + n) values.push(scalar(sub && sub.values ? 'enum' : field.type, 0));
                pos.i = after;
            }
        } else {
            values = [scalar(sub && sub.values ? 'enum' : field.type, wire)];
        }
        if (field.rule === 'repeated') out[name].push(...values);
        else out[name] = values[values.length - 1];
    }
    return out;
}

function encodeVarint(n, out) {
    n = BigInt(n);
    do {
        let byte = Number(n & 0x7fn);
        n >>= 7n;
        if (n) byte |= 0x80;
        out.push(byte);
    } while (n);
}
// Encode a message whose fields are all strings or bytes: [[fieldId, value], ...].
function encodeFlat(fields) {
    const out = [];
    for (const [id, value] of fields) {
        const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
        encodeVarint((id << 3) | 2, out);
        encodeVarint(bytes.length, out);
        for (const b of bytes) out.push(b);
    }
    return new Uint8Array(out);
}

// Encode a plain object as the schema's message type (scalars, strings, bytes, nested
// messages, repeated fields): enough for the few requests sent here.
function encodeMessage(types, typeName, obj) {
    const type = types[typeName];
    if (!type) throw new Error('unknown message type ' + typeName);
    const out = [];
    const put = bytes => { for (const b of bytes) out.push(b); };
    for (const [name, field] of Object.entries(type.fields)) {
        const value = obj[name];
        if (value === undefined || value === null) continue;
        const full = resolveType(types, typeName, field.type);
        const sub = types[full];
        for (const v of field.rule === 'repeated' ? value : [value]) {
            if (field.type === 'string' || field.type === 'bytes' || (sub && sub.fields)) {
                const bytes = field.type === 'string' ? new TextEncoder().encode(v)
                    : field.type === 'bytes' ? v : encodeMessage(types, full, v);
                encodeVarint((field.id << 3) | 2, out);
                encodeVarint(bytes.length, out);
                put(bytes);
            } else if (field.type === 'float') {
                const b = new Uint8Array(4);
                new DataView(b.buffer).setFloat32(0, v, true);
                encodeVarint((field.id << 3) | 5, out);
                put(b);
            } else {
                encodeVarint(field.id << 3, out);
                const n = field.type === 'bool' ? (v ? 1n : 0n) : BigInt(v);
                encodeVarint(n < 0n ? BigInt.asUintN(64, n) : n, out);
            }
        }
    }
    return new Uint8Array(out);
}

// The site's message schema and version. `base` is the site address ('' in the page).
async function loadSchema(base = '') {
    if (SCHEMA) return SCHEMA;
    const bust = '?randv=' + Date.now();
    const getJson = async path => {
        const r = await fetch(base + path);
        if (!r.ok) throw new Error('GET ' + base + path + ' -> HTTP ' + r.status);
        return r.json();
    };
    const version = (await getJson('/version.json' + bust)).version;
    const res = (await getJson('/resversion' + version + '.json')).res;
    const prefix = res['res/proto/liqi.json'].prefix;
    const liqi = await getJson('/' + prefix + '/res/proto/liqi.json');
    SCHEMA = { types: schemaTypes(liqi), version, clientVersion: 'web-' + version.replace(/\.w$/, ''), base };
    return SCHEMA;
}

// A fetchGameRecord answer (ResGameRecord bytes) -> { head, data: [Record...] } for toTenhou.
async function decodeRecord(types, resBytes) {
    const res = decodeMessage(types, '.lq.ResGameRecord', resBytes);
    if (res.error && res.error.code) throw new Error('Mahjong Soul refused the replay (error ' + res.error.code + ').');
    let bytes = res.data;
    if ((!bytes || !bytes.length) && res.data_url) bytes = new Uint8Array(await (await fetch(res.data_url)).arrayBuffer());
    const unwrap = b => {
        const w = decodeMessage(types, '.lq.Wrapper', b);
        return decodeMessage(types, w.name.startsWith('.') ? w.name : '.' + w.name, w.data);
    };
    const detail = unwrap(bytes);
    const data = (detail.version < 210715 && detail.records.length)
        ? detail.records.map(unwrap)
        : detail.actions.filter(a => a.result && a.result.length).map(a => unwrap(a.result));
    return { head: res.head, data };
}

// ---------------------------------------------------------------- browser front end

// Frames on the game's socket: a type byte (1 notify, 2 request, 3 response), for
// requests and responses a two-byte little-endian index, then a Wrapper message.
const state = { socket: null, waiting: [], pending: {}, ours: {}, nextIndex: 65000 };

function bytesOf(data) {
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    return null;
}

function wrapperName(types, body) {
    try { return decodeMessage(types, '.lq.Wrapper', body).name; } catch (_) { return ''; }
}

function onFrame(dir, data) {
    const b = bytesOf(data);
    if (!b || !SCHEMA || (b[0] !== 2 && b[0] !== 3)) return;
    const index = b[1] | (b[2] << 8);
    const body = b.subarray(3);
    if (dir === 'out') {
        // Watch only the game's own replay requests and, for saveLogin, its login request.
        const name = wrapperName(SCHEMA.types, body);
        if (name === '.lq.Lobby.fetchGameRecord') {
            const req = decodeMessage(SCHEMA.types, '.lq.Wrapper', body);
            state.pending[index] = decodeMessage(SCHEMA.types, '.lq.ReqGameRecord', req.data).game_uuid;
        } else if (name === '.lq.Lobby.oauth2Login') {
            const req = decodeMessage(SCHEMA.types, '.lq.ReqOauth2Login', decodeMessage(SCHEMA.types, '.lq.Wrapper', body).data);
            state.login = { index, type: req.type, token: req.access_token };
        }
        return;
    }
    if (state.login && state.login.index === index && !state.login.done) {
        const res = decodeMessage(SCHEMA.types, '.lq.ResLogin', decodeMessage(SCHEMA.types, '.lq.Wrapper', body).data);
        state.login.done = true;
        if (res.error && res.error.code) { console.warn('mjs2tenhou: the game login failed (error ' + res.error.code + ').'); return; }
        if (res.access_token) state.login.token = res.access_token;
        console.log('mjs2tenhou: login seen. Run mjs2tenhou.saveLogin() to download mjsoul.env for the command-line downloader.');
        return;
    }
    const mine = state.ours[index];
    const uuid = mine ? mine.uuid : state.pending[index];
    if (uuid === undefined) return;
    delete state.pending[index];
    delete state.ours[index];
    const wrapper = decodeMessage(SCHEMA.types, '.lq.Wrapper', body);
    handleRecord(uuid, wrapper.data, mine ? mine.account : null).then(
        log => mine && mine.resolve(log),
        err => { console.error('mjs2tenhou:', err); if (mine) mine.reject(err); });
}

function adopt(ws) {
    if (ws.__mjs2tenhou) return;
    ws.__mjs2tenhou = true;
    ws.addEventListener('message', ev => {
        if (ev.data instanceof Blob) ev.data.arrayBuffer().then(a => onFrame('in', a));
        else onFrame('in', ev.data);
    });
    if (/\/gateway/.test(ws.url)) {
        state.socket = ws;
        state.waiting.splice(0).forEach(f => f(ws));
    }
}

function installHook() {
    if (root.__mjs2tenhouHook) return;
    root.__mjs2tenhouHook = true;
    const send = root.WebSocket.prototype.send;
    root.WebSocket.prototype.send = function (data) {
        adopt(this);
        try { onFrame('out', data); } catch (e) { console.error('mjs2tenhou:', e); }
        return send.call(this, data);
    };
    const WS = root.WebSocket;
    const Hooked = function (...args) { const ws = new WS(...args); adopt(ws); return ws; };
    Hooked.prototype = WS.prototype;
    Object.assign(Hooked, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
    root.WebSocket = Hooked;
}

function gameSocket(timeoutMs) {
    if (state.socket && state.socket.readyState === 1) return Promise.resolve(state.socket);
    return new Promise((resolve, reject) => {
        state.waiting.push(resolve);
        setTimeout(() => reject(new Error('No game connection seen yet. Log in, wait a few seconds, and try again.')), timeoutMs);
    });
}

const saved = {};
function save(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}

async function handleRecord(uuid, resBytes, account) {
    const record = await decodeRecord(SCHEMA.types, resBytes);
    const log = toTenhou(record);
    let seat = null;
    if (account != null) {
        const acc = record.head.accounts.find(a => a.account_id === account);
        if (acc) seat = acc.seat;
    }
    const text = JSON.stringify(log);
    root.mjs2tenhou.last = log;
    const file = uuid + (seat == null ? '' : '_seat' + seat) + '.json';
    if (!saved[file]) { // the game may ask for the same replay twice
        saved[file] = true;
        save(file, text);
    }
    console.log('mjs2tenhou: saved ' + file + ' (' + log.log.length + ' hands' +
        (seat == null ? '' : ', your seat ' + seat + ' = ' + log.name[seat]) + ').');
    return log;
}

// Ask for a replay by link or id, on the game's own (logged-in) connection.
async function get(link) {
    await loadSchema();
    const { uuid, account } = parsePaipu(link);
    const ws = await gameSocket(30000);
    const index = state.nextIndex;
    state.nextIndex = state.nextIndex >= 65530 ? 65000 : state.nextIndex + 1;
    const req = encodeFlat([[1, uuid], [2, SCHEMA.clientVersion]]);
    const wrapper = encodeFlat([[1, '.lq.Lobby.fetchGameRecord'], [2, req]]);
    const frame = new Uint8Array(3 + wrapper.length);
    frame.set([2, index & 0xff, index >> 8]);
    frame.set(wrapper, 3);
    return new Promise((resolve, reject) => {
        state.ours[index] = { uuid, account, resolve, reject };
        root.WebSocket.prototype.send.call(ws, frame);
        setTimeout(() => { if (state.ours[index]) { delete state.ours[index]; reject(new Error('No answer for ' + uuid)); } }, 30000);
    });
}

// Download the login the game just made as mjsoul.env, for mjsoul-fetch.mjs. The token is
// written only to that file; it is never printed.
function saveLogin() {
    const login = state.login;
    if (!login || !login.done || !login.token)
        throw new Error('No login seen yet. Reload the page, paste this script before pressing Login, then log in.');
    save('mjsoul.env', '# Mahjong Soul login for mjsoul-fetch.mjs. Keep this file private.\n' +
        'MJS_BASE=' + root.location.origin + '\n' +
        'MJS_LOGIN_TYPE=' + login.type + '\n' +
        'MJS_ACCESS_TOKEN=' + login.token + '\n');
    return 'mjsoul.env downloaded. Move it next to mjsoul-fetch.mjs.';
}

async function start() {
    installHook();
    await loadSchema();
    const fromUrl = root.location && /[?&]paipu=/.test(root.location.href) ? root.location.href : null;
    console.log('mjs2tenhou: ready. Open a replay in the game and it is saved as a tenhou.net/6 .json file,' +
        " or run mjs2tenhou.get('<replay link>').");
    if (fromUrl) get(fromUrl).catch(err => console.error('mjs2tenhou:', err));
}

const api = { toTenhou, parsePaipu, decodeLogID, decodeAccountID, decodeRecord, decodeMessage, encodeMessage, schemaTypes, loadSchema, get, start, saveLogin };
if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
} else {
    if (root.mjs2tenhou) { console.log('mjs2tenhou is already running.'); return; }
    root.mjs2tenhou = api;
    start().catch(err => console.error('mjs2tenhou:', err));
}
})(typeof window !== 'undefined' ? window : globalThis);
