import test from "node:test";
import assert from "node:assert/strict";
import { parsePageNumber } from "../lib/validation/page-number.mjs";

test("accepts positive integer page numbers", () => {
  assert.equal(parsePageNumber("3"), 3);
});

test("defaults malformed and non-positive page values to one", () => {
  for (const value of [undefined, "", "0", "-2", "2.5", "1abc", "1e3"]) {
    assert.equal(parsePageNumber(value), 1);
  }
});

test("caps large page numbers", () => {
  assert.equal(parsePageNumber("999", 50), 50);
  assert.equal(parsePageNumber("999999999"), 1);
});
