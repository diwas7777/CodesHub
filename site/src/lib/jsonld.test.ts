import assert from "node:assert/strict"
import { test } from "node:test"

import {
  LICENSE_URL,
  SCHEMA_CONTEXT,
  breadcrumbList,
  collectionPage,
  graph,
  serializeJsonLd,
  siteNodes,
  sourceCode,
  type SourceCodeInfo,
} from "./jsonld.ts"

const SITE_URL = "https://codeshub.diwas.info.np/"

test("serializeJsonLd escapes < so repository text cannot close the script tag", () => {
  const hostile = "</script><script>alert(1)</script><!-- x"
  const json = serializeJsonLd(graph([{ "@type": "Thing", name: hostile }]))
  assert.ok(!json.includes("<"), json)
  assert.ok(json.includes("\\u003c/script>"))
  // Parsers read the escape back as the original text.
  const parsed = JSON.parse(json) as { "@graph": { name: string }[] }
  assert.equal(parsed["@graph"][0].name, hostile)
})

test("every document has the schema.org context", () => {
  const document = graph(
    siteNodes({ name: "CodesHub", url: SITE_URL, description: "d", logo: "l", repository: "r" })
  )
  assert.equal(document["@context"], SCHEMA_CONTEXT)
  const [website, organization] = document["@graph"]
  assert.equal(website["@type"], "WebSite")
  assert.deepEqual(website.publisher, { "@id": organization["@id"] })
  assert.equal(organization["@type"], "Organization")
  assert.deepEqual(organization.sameAs, ["r"])
  assert.deepEqual(organization.logo, { "@type": "ImageObject", url: "l", width: 512, height: 512 })
})

test("breadcrumbs and item lists count positions from 1", () => {
  const crumbs = breadcrumbList([
    { name: "Home", url: SITE_URL },
    { name: "Python", url: `${SITE_URL}python/` },
  ])
  assert.deepEqual(crumbs.itemListElement, [
    { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
    { "@type": "ListItem", position: 2, name: "Python", item: `${SITE_URL}python/` },
  ])

  const page = collectionPage({
    name: "Sorting in Python",
    description: "2 snippets",
    url: `${SITE_URL}python/sorting/`,
    siteUrl: SITE_URL,
    items: [
      { name: "Bubble Sort", url: `${SITE_URL}python/sorting/bubblesort-py/` },
      { name: "Merge Sort", url: `${SITE_URL}python/sorting/merge-sort-py/` },
    ],
  })
  assert.equal(page["@id"], `${SITE_URL}python/sorting/`)
  assert.deepEqual(page.isPartOf, { "@id": `${SITE_URL}#website` })
  const list = page.mainEntity as {
    numberOfItems: number
    itemListElement: { position: number; name: string }[]
  }
  assert.equal(list.numberOfItems, 2)
  assert.deepEqual(
    list.itemListElement.map((item) => [item.position, item.name]),
    [
      [1, "Bubble Sort"],
      [2, "Merge Sort"],
    ]
  )
})

test("source code has the license, people as Person objects and its collections", () => {
  const info: SourceCodeInfo = {
    name: "Merge Sort",
    description: "Sorts a list.",
    programmingLanguage: "Python",
    repository: "https://github.com/diwas7777/CodesHub",
    url: `${SITE_URL}python/sorting/merge-sort-py/`,
    sampleType: "code snippet",
    dateModified: "2024-01-02T00:00:00.000Z",
    authors: ["Ann", "Bo"],
    partOf: [{ name: "Sorting in Python", url: `${SITE_URL}python/sorting/` }],
  }
  const code = sourceCode(info)
  assert.equal(code["@type"], "SoftwareSourceCode")
  assert.equal(code.license, LICENSE_URL)
  assert.equal(code.codeSampleType, "code snippet")
  assert.equal(code.dateModified, "2024-01-02T00:00:00.000Z")
  assert.equal("dateCreated" in code, false)
  assert.deepEqual(code.author, [
    { "@type": "Person", name: "Ann" },
    { "@type": "Person", name: "Bo" },
  ])
  assert.deepEqual(code.isPartOf, [
    {
      "@type": "CollectionPage",
      "@id": `${SITE_URL}python/sorting/`,
      url: `${SITE_URL}python/sorting/`,
      name: "Sorting in Python",
    },
  ])

  const project = sourceCode({ ...info, sampleType: "full solution", authors: [] })
  assert.equal(project.codeSampleType, "full solution")
  assert.equal("author" in project, false)
})
