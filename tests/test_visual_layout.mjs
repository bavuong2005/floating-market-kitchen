import test from 'node:test';
import assert from 'node:assert/strict';
import {faceExclusions, overlaps, placeOrders} from '../chonoi/web/ui-table-labels.js';
import {stickBounds, stickVector} from '../chonoi/web/ui-stick.js';

const bounds = {x: 6, y: 6, w: 378, h: 832};
const seats = ['T1', 'T2', 'T3', 'T4'].map((id, i) => ({
  id, x: 155 + (i % 2) * 60, y: 348 + (i >> 1) * 40,
  w: 151, h: 48, compact: {w: 40, h: 40},
}));

test('a crowded deck protects faces, live offers and controls without moving anchors', () => {
  const faces = {vy: {x: 22, y: 305, w: 51, h: 70}, bad: null, offscreen: {x: NaN}};
  const reserved = [...faceExclusions(faces),
    {x: 6, y: 6, w: 378, h: 168}, {x: 110, y: 185, w: 274, h: 215},
    {x: 6, y: 675, w: 135, h: 160}, {x: 275, y: 737, w: 108, h: 60}];
  assert.deepEqual(reserved[0], {x: 21, y: 304, w: 53, h: 72});
  assert.equal(reserved.length, 5);
  const input = structuredClone({seats, bounds, reserved});
  const result = placeOrders(seats, bounds, reserved);
  assert.equal(result.size, 4);
  assert.deepEqual(result, placeOrders(seats, bounds, reserved));
  assert.deepEqual(input, {seats, bounds, reserved});
  const boxes = [...result.values()];
  for (const [i, box] of boxes.entries()) {
    assert.ok(box.x >= bounds.x && box.y >= bounds.y);
    assert.ok(box.x + box.w <= bounds.x + bounds.w && box.y + box.h <= bounds.y + bounds.h);
    for (const ob of [...reserved, ...boxes.slice(i + 1)]) assert.ok(!overlaps(ob, box, 4));
  }
});

test('fall back to a seat number, then leave the order in the list if even that cannot fit', () => {
  const region = {x: 12, y: 24, w: 51, h: 45};
  const result = placeOrders(seats, region);
  assert.equal(result.size, 1);
  assert.ok(result.get('T1').compact);
  assert.equal(placeOrders(seats, region, [region]).size, 0);
  assert.equal(placeOrders([], bounds).size, 0);
});

test('the finger can return to neutral, move diagonally and slide past the rim', () => {
  for (const [w, h] of [[320, 568], [568, 320], [768, 1024], [844, 390], [1180, 820]]) {
    const pad = stickBounds(w, h);
    assert.ok(pad.x >= 0 && pad.y >= 0 && pad.x + pad.w < w - 180 && pad.y + pad.h < h);
    const middle = [pad.x + pad.w / 2, pad.y + pad.h / 2];
    for (const [x, y, dx, dy] of [[0, 0, 0, 0], [2, -1, 0, 0], [0, 28, 0, 1], [3, -25, 0, -1],
      [100, 1, 1, 0], [-80, 88, -1, 1], [20, -20, 1, -1]]) {
      assert.deepEqual(stickVector(middle[0] + x, middle[1] + y, pad), [dx, dy]);
    }
  }
});
