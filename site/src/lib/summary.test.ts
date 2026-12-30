import assert from "node:assert/strict"
import { test } from "node:test"

import { MAX_SUMMARY_LENGTH, extractSummary, isUsefulSummary, truncate } from "./summary.ts"

test("# comments: Python, after a shebang, an encoding line and imports", () => {
  const code = [
    "#!/usr/bin/env python3",
    "# -*- coding: utf-8 -*-",
    "import math",
    "from typing import List",
    "",
    "#  Efficient matrix calculator for",
    "#  matrices up to 8 x 8",
    "",
    "class Matrix(list):",
    "    pass",
  ].join("\n")
  assert.equal(
    extractSummary(code, "python", "matrix.py"),
    "Efficient matrix calculator for matrices up to 8 x 8."
  )
})

test("// comments: C++, before and after includes", () => {
  const before =
    "// C++ program for the Floyd Warshall algorithm\n#include <bits/stdc++.h>\nusing namespace std;\n"
  assert.equal(extractSummary(before, "cpp", "floyd.cpp"), "C++ program for the Floyd Warshall algorithm.")

  const after =
    "#include <stdio.h>\n# include <stdlib.h>\n\n// sorts an array with bubble sort\nint main() {}\n"
  assert.equal(extractSummary(after, "c", "bubble.c"), "Sorts an array with bubble sort.")
})

test("/* */ comments: Java block and Javadoc, after the package and imports", () => {
  const javadoc = [
    "package demo;",
    "import java.util.Scanner;",
    "",
    "/**",
    " * Reverses a doubly linked list in place.",
    " *",
    " * @author Ann",
    " * @param head the first node",
    " */",
    "public class Reverse {}",
  ].join("\n")
  assert.equal(extractSummary(javadoc, "java", "Reverse.java"), "Reverses a doubly linked list in place.")

  const block =
    "/*\n    Project Name: Snake Game\n    Date: 17 Jan 2022\n    Developer: Ann\n*/\n/* A snake game for the terminal using ncurses */\n"
  assert.equal(extractSummary(block, "cpp", "snake.cpp"), "A snake game for the terminal using ncurses.")
})

test('"""docstrings""": one line, several lines and single quotes', () => {
  assert.equal(
    extractSummary('"""Prints the multiplication table of a number."""\nn = 5\n', "python", "table.py"),
    "Prints the multiplication table of a number."
  )
  const multiline = [
    '"""',
    "    This is a pure Python implementation of the merge sort",
    "    algorithm.",
    "",
    "    For doctests run: python -m doctest -v merge_sort.py",
    '"""',
    "def merge_sort(items): ...",
  ].join("\n")
  assert.equal(
    extractSummary(multiline, "python", "merge_sort.py"),
    "This is a pure Python implementation of the merge sort algorithm."
  )
  assert.equal(
    extractSummary("'''A magic number sums its digits down to 1.'''\n", "python", "magic.py"),
    "A magic number sums its digits down to 1."
  )
})

test("<!-- --> comments: HTML after the doctype and head tags", () => {
  const html = [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '  <meta charset="UTF-8">',
    "  <title>Colours</title>",
    "  <!-- Changes the page colour every second with setInterval -->",
    "  <style>body { color: red }</style>",
  ].join("\n")
  assert.equal(
    extractSummary(html, "html", "colours.html"),
    "Changes the page colour every second with setInterval."
  )
})

test("license headers, metadata and the authorised-use notice are skipped", () => {
  const licensed = [
    "/*",
    " * Copyright (c) 2021 Ann",
    " * SPDX-License-Identifier: MIT",
    " */",
    "",
    "// Counts the words in a string",
    "fn main() {}",
  ].join("\n")
  assert.equal(extractSummary(licensed, "rust", "count.rs"), "Counts the words in a string.")

  const notice = [
    "# For education and authorised testing only; only run against systems you",
    "# own or have written permission to test.",
    "#just a basic port scanner",
    "# Requires the python-nmap package and the nmap binary.",
    "import nmap",
  ].join("\n")
  assert.equal(
    extractSummary(notice, "python", "nmap_scanner.py"),
    "Just a basic port scanner. Requires the python-nmap package and the nmap binary."
  )

  const onlyNotice =
    "# For education and authorised testing only; only run against systems you\n# own or have written permission to test.\n\nimport hashlib\n"
  assert.equal(extractSummary(onlyNotice, "python", "hashcracker.py"), undefined)

  const metadata =
    "# LANGUAGE: Python\n# AUTHOR: Ann\n# GITHUB: https://github.com/ann\n\n# Adds, subtracts, multiplies and divides two numbers\n"
  assert.equal(
    extractSummary(metadata, "python", "calculator.py"),
    "Adds, subtracts, multiplies and divides two numbers."
  )
})

test("labels and shouting are cleaned up", () => {
  assert.equal(
    extractSummary("// Concept: A class is the blueprint of an object\nclass A {}\n", "java", "classes.java"),
    "A class is the blueprint of an object."
  )
  assert.equal(
    extractSummary("// PROGRAM TO CALCULATE THE RAIN WATER TRAPPED\nint main() {}\n", "cpp", "rain.cpp"),
    "Program to calculate the rain water trapped."
  )
})

test("only comments at the top count", () => {
  const code = "def area(a, b):\n    # Multiplies the two sides of the rectangle\n    return a * b\n"
  assert.equal(extractSummary(code, "python", "area.py"), undefined)
  assert.equal(extractSummary("int x = 1;\n// Prints the sum of two numbers\n", "c", "sum.c"), undefined)
})

test("comments about one statement or declaration are not summaries", () => {
  assert.equal(extractSummary("// Number of vertices in the graph\n#define V 4\n", "cpp", "g.cpp"), undefined)
  assert.equal(extractSummary("// Structure for a node\nstruct Node {};\n", "cpp", "list.cpp"), undefined)
  assert.equal(
    extractSummary(
      "// A utility function that returns the larger of two integers\nint max(int a, int b);\n",
      "cpp",
      "k.cpp"
    ),
    undefined
  )
  assert.equal(
    extractSummary("# Keeps asking until the player quits the game\nwhile True:\n", "python", "g.py"),
    undefined
  )
  assert.equal(
    extractSummary("// Java program for the above approach\nclass GFG {}\n", "java", "gfg.java"),
    undefined
  )
})

test("commented-out code ends the summary", () => {
  const code = [
    "// Finding the maximum sum of a subarray with Kadane's algorithm",
    "// The original code:",
    "// int maxSum(vector<int> a) {",
    "//     return 0;",
    "// }",
    "int main() {}",
  ].join("\n")
  assert.equal(
    extractSummary(code, "cpp", "kadane.cpp"),
    "Finding the maximum sum of a subarray with Kadane's algorithm."
  )
  assert.equal(extractSummary("// int total = a + b;\nint main() {}\n", "c", "sum.c"), undefined)
})

test("rejects summaries that are short, symbols or the file name", () => {
  assert.equal(isUsefulSummary("Merge sort.", "merge_sort.py"), false)
  assert.equal(isUsefulSummary("Selection Sort Program.", "SelectionSortProgram.java"), false)
  assert.equal(isUsefulSummary("**** ---- //// 1 2 3 4 5 ****", "pattern.c"), false)
  assert.equal(isUsefulSummary("Output: 1 2 3 4 5 6 7 8 9 10", "count.c"), false)
  assert.equal(isUsefulSummary("Sorts an array with merge sort.", "merge_sort.py"), true)
  assert.equal(extractSummary('"""Spirograph"""\nimport turtle\n', "python", "spirograph.py"), undefined)
})

test("grammars without comment syntax get no summary", () => {
  assert.equal(extractSummary('{ "cells": [] }', "json", "notebook.ipynb"), undefined)
  assert.equal(extractSummary("# A heading in a text file", "text", "notes.txt"), undefined)
})

test("long summaries end at a sentence or a word boundary", () => {
  const sentence = `${"Sorts numbers with a heap. ".repeat(4)}${"word ".repeat(40)}`.trim()
  const cut = truncate(sentence)
  assert.ok(cut.length <= MAX_SUMMARY_LENGTH)
  assert.ok(cut.endsWith("heap."), cut)

  const words = `Given a collection of candidate numbers and a target number, find all unique combinations in candidates where the candidate numbers sum to the target and each number is used once`
  const shortened = truncate(words)
  assert.ok(shortened.length <= MAX_SUMMARY_LENGTH, String(shortened.length))
  assert.ok(shortened.endsWith("…"))
  assert.ok(words.startsWith(shortened.slice(0, -1)))
  assert.match(shortened, /\w…$/)
  assert.equal(truncate("Short text."), "Short text.")
})
