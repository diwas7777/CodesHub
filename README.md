# CodesHub

About 270 code snippets and small projects written by students, in 11 languages and 17 topics.

Read and search all of it at **[codeshub.diwas.info.np](https://codeshub.diwas.info.np)**.

[![License: GPL-2.0](https://img.shields.io/github/license/diwas7777/CodesHub)](LICENSE)
[![Contributors](https://img.shields.io/github/contributors/diwas7777/CodesHub)](https://github.com/diwas7777/CodesHub/graphs/contributors)
[![Good first issues](https://img.shields.io/github/issues/diwas7777/CodesHub/good%20first%20issue)](https://github.com/diwas7777/CodesHub/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](CONTRIBUTING.md)

## Find code

- **On the website.** Press <kbd>⌘</kbd> <kbd>K</kbd>, or <kbd>Ctrl</kbd> <kbd>K</kbd> on Windows and Linux, to search by name, language, topic or path. Each topic has a page that lists its code in every language, such as [Sorting](https://codeshub.diwas.info.np/topics/sorting/) or [Games](https://codeshub.diwas.info.np/topics/games/).
- **On GitHub.** Open a language folder, then a topic folder, such as [`python/sorting/`](python/sorting).

## How the repository is organized

Each language has a folder, and each language folder has topic folders. A file in a topic folder is a snippet. A folder inside a topic folder is a project with several files.

```text
python/                        language
├── sorting/                   topic
│   ├── bubblesort.py          snippet
│   └── merge_sort.py
└── games/
    └── tictactoe.py
javascript/
└── games/
    └── snake_game_project/    project
        ├── index.html
        └── CSS/style.css
```

The language folders are `c/`, `cpp/`, `csharp/`, `go/`, `html/`, `java/`, `javascript/`, `php/`, `python/`, `rust/` and `typescript/`. The topics are basics, patterns, math, strings, sorting, searching, data structures, graphs, dynamic programming, recursion and backtracking, coding problems, object-oriented programming, cryptography, networking, security tools, games, and apps. [CONTRIBUTING.md](CONTRIBUTING.md#topics) has a table with what goes in each topic and an example.

## Contribute in 5 steps

1. **Claim an issue.** Pick one from the [good first issues](https://github.com/diwas7777/CodesHub/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22), or propose a snippet with the issue form. Comment that you'd like to work on it and wait until a maintainer assigns it to you.
2. **Fork** the repository and create a branch.
3. **Add your file** to `<Language>/<topic>/` with a descriptive name and its extension, such as `python/searching/binary_search.py`. A project with several files gets its own folder inside the topic.
4. **Open a pull request** with `Closes #<issue number>` in the description.
5. **Read the automated checks.** They run on every pull request and explain any problem and how to fix it. You can run them first with `python3 .github/scripts/check_pr.py --base upstream/main`.

[CONTRIBUTING.md](CONTRIBUTING.md) covers naming rules, what not to commit and how to run the checks on your computer.

## The website

The site is built from this repository with Astro and redeploys when a change to the code is merged. [site/README.md](site/README.md) explains how it works and how to run it locally.

## License

CodesHub is licensed under the [GNU General Public License v2.0](LICENSE).

## Contributors

<a href="https://github.com/diwas7777/CodesHub/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=diwas7777/CodesHub" alt="Avatars of the people who contributed to CodesHub" />
</a>
