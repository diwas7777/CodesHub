import assert from "node:assert/strict"
import { test } from "node:test"

import { encodePath, slugify, splitWords, stripExtension, titleFromName } from "./names.ts"

test("titles come from file and folder names", () => {
  assert.equal(titleFromName("Radix_sort.c++"), "Radix Sort")
  assert.equal(titleFromName("HelpdeskApplicationTest.Java"), "Helpdesk Application Test")
  assert.equal(titleFromName("full pyramid"), "Full Pyramid")
  assert.equal(titleFromName("tree_preOrderTrav.c"), "Tree Pre Order Trav")
  assert.equal(titleFromName("snake game project"), "Snake Game Project")
  assert.equal(titleFromName("color-flipper"), "Color Flipper")
  assert.equal(titleFromName("LMS"), "LMS")
  assert.equal(titleFromName("Class 12th Solutions"), "Class 12th Solutions")
  assert.equal(titleFromName("polymorphism1.java"), "Polymorphism 1")
  assert.equal(titleFromName(".gitignore"), "Gitignore")
})

test("camelCase and acronyms split into words", () => {
  assert.deepEqual(splitWords("parseHTMLFile"), ["parse", "HTML", "File"])
  assert.deepEqual(splitWords("ObjectOrientedProgramming"), ["Object", "Oriented", "Programming"])
})

test("slugs keep the extension and are URL-safe", () => {
  assert.equal(slugify("Radix_sort.c++"), "radix-sort-cpp")
  assert.equal(slugify("HelpdeskApplicationTest.Java"), "helpdeskapplicationtest-java")
  assert.equal(slugify("full pyramid"), "full-pyramid")
  assert.equal(slugify("Full_Pyramid.c"), "full-pyramid-c")
  assert.equal(slugify("snake game.py"), "snake-game-py")
  assert.equal(slugify("SnakeGame.py"), "snakegame-py")
  assert.equal(slugify("1's complement.py"), "1-s-complement-py")
  assert.equal(slugify("Program.cs"), "program-cs")
  assert.equal(slugify("Café.java"), "cafe-java")
})

test("extensions are stripped, dotfiles keep their name", () => {
  assert.equal(stripExtension("matrix.py"), "matrix")
  assert.equal(stripExtension("full pyramid"), "full pyramid")
  assert.equal(stripExtension(".gitignore"), ".gitignore")
})

test("paths are encoded per segment", () => {
  assert.equal(
    encodePath("Javascript/snake game project/index.html"),
    "Javascript/snake%20game%20project/index.html"
  )
  assert.equal(encodePath("Cpp/Radix_sort.c++"), "Cpp/Radix_sort.c%2B%2B")
  assert.equal(encodePath("Csharp/a#b.cs"), "Csharp/a%23b.cs")
})
