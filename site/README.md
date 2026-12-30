# CodesHub site

The website at **https://codeshub.diwas.info.np** is a static, searchable browser for every snippet and project in this repository. It shows syntax-highlighted source, GitHub links and per-file history, grouped by language and by topic.

The build reads the repository and GitHub Actions deploys the result to GitHub Pages. No generated data is committed.

**Stack:** [Astro](https://astro.build) (static output) · React islands · Tailwind CSS v4 · [shadcn/ui](https://ui.shadcn.com) on Radix primitives · cmdk · [Shiki](https://shiki.style) · Geist · Lucide.

## Local development

Requirements: Node.js 24 (22.23 or newer works) and pnpm 9. Run `corepack enable` once and pnpm comes from the `packageManager` field.

```sh
cd site
pnpm install
pnpm dev          # http://localhost:4321
```

The site reads files from **git**, not from disk. [How content is discovered](#how-content-is-discovered) explains why. To preview a new or edited snippet, `git add` it first. Restart `pnpm dev` to pick up content changes.

## Build and preview

```sh
pnpm build        # writes dist/
pnpm preview      # serves dist/ on http://localhost:4321
```

## Checks and tests

| Command             | What it does                                                |
| ------------------- | ----------------------------------------------------------- |
| `pnpm format:check` | Prettier, including `.astro` files and Tailwind class order |
| `pnpm lint`         | ESLint: TypeScript, Astro, React hooks and jsx-a11y rules   |
| `pnpm check`        | `astro check`: type-checks `.astro`, `.ts` and `.tsx` files |
| `pnpm test:unit`    | `node --test` for the pure helpers in `src/lib/*.test.ts`   |
| `pnpm test:build`   | `node --test` checks of the JSON-LD and sitemap in `dist/`  |
| `pnpm test:e2e`     | Playwright smoke suite with axe accessibility checks        |
| `pnpm test`         | Unit tests, build output tests, then end-to-end tests       |

The build output tests and the end-to-end suite run against the **production build**. Run `pnpm build` first. Before the first run, install the browser:

```sh
pnpm exec playwright install chromium
pnpm build && pnpm test:e2e
```

The suite covers:

- the home page in light and dark themes;
- a language page: its topic sections, their order, the jump links and the filter;
- a language's topic page, the topic index and a topic page;
- snippet pages: breadcrumbs, links, copying and titles made from file names;
- both project layouts;
- the command palette: open with the keyboard, search, find a topic, open a result, close with Escape and get focus back;
- the theme toggle and its persistence;
- the 404 page, the sitemap and the search index;
- `/stats.json` against the home page counts, snippet summaries and the meta descriptions of language and topic pages;
- `/llms.txt`, `/llms-full.txt` and the links to them;
- the JSON-LD of each page type and the sitemap's `lastmod`;
- the mobile navigation sheet.

Every page check fails on any **serious** or **critical** axe violation. Tests never hard-code how many files a folder holds. They count them with `git ls-files`, so new snippets don't break them.

## How content is discovered

The content model is built once per build in [`src/lib/content.ts`](src/lib/content.ts):

1. **Files.** `git ls-files -s` runs at the repository root, `site/..`. Only regular files are kept, with modes `100644` and `100755`. Symlinks and submodules are ignored. Contents come from git objects through `git cat-file --batch`, never from the working tree. The site can therefore only publish committed contents, and a symlink can never leak a file from elsewhere on the machine.
2. **Languages.** Only top-level folders listed in [`src/languages.ts`](src/languages.ts) are published. Every other folder, such as `bash/` or `guide/`, is ignored.
3. **Topics.** [`.github/topics.json`](../.github/topics.json) lists the topics in display order, each with a `slug`, a `name` and a `description`. The PR checker reads the same file. The site reads it from git like everything else, and the build stops with a clear message if the file is missing or malformed.
4. **Snippets and projects.** [`placeFile`](src/lib/topics.ts) decides where each file belongs:
   - A file directly inside a topic folder is a **snippet**. `python/sorting/merge_sort.py` becomes `/python/sorting/merge-sort-py/`.
   - Each subfolder of a topic folder is a **project** with all the files below it. `javascript/games/snake_game_project/` becomes `/javascript/games/snake-game-project/`.
   - Anything else goes to the **Other** topic with the same rules one level up. A file directly in a language folder is a snippet, and any folder that isn't a known topic is a project. The build never fails because of an unknown topic folder. The PR checker stops new files like that, so Other is normally empty. An empty topic gets no pages.
   - Projects with up to six files get tabs. Larger ones get a file sidebar.
5. **Titles and URLs.**
   - Titles come from the file or folder name. Underscores, hyphens and camelCase become words, so `tree_preOrderTrav.c` becomes "Tree Pre Order Trav". The original path is always shown next to the title.
   - The slug is the name, lower-cased, with every run of other characters turned into a hyphen. The extension is kept, so `full_pyramid` and `full_pyramid.c` stay distinct. `++` becomes `pp` and `#` becomes `sharp`.
   - If two paths in the same language and topic map to the same URL, **the build fails** with a message naming both. Rename one of them.
6. **Summaries.**
   - [`extractSummary`](src/lib/summary.ts) reads the comment or docstring at the top of each snippet: `#`, `//`, `/* */`, `"""` or `<!-- -->`, depending on the grammar. It looks past shebangs, includes and imports, and stops at the first line of code.
   - It skips license headers, author and date lines, Javadoc tags, commented-out code and the authorised-use notice of the security snippets. A comment right above a loop or a variable explains that line, so it is skipped too.
   - A summary needs at least 20 characters and 3 words, must be mostly letters, and must say more than the file name. It is cut to 160 characters, at a full stop or a word boundary.
   - A snippet with a summary shows it under its title and starts its meta description and `og:description` with it. It is also the description in the snippet's JSON-LD. Other snippets keep a description built from the title, language, size and topic.
7. **Pages.**
   - `/<language>/` lists a language's entries in one section per topic, in `topics.json` order, with jump links and a filter.
   - `/<language>/<topic>/` lists one topic in one language.
   - `/<language>/<topic>/<slug>/` shows a snippet or project. Its breadcrumbs read Home, language, topic, title.
   - `/topics/` lists every topic that has code, with counts. `/topics/<topic>/` lists that topic's entries grouped by language.
   - `/search-index.json` feeds the command palette. Each entry carries its topic, and the palette lists topics too.
   - `/llms.txt` and `/llms-full.txt` describe the site for language models. [Metadata for search engines and AI assistants](#metadata-for-search-engines-and-ai-assistants) has the details.
   - `/stats.json` has the counts the home page shows: languages, topics, snippets, projects and contributors. The contributor badge in the repository README reads it through shields.io, so the badge leaves out bots the same way the home page does.
8. **Highlighting.**
   - Shiki highlights each file at build time, with GitHub light and dark themes.
   - The grammar comes from the extension, matched case-insensitively.
   - Files without an extension use their language folder's grammar.
   - Supporting files such as CSS, JSON, YAML and Markdown use the shared table in `languages.ts`.
9. **Binary and large files.** Images, audio, archives, files containing NUL bytes and files over 200 KB are never inlined. Each one gets a card with a **View on GitHub** link.
10. **Metadata.**
    - Last-updated dates, per-file contributors, the contributor count and "Recently added" come from a single `git log --no-merges --name-status -M` pass.
    - Renames are followed back through history, so a file keeps its dates and contributors after it moves to another folder. A commit that only moves a file, without changing it, doesn't count as an update. [`followRenames`](src/lib/history.ts) has the details.
    - Commits by `github-actions[bot]` and commits whose subject contains `[skip ci]` are excluded. Other `[bot]` authors are not counted as contributors.
    - Identities that share a name, an email or a GitHub login are counted once.
    - Nothing depends on file modification times or the current time, so the same commit always builds the same site.
    - This needs full history, so CI checks out with `fetch-depth: 0`. A shallow clone fails the build in CI and prints a warning locally.

The site injects raw HTML in three places. One is Shiki's output, which escapes the source it tokenises. Another is the language logos in `src/assets/languages/`, which are vendored SVG files that a unit test scans. The third is the JSON-LD in `JsonLd.astro`: `serializeJsonLd` writes every `<` as `\u003c`, so a file name or a comment can't close the script tag. Commit messages, names and paths are always rendered as text.

## Metadata for search engines and AI assistants

- **Meta tags.** Every page has a title, a description, a canonical URL, and Open Graph and Twitter tags. Snippets with a [summary](#how-content-is-discovered) use it in their description. Language and topic pages list their counts.
- **JSON-LD.** The pure functions in [`src/lib/jsonld.ts`](src/lib/jsonld.ts) build it and [`JsonLd.astro`](src/components/JsonLd.astro) renders it:
  - every page has the `WebSite` and its publisher, the CodesHub `Organization`, with the logo and the GitHub repository in `sameAs`;
  - every page with breadcrumbs has a `BreadcrumbList`, which `Breadcrumbs.astro` builds from the trail it shows;
  - language, topic and language+topic pages, and the topic index, have a `CollectionPage` whose `ItemList` holds the listed pages in page order;
  - snippet and project pages have a `SoftwareSourceCode` with the language, the repository, the GPL-2.0 license, git dates, the contributors the page names and the pages that list it. Its `codeSampleType` is `code snippet` for a snippet and `full solution` for a project.
- **llms.txt.** [`/llms.txt`](src/pages/llms.txt.ts) follows the [llms.txt convention](https://llmstxt.org): a summary of the site, how its URLs are organized, then every topic, language, snippet and project page as one Markdown link with a one-line description. Snippets with a summary use it. [`/llms-full.txt`](src/pages/llms-full.txt.ts) has the source of every snippet under a heading with its path, about 360 KB today. Projects are left out of it. `robots.txt` and the footer link to `/llms.txt`.
- **Sitemap.** `@astrojs/sitemap` lists every page. Snippet and project pages carry `article:published_time` and `article:modified_time` from git, and the sitemap's `serialize` hook in [`astro.config.mjs`](astro.config.mjs) copies the modified time into `lastmod`. Bot commits don't count, so the same commit always builds the same sitemap. Listing pages have no `lastmod`.
- **Checks.** `pnpm test:build` parses every JSON-LD block in `dist/`. It checks the context, the types and properties, the required fields, that breadcrumbs match the visible trail and that every listed URL is a built page. It also checks that every snippet and project in the sitemap has the `lastmod` its page shows.

## Adding a language

1. Add an entry to `LANGUAGES` in [`src/languages.ts`](src/languages.ts):

   ```ts
   {
     folder: "Kotlin",           // exact folder name at the repo root
     name: "Kotlin",             // display name
     slug: "kotlin",             // URL segment: /kotlin/
     logo: "kotlin",             // src/assets/languages/kotlin.svg
     extensions: { kt: "kotlin", kts: "kotlin" }, // extension to Shiki grammar
     fallback: "kotlin",         // grammar for files without an extension
   },
   ```

   Grammars must be Shiki [bundled languages](https://shiki.style/languages). TypeScript checks this.

   Add the logo as `src/assets/languages/<logo>.svg`. Use the coloured "original" icon from [devicon](https://github.com/devicons/devicon), list it in [`LICENSE.md`](src/assets/languages/LICENSE.md) there, and check that it has a `viewBox` and no scripts, event handlers or external references. `pnpm test:unit` checks this too. If the logo is too pale to read on white, set `logoTile: "dark"`.

2. Add the folder (`"Kotlin/**"`) to both `paths` lists in [`.github/workflows/deploy-site.yml`](../.github/workflows/deploy-site.yml), so changes to it redeploy the site.
3. Add the folder to `LANG_FOLDERS` in [`.github/scripts/check_pr.py`](../.github/scripts/check_pr.py), so the PR checker accepts files in it.
4. Run `pnpm build && pnpm test:e2e`. The home-page test counts language cards, so update that number too.

## Adding or changing a topic

Edit [`.github/topics.json`](../.github/topics.json). The order of the array is the order on every page. A slug must be lowercase letters, digits and single hyphens, and `other` is reserved. The site and the PR checker pick up the change with no code edits. Moving files into a new topic folder is a separate change: use `git mv` so their history follows them.

## Interactivity and JavaScript

Pages are static HTML. The interactive parts are small React islands built from shadcn/ui components:

| Island                            | Component                         | Hydrates                 |
| --------------------------------- | --------------------------------- | ------------------------ |
| Command palette (⌘K, Ctrl+K, `/`) | cmdk inside a Radix `Dialog`      | `client:intent="search"` |
| Theme toggle                      | Radix `DropdownMenu`              | `client:intent`          |
| Mobile navigation                 | Radix `Dialog` (`Sheet`)          | `client:intent`          |
| Copy button                       | Radix `Tooltip` and a live region | `client:intent`          |
| Language filter                   | Input and list                    | `client:idle`            |

`client:intent` is a small custom directive in [`src/directives/intent.ts`](src/directives/intent.ts):

- It hydrates an island when the pointer moves over it, when focus enters it, or when someone taps it.
- A click that lands before hydration finishes is replayed afterwards.
- The `"search"` variant also responds to the keyboard shortcuts and to every `[data-search-trigger]` button.

So home, topic, snippet and project pages ship **no framework JavaScript on load**. They only have about 3 KB of gzipped inline scripts for the theme and Astro's island loader. React, Radix and cmdk load the first time someone uses a control. Language pages also hydrate the filter when the browser is idle.

Project tabs are a few lines of plain JavaScript in [`ProjectTabs.astro`](src/components/ProjectTabs.astro). They follow the WAI-ARIA tabs pattern. Without JavaScript, the files are listed one after another.

The theme (light, dark or system) is stored in `localStorage`. An inline script in the `<head>` applies it before first paint, so the wrong theme never flashes.

## Project structure

```text
site/
├── astro.config.mjs        # site URL, trailing slashes, integrations, client:intent
├── public/                 # CNAME, favicons, app icons, web manifest, Open Graph image, robots.txt (copied as-is)
├── src/
│   ├── languages.ts        # the language allowlist
│   ├── assets/languages/   # language logos (devicon, MIT), inlined at build time
│   ├── lib/                # content model, topics, git access and history, highlighting, unit tests
│   ├── directives/         # client:intent
│   ├── layouts/            # BaseLayout: head, SEO, theme script, header, footer
│   ├── components/         # Astro components; islands/ holds the React islands
│   │   └── ui/             # shadcn/ui components (generated by the shadcn CLI)
│   ├── pages/              # /, /[lang]/, /[lang]/[topic]/, /[lang]/[topic]/[slug]/, /topics/, 404, search index
│   └── styles/global.css   # Tailwind, theme tokens, code-block styles
└── tests/                  # Playwright + axe smoke tests
```

To add a shadcn/ui component, run `pnpm dlx shadcn@latest add <component>` from `site/`. Its settings are in `components.json`.

## Deployment

[`.github/workflows/deploy-site.yml`](../.github/workflows/deploy-site.yml) runs:

- **On pull requests** that touch a language folder, `.github/topics.json`, `site/` or the workflow. It runs formatting, lint, `astro check`, unit tests, the build and the Playwright suite, with a read-only token. A broken site cannot merge.
- **On pushes to `main`** that touch the same paths, and **on demand**. It runs the same checks, then deploys `site/dist` with `actions/configure-pages`, `actions/upload-pages-artifact` and `actions/deploy-pages`. Only the deploy job has `pages: write` and `id-token: write`.

The custom domain, `codeshub.diwas.info.np`, comes from [`public/CNAME`](public/CNAME). DNS does not change.

### One manual step when this merges

In the repository's settings, open **Pages**. Under **Build and deployment**, set **Source** to **GitHub Actions**.

Until then, Pages keeps serving the last build of the old `docs/` site. Its branch builds will fail now that `docs/` is gone, and so will this workflow's deploy job.

After switching, run the **Site** workflow once from the Actions tab, or push any change to a language folder. Check that the custom domain is still `codeshub.diwas.info.np` and that **Enforce HTTPS** is on.

## Troubleshooting

- **`URL collision in /python/sorting/: "python/sorting/a-b.py" and "python/sorting/a_b.py" both become "a-b-py"`.** Rename one of the files.
- **`.github/topics.json: ...`.** The topic list is missing or malformed. The message names the problem.
- **A snippet shows up under Other.** It is not inside a topic folder listed in `topics.json`. Move it with `git mv` into `<Language>/<topic>/`.
- **`The repository is a shallow clone…`.** Run `git fetch --unshallow`, or use `fetch-depth: 0` in CI.
- **A new file doesn't appear locally.** `git add` it. The site only sees files git tracks.
