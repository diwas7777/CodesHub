/**
 * Schema.org structured data (JSON-LD) for the site's pages. Pure
 * functions with no runtime imports, so they can be unit-tested with
 * `node --test` (see `jsonld.test.ts`). `JsonLd.astro` renders the
 * result, and every URL passed in must already be absolute.
 */

export const SCHEMA_CONTEXT = "https://schema.org"

/** The repository's license, GPL-2.0. */
export const LICENSE_URL = "https://www.gnu.org/licenses/old-licenses/gpl-2.0.html"

export interface JsonLdNode {
  "@type": string
  "@id"?: string
  [property: string]: unknown
}

export interface JsonLdDocument {
  "@context": typeof SCHEMA_CONTEXT
  "@graph": JsonLdNode[]
}

/**
 * The text of a `<script type="application/ld+json">`. Every `<` is
 * written as `\u003c`, so no value from the repository, such as a file
 * name or a comment, can close the script tag or open an HTML comment.
 * JSON parsers read the escape back as `<`.
 */
export function serializeJsonLd(data: JsonLdDocument): string {
  return JSON.stringify(data).replace(/</g, "\\u003c")
}

export function graph(nodes: JsonLdNode[]): JsonLdDocument {
  return { "@context": SCHEMA_CONTEXT, "@graph": nodes }
}

export interface SiteInfo {
  name: string
  /** Home page URL. */
  url: string
  description: string
  /** Square logo image URL. */
  logo: string
  /** Source repository URL. */
  repository: string
}

/** `@id`s of the nodes every page shares, so page nodes can refer to them. */
export function siteIds(siteUrl: string) {
  return {
    website: new URL("/#website", siteUrl).href,
    organization: new URL("/#organization", siteUrl).href,
  }
}

/** The `WebSite` and the `Organization` that publishes it, on every page. */
export function siteNodes(site: SiteInfo): JsonLdNode[] {
  const ids = siteIds(site.url)
  return [
    {
      "@type": "WebSite",
      "@id": ids.website,
      name: site.name,
      url: site.url,
      description: site.description,
      inLanguage: "en",
      publisher: { "@id": ids.organization },
    },
    {
      "@type": "Organization",
      "@id": ids.organization,
      name: site.name,
      url: site.url,
      logo: { "@type": "ImageObject", url: site.logo, width: 512, height: 512 },
      sameAs: [site.repository],
    },
  ]
}

export interface Link {
  name: string
  url: string
}

/** A `BreadcrumbList` with the same names, order and links as the visible breadcrumb. */
export function breadcrumbList(trail: Link[]): JsonLdNode {
  return {
    "@type": "BreadcrumbList",
    itemListElement: trail.map((crumb, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: crumb.name,
      item: crumb.url,
    })),
  }
}

/** A `CollectionPage` whose main entity lists the page's entries in display order. */
export function collectionPage(
  page: Link & { description: string; siteUrl: string; items: Link[] }
): JsonLdNode {
  return {
    "@type": "CollectionPage",
    "@id": page.url,
    url: page.url,
    name: page.name,
    description: page.description,
    isPartOf: { "@id": siteIds(page.siteUrl).website },
    mainEntity: {
      "@type": "ItemList",
      numberOfItems: page.items.length,
      itemListElement: page.items.map((item, index) => ({
        "@type": "ListItem",
        position: index + 1,
        url: item.url,
        name: item.name,
      })),
    },
  }
}

export interface SourceCodeInfo extends Link {
  description: string
  /** Display name, such as "C++". */
  programmingLanguage: string
  repository: string
  /** `"code snippet"` for one file, `"full solution"` for a project. */
  sampleType: "code snippet" | "full solution"
  dateCreated?: string
  dateModified?: string
  /** Contributor names, as the page shows them. */
  authors: string[]
  /** The collection pages that list it. */
  partOf: Link[]
}

/** A `SoftwareSourceCode` node for a snippet or project page. */
export function sourceCode(code: SourceCodeInfo): JsonLdNode {
  return {
    "@type": "SoftwareSourceCode",
    "@id": `${code.url}#code`,
    name: code.name,
    description: code.description,
    programmingLanguage: code.programmingLanguage,
    codeRepository: code.repository,
    url: code.url,
    codeSampleType: code.sampleType,
    license: LICENSE_URL,
    ...(code.dateCreated ? { dateCreated: code.dateCreated } : {}),
    ...(code.dateModified ? { dateModified: code.dateModified } : {}),
    ...(code.authors.length > 0 ? { author: code.authors.map((name) => ({ "@type": "Person", name })) } : {}),
    isPartOf: code.partOf.map((page) => ({
      "@type": "CollectionPage",
      "@id": page.url,
      url: page.url,
      name: page.name,
    })),
  }
}
