# Contributing to CodesHub 🛠️

Thank you for your interest in contributing! 🎉
We welcome improvements of all kinds: a new code example, a fix for a broken snippet, better comments or documentation, and anything in between.

This guide explains how to get your pull request merged quickly. The short version:

1. **Claim an issue** and wait to be assigned.
2. **Add one snippet** to the right language folder, with a clear name and extension.
3. **Run the checks** locally, then open a pull request that says `Closes #<issue>`.

---

## Code of Conduct

By participating in this project, you agree to be respectful, inclusive, and constructive in all interactions. Don't spam the repository with low-effort or duplicate pull requests.

---

## 1. Claim an issue first

Many people contribute at the same time, especially during Hacktoberfest. To avoid three people writing the same snippet:

1. Search the [open issues](https://github.com/diwas7777/CodesHub/issues) and [pull requests](https://github.com/diwas7777/CodesHub/pulls), and look in the language folder, to check that nobody has done it already.
2. Comment on an existing issue saying you'd like to work on it, or open a new one with the **Snippet proposal** form and tick *"I'd like to work on this"*.
3. **Wait until a maintainer assigns the issue to you**, then start.
4. Open your pull request with `Closes #<issue number>` in the description.

If two pull requests do the same thing, we usually keep the one from the assigned person and close the other. Small fixes such as typos don't need an issue.

Questions? Ask in [GitHub Discussions](https://github.com/diwas7777/CodesHub/discussions).

---

## 2. Where files go

Every snippet lives in the folder for its language. **Don't add files to the top of the repository and don't create new top-level folders.** The checks reject both.

| Folder | Language | Extensions |
|---|---|---|
| `C/` | C | `.c`, `.h` |
| `Cpp/` | C++ | `.cpp` (also `.cc`, `.hpp`, `.h`) |
| `Csharp/` | C# | `.cs` |
| `Go/` | Go | `.go` |
| `Html/` | HTML and CSS | `.html`, `.css`, `.js` |
| `Java/` | Java | `.java` |
| `Javascript/` | JavaScript | `.js` (also `.mjs`, `.jsx`) |
| `PHP/` | PHP | `.php` |
| `Python/` | Python 3 | `.py`, `.ipynb` |
| `Rust/` | Rust | `.rs` |
| `typescript/` | TypeScript | `.ts`, `.tsx` |
| `bash/` | Shell | `.sh` |

Folder names are case-sensitive: `Cpp/`, not `C++/` or `cpp/`.

**Multi-file projects** (a game, a Flask app, a Cargo crate) go in their own subfolder, such as `Javascript/snake_game/` or `Rust/rock_paper_scissors/`. Inside a project folder you can also add HTML, CSS, images, sounds and config files.

Any language folder can hold docs and data: `README.md`, `.txt`, `.json`, `.csv`, `.yml`, `.toml`, `requirements.txt`, `package.json`, `Cargo.toml` and similar.

## 3. Naming your files

- **Describe what the code does**: `binary_search.py`, `DijkstraShortestPath.java`, `reverse_linked_list.cpp`. Avoid names like `solution.java`, `main.py`, `test.cpp` or `new.c`.
- **Always use the extension** for the language. A file called `flash_app` with no extension can't be checked, highlighted or run.
- **No spaces.** Use underscores, hyphens or camelCase: `merge_sort.c`, not `merge sort.c`.
- **Don't start a name with a hyphen** (`-test.py`): command-line tools read it as an option.
- **Java:** the file name must match the public class: `public class WordPattern` goes in `WordPattern.java`.
- **Python:** names like `binary_search.py` (lowercase, underscores) can be imported; names with hyphens or spaces can't.
- Check that a file with the same name doesn't already exist in the folder.

## 4. What makes a good snippet

- **One topic per pull request.** One algorithm, one program or one fix. Separate pull requests are reviewed faster than one big one.
- **It compiles and runs.** Use the standard library where you can. If you need packages, list them in `requirements.txt`, `package.json` or `Cargo.toml` inside your project folder.
- **Explain it.** Start the file with a comment saying what it does, how to run it and, for algorithms, the time and space complexity. Add comments where the code isn't obvious.
- **Keep it small and readable.** Meaningful variable names, no unused code, no unnecessary dependencies.
- **Python 3**, not Python 2. Standard headers in C and C++: avoid `conio.h` and `windows.h`, which only exist on Windows.

## 5. What not to commit

- **Compiled programs or build output**: `a.out`, `.exe`, `.o`, `.class`, `.pyc`, or the extensionless program your compiler produced next to your `.cpp` file. Commit the source only. If you compile inside the repository, use `-o /tmp/prog` or add the output to `.gitignore`.
- **Secrets**: `.env` files, API keys, passwords, private keys (`.pem`, `id_rsa`). Everything pushed to GitHub is public, and deleting a file later doesn't remove it from history. Read keys from environment variables, and commit a `.env.example` with placeholder values if your code needs settings.
- **Empty files**, archives (`.zip`, `.rar`), `node_modules/`, virtual environments, IDE folders, and files over 1 MB.

## 6. Copied code and licensing

CodesHub is licensed under the [GNU General Public License v2.0](LICENSE), and by contributing you agree that your contribution is licensed under it too.

- Submit code you wrote yourself.
- If you adapt someone else's code, it must be under a licence compatible with GPL-2.0, and you must credit it in a comment at the top of the file: the author, a link to the source and the licence.
- Don't paste solutions copied from websites, books or course material whose licence doesn't allow it. Explaining a well-known algorithm in your own code is fine.

## 7. Security tools

Snippets such as port scanners, password crackers or packet sniffers are welcome for learning, with two rules:

- Start the file with a comment like: `# For educational use only. Run this only against systems you own or have written permission to test.`
- No malware, credential stealers, phishing kits, or code that attacks real third-party services.

---

## Automated checks

Every pull request runs the **PR checks** workflow. It looks only at the files your pull request adds or changes, so older files never block you. It never runs your code: it only parses or compiles it.

**File rules** (they fail the check):

- Compiled programs or other binary files. Images, sounds and fonts are fine inside a language folder.
- Files over 1 MB, empty files, and files saved as UTF-16 instead of UTF-8.
- `.env` files, private keys, and code containing something that looks like a real API key or token.
- New files with no extension, with spaces in their name, or with an extension that doesn't belong in their folder (for example a `.java` file in `Python/`).
- File or folder names starting with `-`, symbolic links, and Git submodules: snippets must be regular files.
- New files at the top of the repository, or in a new top-level folder.
- `requirements.txt` lines that `pip` can't read.

**Syntax and compile checks** on changed files:

| Language | What runs |
|---|---|
| Python | `compile()`, the same check as `python3 -m py_compile` |
| C | `gcc -fsyntax-only` |
| C++ | `g++ -std=c++17 -fsyntax-only` |
| Java | `javac`, one file at a time (classes in the same folder or package are found) |
| JavaScript | `node --check` (`.js`, `.mjs`, `.cjs`) |
| TypeScript | `tsc --noEmit`; syntax errors fail, type errors are warnings |
| Go | `gofmt -e`; `go vet` findings are warnings |
| Rust | `rustc --emit=metadata` for single files; files inside a Cargo crate get a syntax-only check with `rustfmt`, because building a crate would run its build script and dependencies |
| PHP | `php -l` |
| C# | not checked yet |

If a check fails, open the **Details** link next to it on your pull request. The summary lists each problem with a short explanation and how to fix it, and errors are also marked on the lines in the **Files changed** tab. Push a fix to the same branch and the checks run again.

### Run the checks on your computer

You need Python 3.8 or newer and Git. The compile checks use whichever compilers you have installed and skip the rest.

```bash
# once: add the main repository as "upstream"
git remote add upstream https://github.com/diwas7777/CodesHub.git

# before each push: commit your work, then
git fetch upstream
python3 .github/scripts/check_pr.py --base upstream/main
```

The script checks committed files, so commit first. Useful options:

- `--no-compile` runs only the file rules, without compilers.
- `CHECK_CC=clang CHECK_CXX=clang++ python3 .github/scripts/check_pr.py` picks a different C or C++ compiler. On macOS the script falls back to `cc` and `c++` automatically.
- `python3 .github/scripts/check_pr.py --help` lists everything else.

---

## How to submit a pull request

1. **Fork** the repository and clone your fork.
2. **Create a branch** with a descriptive name:
   ```bash
   git checkout -b add-python-binary-search
   ```
3. **Add your file** to the right folder and commit with a clear message, such as `Add binary search in Python`.
4. **Run the checks** as shown above.
5. **Push** and open a pull request to `main`. Fill in the template and add `Closes #<issue number>`.

Maintainers aim to reply within a week. If a reviewer asks for changes, push them to the same branch; there's no need to open a new pull request.

## Reporting issues

- Search the [existing issues](https://github.com/diwas7777/CodesHub/issues) before creating a new one.
- Use the **Broken snippet** form for code that doesn't compile or gives wrong results, and include the error output.
- Use the **Snippet proposal** form to suggest new code. Explain what it shows and why it's useful for learners.

Changes to the website or the automated checks are welcome too: open an issue first so we can agree on the approach.

---

## Acknowledgments

Thanks for helping make CodesHub a better place to learn and share code!
