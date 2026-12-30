# CodesHub site

The website at **https://codeshub.diwas.info.np**: a static, searchable browser for every snippet and project in this repository, with syntax-highlighted source, GitHub links, and per-file history.

It is generated from the repository at build time and deployed to GitHub Pages by GitHub Actions. No generated data is committed.

**Stack:** [Astro](https://astro.build) (static output) · React islands · Tailwind CSS v4 · [shadcn/ui](https://ui.shadcn.com) on Radix primitives · cmdk · [Shiki](https://shiki.style) · Geist · Lucide.

## Local development

Requirements: Node.js 24 (22.23 or newer works) and pnpm 9. Run `corepack enable` once and pnpm comes from the `packageManager` field.

```sh
cd site
pnpm install
pnpm dev          # http://localhost:4321
```

The site reads files from **git**, not from disk (see [How content is discovered](#how-content-is-discovered)). To preview a new or edited snippet, `git add` it first. Restart `pnpm dev` to pick up content changes.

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
| `pnpm test:e2e`     | Playwright smoke suite with axe accessibility checks        |
| `pnpm test`         | Unit tests, then end-to-end tests                           |

The end-to-end suite runs against the **production build**. Run `pnpm build` first. Before the first run, install the browser:

```sh
pnpm exec playwright install chromium
pnpm build && pnpm test:e2e
```

The suite covers:

- the home page in light and dark themes;
- a language page and its filter;
- snippet pages: links, copying, odd file names and extensionless files;
- both project layouts;
- the command palette: open with the keyboard, search, open a result, close with Escape and get focus back;
- the theme toggle and its persistence;
- the 404 page, the sitemap and the search index;
- the mobile navigation sheet.

Every page check fails on any **serious** or **critical** axe violation.

## How content is discovered

The content model is built once per build in [`src/lib/content.ts`](src/lib/content.ts):

1. **Files.** `git ls-files -s` runs at the repository root (`site/..`). Only regular files are kept (modes `100644` and `100755`). Symlinks and submodules are ignored. Contents come from git objects through `git cat-file --batch`, never from the working tree. The site can therefore only publish committed contents, and a symlink can never leak a file from elsewhere on the machine.
2. **Languages.** Only top-level folders listed in [`src/languages.ts`](src/languages.ts) are published. Every other folder (`bash/`, `guide/`, `postfix/`, `sieve/`, …) is ignored.
3. **Snippets and projects.**
   - A file directly inside a language folder is a **snippet**, e.g. `Python/matrix.py` → `/python/matrix-py/`.
   - Each subfolder of a language folder is a **project**, with all files below it, e.g. `Javascript/snake game project/` → `/javascript/snake-game-project/`.
   - Projects with up to six files get tabs. Larger ones get a file sidebar.
4. **Titles and URLs.**
   - Titles come from the file or folder name: underscores, hyphens and camelCase become words, e.g. `tree_preOrderTrav.c` → "Tree Pre Order Trav". The original path is always shown next to the title.
   - The slug is the name, lower-cased, with every run of other characters turned into a hyphen. The extension is kept, so `full pyramid` and `Full_Pyramid.c` stay distinct. `++` becomes `pp` and `#` becomes `sharp`.
   - If two paths in a language map to the same URL, **the build fails** with a message naming both. Rename one of them.
5. **Highlighting.**
   - Shiki highlights each file at build time, with GitHub light and dark themes.
   - The grammar comes from the extension, matched case-insensitively, so `.c++` and `.Java` work.
   - Files without an extension use their language folder's grammar.
   - Supporting files (CSS, JSON, YAML, Markdown, …) use the shared table in `languages.ts`.
6. **Binary and large files.** Images, audio, archives, files containing NUL bytes and files over 200 KB are never inlined. Each one gets a card with a **View on GitHub** link.
7. **Metadata.**
   - Last-updated dates, per-file contributors, the contributor count and "Recently added" come from a single `git log --no-merges --name-only` pass.
   - Commits by `github-actions[bot]` and commits whose subject contains `[skip ci]` are excluded. Other `[bot]` authors are not counted as contributors.
   - Identities that share a name, an email or a GitHub login are counted once.
   - Nothing depends on file modification times or the current time, so the same commit always builds the same site.
   - This needs full history: CI checks out with `fetch-depth: 0`. A shallow clone fails the build in CI and prints a warning locally.

The site's only raw HTML injection is Shiki's output, which escapes the source it tokenises. Commit messages, names and paths are always rendered as text.

## Adding a language

1. Add an entry to `LANGUAGES` in [`src/languages.ts`](src/languages.ts):

   ```ts
   {
     folder: "Kotlin",           // exact folder name at the repo root
     name: "Kotlin",             // display name
     slug: "kotlin",             // URL segment: /kotlin/
     label: "Kt",                // text on the language tile
     color: "#a97bff",           // tile colour; text colour is picked for contrast
     extensions: { kt: "kotlin", kts: "kotlin" }, // extension → Shiki grammar
     fallback: "kotlin",         // grammar for files without an extension
   },
   ```

   Grammars must be Shiki [bundled languages](https://shiki.style/languages). TypeScript checks this.

2. Add the folder (`"Kotlin/**"`) to both `paths` lists in [`.github/workflows/deploy-site.yml`](../.github/workflows/deploy-site.yml), so changes to it redeploy the site.
3. Run `pnpm build && pnpm test:e2e`. The home-page test counts language cards, so update that number too.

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

- It hydrates an island when the pointer moves over it, when focus enters it, or when it is tapped.
- A click that lands before hydration finishes is replayed afterwards.
- The `"search"` variant also responds to the keyboard shortcuts and to every `[data-search-trigger]` button.

So home, snippet and project pages ship **no framework JavaScript on load**: only about 3 KB of gzipped inline scripts for the theme and Astro's island loader. React, Radix and cmdk load the first time someone uses a control.

Project tabs are a few lines of plain JavaScript in [`ProjectTabs.astro`](src/components/ProjectTabs.astro). They follow the WAI-ARIA tabs pattern. Without JavaScript, the files are listed one after another.

The theme (light, dark or system) is stored in `localStorage`. An inline script in the `<head>` applies it before first paint, so the wrong theme never flashes.

## Project structure

```text
site/
├── astro.config.mjs        # site URL, trailing slashes, integrations, client:intent
├── public/                 # CNAME, favicon, robots.txt (copied as-is)
├── src/
│   ├── languages.ts        # the language allowlist
│   ├── lib/                # content model, git access, highlighting, helpers (+ unit tests)
│   ├── directives/         # client:intent
│   ├── layouts/            # BaseLayout: head, SEO, theme script, header, footer
│   ├── components/         # Astro components; islands/ holds the React islands
│   │   └── ui/             # shadcn/ui components (generated by the shadcn CLI)
│   ├── pages/              # /, /[lang]/, /[lang]/[slug]/, 404, search-index.json
│   └── styles/global.css   # Tailwind, theme tokens, code-block styles
└── tests/                  # Playwright + axe smoke tests
```

To add a shadcn/ui component, run `pnpm dlx shadcn@latest add <component>` from `site/`. Its settings are in `components.json`.

## Deployment

[`.github/workflows/deploy-site.yml`](../.github/workflows/deploy-site.yml) runs:

- **on pull requests** that touch a language folder, `site/` or the workflow. It runs formatting, lint, `astro check`, unit tests, the build and the Playwright suite, with a read-only token. A broken site cannot merge.
- **on pushes to `main`** (same paths) and **on demand**. It runs the same checks, then deploys `site/dist` with `actions/configure-pages`, `actions/upload-pages-artifact` and `actions/deploy-pages`. Only the deploy job has `pages: write` and `id-token: write`.

The custom domain comes from [`public/CNAME`](public/CNAME) (`codeshub.diwas.info.np`). DNS does not change.

### One manual step when this merges

In the repository's **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.

Until then, Pages keeps serving the last build of the old `docs/` site. Its branch builds will fail now that `docs/` is gone, and so will this workflow's deploy job.

After switching, run the **Site** workflow once from the Actions tab, or push any change to a language folder. Check that the custom domain is still `codeshub.diwas.info.np` and that **Enforce HTTPS** is on.

## Troubleshooting

- **`URL collision in /python/: "Python/a b.py" and "Python/a_b.py" both become "a-b-py"`.** Rename one of the files.
- **`The repository is a shallow clone…`.** Run `git fetch --unshallow`, or use `fetch-depth: 0` in CI.
- **A new file doesn't appear locally.** `git add` it. The site only sees files git tracks.
