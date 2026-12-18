import { test } from 'node:test';
import assert from 'node:assert/strict';
import { schemaTypes, encodeMessage, decodeMessage } from '../src/proto.mjs';

const types = schemaTypes({ nested: { lq: { nested: {
    Req: { fields: { unique_id: { type: 'uint32', id: 1 }, last_index: { type: 'uint32', id: 2 }, name: { type: 'string', id: 3 } } },
    Res: { fields: { next_index: { type: 'uint32', id: 2 }, items: { rule: 'repeated', type: 'Item', id: 3 } } },
    Item: { fields: { uuid: { type: 'string', id: 1 }, point: { type: 'int32', id: 2 } } },
} } } });

test('zero and empty scalars are left out of requests', () => {
    assert.deepEqual([...encodeMessage(types, '.lq.Req', { unique_id: 5, last_index: 0, name: '' })], [0x08, 5]);
});

test('messages round-trip, including negative ints and repeated nested messages', () => {
    const bytes = encodeMessage(types, '.lq.Res', { next_index: 172, items: [{ uuid: 'a', point: -18900 }, { uuid: 'b', point: 22500 }] });
    const res = decodeMessage(types, '.lq.Res', bytes);
    assert.equal(res.next_index, 172);
    assert.deepEqual(res.items.map(i => [i.uuid, i.point]), [['a', -18900], ['b', 22500]]);
});
