import assert from "node:assert/strict"
import { readdirSync, readFileSync } from "node:fs"
import { test } from "node:test"

import { inlineSvg } from "./svg.ts"

test("inlineSvg returns the viewBox and the inner markup", () => {
  const { viewBox, body } = inlineSvg(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><path d="M0 0h1"/></svg>\n',
    "x-"
  )
  assert.equal(viewBox, "0 0 128 128")
  assert.equal(body, '<path d="M0 0h1"/>')
})

test("inlineSvg prefixes ids and the references to them", () => {
  const { body } = inlineSvg(
    '<svg viewBox="0 0 1 1"><defs><linearGradient id="a"/><path id="b"/></defs>' +
      '<clipPath id="c"><use href="#b"/></clipPath><path data-id="a" fill="url(#a)" clip-path="url(#c)"/></svg>',
    "go-1-"
  )
  assert.equal(
    body,
    '<defs><linearGradient id="go-1-a"/><path id="go-1-b"/></defs>' +
      '<clipPath id="go-1-c"><use href="#go-1-b"/></clipPath>' +
      '<path data-id="a" fill="url(#go-1-a)" clip-path="url(#go-1-c)"/>'
  )
})

test("inlineSvg rejects files without an svg root or a viewBox", () => {
  assert.throws(() => inlineSvg("<div></div>", "x-"), /Not an SVG/)
  assert.throws(() => inlineSvg('<svg width="10"></svg>', "x-"), /no viewBox/)
})

test("every vendored language logo is safe to inline", () => {
  const dir = new URL("../assets/languages/", import.meta.url)
  const files = readdirSync(dir).filter((name) => name.endsWith(".svg"))
  assert.equal(files.length, 11)
  for (const name of files) {
    const source = readFileSync(new URL(name, dir), "utf8")
    assert.doesNotMatch(source, /<script|<foreignObject|<style|\son\w+=/i, name)
    assert.doesNotMatch(source, /href="(?!#)|url\((?!#)/, name)
    assert.ok(inlineSvg(source, "t-").viewBox, name)
  }
})
