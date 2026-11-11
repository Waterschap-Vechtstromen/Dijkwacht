import { test } from "node:test";
import assert from "node:assert/strict";
import { codeOk } from "../lib/toegang.js";

test("the right code is accepted", () => {
  assert.equal(codeOk("alleen-voor-de-tests", "alleen-voor-de-tests"), true);
});

test("a wrong code of the same length is refused", () => {
  assert.equal(codeOk("alleen-voor-de-testS", "alleen-voor-de-tests"), false);
});

test("a code of another length is refused", () => {
  assert.equal(codeOk("dijk", "alleen-voor-de-tests"), false);
});

test("no code is accepted when none is configured", () => {
  assert.equal(codeOk("", ""), false);
  assert.equal(codeOk("iets", undefined), false);
});

test("a code that is not text is refused", () => {
  assert.equal(codeOk(undefined, "geheim"), false);
  assert.equal(codeOk(12345, "12345"), false);
});
