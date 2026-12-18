// Minimal protobuf codec for Mahjong Soul's message schema (liqi.json), which the game's
// site serves itself. Enough for the few lobby requests the tracker sends and the answers
// it reads: scalars, strings, bytes, enums, nested messages and repeated fields.
// Adapted from mahjong-review/mjsoul-to-tenhou (mjs2tenhou.js).

let SCHEMA = null;

// liqi.json -> { '.lq.TypeName': { fields } | { values } }
export function schemaTypes(liqi) {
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

export function decodeMessage(types, typeName, buf) {
    const type = types[typeName];
    if (!type) throw new Error('unknown message type ' + typeName);
    const byId = {};
    const out = { $type: { name: typeName.slice(typeName.lastIndexOf('.') + 1) } };
    for (const [name, field] of Object.entries(type.fields)) {
        byId[field.id] = [name, field];
        const sub = types[resolveType(types, typeName, field.type)];
        if (field.rule === 'repeated') out[name] = [];
        else if (field.type in SCALAR_DEFAULT) out[name] = SCALAR_DEFAULT[field.type];
        else if (!sub || sub.values) out[name] = 0;
    }
    const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    const pos = { i: 0 };
    const scalar = ftype => {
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
        const ftype = sub && sub.values ? 'enum' : field.type;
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
                while (pos.i < begin + n) values.push(scalar(ftype));
                pos.i = after;
            }
        } else {
            values = [scalar(ftype)];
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

// Default values (0, false, '') of single scalar fields are left out, as in proto3 and the
// game's own client. The server reads some of them differently when they are sent: an
// explicit last_index 0 in fetchCustomizedContestGameRecords returns no records.
const isDefault = v => v === 0 || v === false || v === '' || v === 0n;

export function encodeMessage(types, typeName, obj) {
    const type = types[typeName];
    if (!type) throw new Error('unknown message type ' + typeName);
    const out = [];
    const put = bytes => { for (const b of bytes) out.push(b); };
    for (const [name, field] of Object.entries(type.fields)) {
        const value = obj[name];
        if (value === undefined || value === null) continue;
        const repeated = field.rule === 'repeated';
        if (!repeated && isDefault(value)) continue;
        const full = resolveType(types, typeName, field.type);
        const sub = types[full];
        for (const v of repeated ? value : [value]) {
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

// The site's message schema and version, fetched once per process.
export async function loadSchema(base) {
    if (SCHEMA) return SCHEMA;
    const getJson = async path => {
        const r = await fetch(base + path);
        if (!r.ok) throw new Error('GET ' + base + path + ' -> HTTP ' + r.status);
        return r.json();
    };
    const version = (await getJson('/version.json?randv=' + Date.now())).version;
    const res = (await getJson('/resversion' + version + '.json')).res;
    const prefix = res['res/proto/liqi.json'].prefix;
    const liqi = await getJson('/' + prefix + '/res/proto/liqi.json');
    SCHEMA = { types: schemaTypes(liqi), version, clientVersion: 'web-' + version.replace(/\.w$/, '') };
    return SCHEMA;
}
