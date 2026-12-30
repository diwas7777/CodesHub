import assert from "node:assert/strict"
import { test } from "node:test"

import { scoreEntry } from "./search.ts"

const radix = ["Radix Sort", "C++", "cpp/Radix_sort.c++"]
const armstrong = ["Amstrong", "C", "c/amstrong.c"]
const snake = ["Snake Game Project", "JavaScript", "javascript/snake game project", "CSS/style.css"]

test("every term must appear as a substring", () => {
  assert.equal(scoreEntry("/c/amstrong-c/", "sort", armstrong), 0)
  assert.ok(scoreEntry("/cpp/radix-sort-cpp/", "sort", radix) > 0)
  assert.ok(scoreEntry("/cpp/radix-sort-cpp/", "radix sort", radix) > 0)
  assert.equal(scoreEntry("/cpp/radix-sort-cpp/", "radix heap", radix), 0)
})

test("title prefixes rank above word and path matches", () => {
  const prefix = scoreEntry("/cpp/radix-sort-cpp/", "radix", radix)
  const word = scoreEntry("/cpp/radix-sort-cpp/", "sort", radix)
  const path = scoreEntry("/cpp/radix-sort-cpp/", "cpp/", radix)
  assert.ok(prefix > word && word > path)
})

test("project file names and paths are searchable", () => {
  assert.ok(scoreEntry("/javascript/snake-game-project/", "style.css", snake) > 0)
  assert.ok(scoreEntry("/cpp/radix-sort-cpp/", "cpp/Radix_sort.c++", radix) > 0)
  assert.equal(scoreEntry("/cpp/radix-sort-cpp/", "", radix), 1)
})
