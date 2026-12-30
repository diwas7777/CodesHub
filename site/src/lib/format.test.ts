import assert from "node:assert/strict"
import { test } from "node:test"

import { aOrAn, formatPeople, listOf, listSome, plural, shownPeople } from "./format.ts"

test("lists join with commas and a final and", () => {
  assert.equal(listOf([]), "")
  assert.equal(listOf(["C"]), "C")
  assert.equal(listOf(["C", "Go"]), "C and Go")
  assert.equal(listOf(["C", "Go", "Rust"]), "C, Go and Rust")
  assert.equal(listSome(["C", "Go", "Rust"], 3), "C, Go and Rust")
  assert.equal(listSome(["C", "Go", "Rust", "PHP"], 2), "C, Go and 2 more")
})

test("people beyond the limit are counted, and shownPeople names the rest", () => {
  const names = ["Ann", "Bo", "Cy", "Di", "Ed"]
  assert.equal(formatPeople(names.slice(0, 4), 4), "Ann, Bo, Cy and Di")
  assert.equal(formatPeople(names, 4), "Ann, Bo, Cy and 2 others")
  assert.deepEqual(shownPeople(names, 4), ["Ann", "Bo", "Cy"])
  assert.deepEqual(shownPeople(names.slice(0, 2), 4), ["Ann", "Bo"])
  assert.equal(formatPeople(["Ann"]), "Ann")
})

test("a or an, by sound", () => {
  for (const name of ["C", "C++", "C#", "Go", "Java", "JavaScript", "PHP", "Python", "Rust", "TypeScript"]) {
    assert.equal(aOrAn(name), "a", name)
  }
  for (const name of ["HTML", "SQL", "R", "Elixir", "OCaml"]) assert.equal(aOrAn(name), "an", name)
})

test("plural", () => {
  assert.equal(plural(1, "Python snippet"), "1 Python snippet")
  assert.equal(plural(1200, "line"), "1,200 lines")
})
