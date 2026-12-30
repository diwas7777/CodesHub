import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"

import { OTHER_TOPIC, parseTopics, placeFile } from "./topics.ts"

const topics = new Set(["basics", "sorting", "games"])
const place = (path: string) => placeFile(path.split("/"), topics)

test("a file in a topic folder is a snippet in that topic", () => {
  assert.deepEqual(place("sorting/bubble_sort.py"), {
    kind: "snippet",
    topic: "sorting",
    name: "bubble_sort.py",
  })
})

test("a folder in a topic folder is a project in that topic", () => {
  assert.deepEqual(place("games/snake_game/index.html"), {
    kind: "project",
    topic: "games",
    folder: ["games", "snake_game"],
    relativePath: "index.html",
  })
  assert.deepEqual(place("games/snake_game/img/bg.png"), {
    kind: "project",
    topic: "games",
    folder: ["games", "snake_game"],
    relativePath: "img/bg.png",
  })
})

test("a file directly in a language folder falls back to a snippet in Other", () => {
  assert.deepEqual(place("matrix.py"), { kind: "snippet", topic: OTHER_TOPIC.slug, name: "matrix.py" })
})

test("an unknown folder falls back to a project in Other", () => {
  assert.deepEqual(place("Sorting/bubble_sort.py"), {
    kind: "project",
    topic: "other",
    folder: ["Sorting"],
    relativePath: "bubble_sort.py",
  })
  assert.deepEqual(place("my project/src/main.py"), {
    kind: "project",
    topic: "other",
    folder: ["my project"],
    relativePath: "src/main.py",
  })
})

test("topics.json is parsed in order and validated", () => {
  const json = JSON.stringify([
    { slug: "basics", name: "Basics", description: "Hello world." },
    { slug: "data-structures", name: " Data structures ", description: "Lists." },
  ])
  assert.deepEqual(
    parseTopics(json).map((topic) => [topic.slug, topic.name]),
    [
      ["basics", "Basics"],
      ["data-structures", "Data structures"],
    ]
  )
  const bad = (value: unknown) => () => parseTopics(JSON.stringify(value))
  assert.throws(() => parseTopics("{"), /not valid JSON/)
  assert.throws(bad([]), /non-empty array/)
  assert.throws(bad([{ slug: "Basics", name: "B", description: "d" }]), /lowercase letters/)
  assert.throws(bad([{ slug: "other", name: "O", description: "d" }]), /reserved/)
  assert.throws(
    bad([
      { slug: "a", name: "A", description: "d" },
      { slug: "a", name: "A", description: "d" },
    ]),
    /appears twice/
  )
  assert.throws(bad([{ slug: "a", name: "", description: "d" }]), /needs a "name"/)
  assert.throws(bad([{ slug: "a", name: "A" }]), /needs a "description"/)
})

test("the repository's topics.json is valid", () => {
  const json = readFileSync(new URL("../../../.github/topics.json", import.meta.url), "utf8")
  const parsed = parseTopics(json)
  assert.ok(parsed.length > 0)
  assert.ok(parsed.some((topic) => topic.slug === "basics"))
})
