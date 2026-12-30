import assert from "node:assert/strict"
import { test } from "node:test"

import { codeBlock, linkLine, linkText } from "./llms.ts"

test("link text escapes brackets", () => {
  assert.equal(linkText("Merge Sort"), "Merge Sort")
  assert.equal(linkText("Array [2D] \\ copy"), "Array \\[2D\\] \\\\ copy")
})

test("link lines follow the llms.txt list format", () => {
  assert.equal(linkLine("Python", "https://x.test/python/"), "- [Python](https://x.test/python/)")
  assert.equal(
    linkLine("Merge Sort", "https://x.test/m/", "Snippet in Sorting,\n53 lines."),
    "- [Merge Sort](https://x.test/m/): Snippet in Sorting, 53 lines."
  )
})

test("code blocks use a fence the code cannot close", () => {
  assert.equal(codeBlock("print(1)", "python"), "```python\nprint(1)\n```")
  assert.equal(codeBlock("s = '```'", "python"), "````python\ns = '```'\n````")
  assert.equal(codeBlock("a `b` ``c``"), "```\na `b` ``c``\n```")
})
