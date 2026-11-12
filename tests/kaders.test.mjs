import { test } from "node:test";
import assert from "node:assert/strict";
import { MIN_SIDE, drawnBox, moveBox, resizeBox, sameBoxes } from "../public/kaders.js";

const box = (change = {}) => ({ foto: 1, links: 20, boven: 30, breedte: 40, hoogte: 20, wat: "zandkrater", ...change });
const sides = (b) => [b.links, b.boven, b.breedte, b.hoogte];

test("a box moves with the pointer and keeps its size, photo and words", () => {
  assert.deepEqual(moveBox(box(), 5, -10), box({ links: 25, boven: 20 }));
});

test("a box can not be moved off the photo", () => {
  assert.deepEqual(sides(moveBox(box(), 90, 90)), [60, 80, 40, 20]);
  assert.deepEqual(sides(moveBox(box(), -90, -90)), [0, 0, 40, 20]);
});

test("dragging a corner moves that corner and leaves the opposite one where it is", () => {
  assert.deepEqual(sides(resizeBox(box(), "se", 10, 5)), [20, 30, 50, 25]);
  assert.deepEqual(sides(resizeBox(box(), "nw", 10, 5)), [30, 35, 30, 15]);
  assert.deepEqual(sides(resizeBox(box(), "ne", -10, -5)), [20, 25, 30, 25]);
  assert.deepEqual(sides(resizeBox(box(), "sw", -10, 5)), [10, 30, 50, 25]);
});

test("a corner stops at the edge of the photo and at the smallest size", () => {
  assert.deepEqual(sides(resizeBox(box(), "se", 500, 500)), [20, 30, 80, 70]);
  assert.deepEqual(sides(resizeBox(box(), "nw", -500, -500)), [0, 0, 60, 50]);
  assert.deepEqual(sides(resizeBox(box(), "se", -500, -500)), [20, 30, MIN_SIDE, MIN_SIDE]);
  assert.deepEqual(sides(resizeBox(box(), "nw", 500, 500)), [60 - MIN_SIDE, 50 - MIN_SIDE, MIN_SIDE, MIN_SIDE]);
});

test("a box can be drawn in any direction and stays within the photo", () => {
  assert.deepEqual(sides(drawnBox(1, 10, 20, 50, 40)), [10, 20, 40, 20]);
  assert.deepEqual(sides(drawnBox(1, 50, 40, 10, 20)), [10, 20, 40, 20]);
  assert.deepEqual(sides(drawnBox(2, 90, 90, 130, 140)), [90, 90, 10, 10]);
  assert.equal(drawnBox(2, 10, 10, 30, 30).foto, 2);
  assert.equal(drawnBox(2, 10, 10, 30, 30).wat, "toegevoegd");
});

test("a click or a tiny drag draws nothing", () => {
  assert.equal(drawnBox(1, 10, 10, 10, 10), null);
  assert.equal(drawnBox(1, 10, 10, 10 + MIN_SIDE - 1, 60), null);
});

test("positions are kept to one decimal", () => {
  assert.deepEqual(sides(moveBox(box(), 0.123456, 0.987654)), [20.1, 31, 40, 20]);
});

test("two lists of boxes are the same when every box is", () => {
  assert.equal(sameBoxes([box()], [box()]), true);
  assert.equal(sameBoxes([box()], [box({ links: 21 })]), false);
  assert.equal(sameBoxes([box()], []), false);
});
