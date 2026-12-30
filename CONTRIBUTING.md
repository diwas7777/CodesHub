# Contributing to CodesHub

Thanks for helping. New snippets, fixes for broken ones, clearer comments and better docs are all welcome.

This guide explains how to get your pull request merged quickly. The short version:

1. **Claim an issue** and wait to be assigned.
2. **Add one snippet** to the right topic folder, such as `python/sorting/`, with a clear name and an extension.
3. **Run the checks** locally, then open a pull request that says `Closes #<issue>`.

---

## Code of conduct

By taking part in this project, you agree to treat everyone with respect. Don't spam the repository with low-effort or duplicate pull requests.

---

## 1. Claim an issue first

Many people contribute at the same time, especially during Hacktoberfest. To avoid three people writing the same snippet:

1. Search the [open issues](https://github.com/diwas7777/CodesHub/issues) and [pull requests](https://github.com/diwas7777/CodesHub/pulls), and look in the topic folder, to check that nobody has done it already. The search on the [website](https://codeshub.diwas.info.np) covers every language at once.
2. Comment on an existing issue saying you'd like to work on it, or open a new one with the **Snippet proposal** form and tick *"I'd like to work on this"*.
3. **Wait until a maintainer assigns the issue to you**, then start.
4. Open your pull request with `Closes #<issue number>` in the description.

If two pull requests do the same thing, we usually keep the one from the assigned person and close the other. Small fixes such as typos don't need an issue.

Questions? Ask in [GitHub Discussions](https://github.com/diwas7777/CodesHub/discussions).

---

## 2. Where to put your file

Every file lives in a **topic folder** inside the folder for its language:

```text
<Language>/<topic>/<file>
```

For example, a merge sort in Python goes in `python/sorting/merge_sort.py`, and a Java inheritance demo goes in `java/oop/inheritance.java`. **Don't add files directly to a language folder, to the top of the repository, or to a new top-level folder.** The checks reject all three.

### Language folders

| Folder | Language | Extensions |
|---|---|---|
| `c/` | C | `.c`, `.h` |
| `cpp/` | C++ | `.cpp`, also `.cc`, `.hpp` and `.h` |
| `csharp/` | C# | `.cs` |
| `go/` | Go | `.go` |
| `html/` | HTML and CSS | `.html`, `.css`, `.js` |
| `java/` | Java | `.java` |
| `javascript/` | JavaScript | `.js`, also `.mjs` and `.jsx` |
| `php/` | PHP | `.php` |
| `python/` | Python 3 | `.py`, `.ipynb` |
| `rust/` | Rust | `.rs` |
| `typescript/` | TypeScript | `.ts`, `.tsx` |
| `bash/` | Shell | `.sh` |

Folder names are lowercase and case-sensitive. Use `cpp/`, not `Cpp/` or `C++/`, and `sorting/`, not `Sorting/`.

On 30 December 2026 the language folders were renamed to lowercase and every file moved into a topic folder. If you cloned or forked the repository before then, make a fresh clone. On macOS and Windows an old clone can keep showing the old folder names, such as `Python/`, after you pull.

### Topics

Pick the topic that fits best. The list lives in [`.github/topics.json`](.github/topics.json), and the website and the checks read it from there. Create a topic folder in a language only when you add the first file to it.

| Folder | Topic | What goes there | Example |
|---|---|---|---|
| `basics/` | Basics | Hello world, input and output, variables, loops, conditionals and simple arithmetic such as addition, area, even or odd and temperature conversion | `c/basics/area_of_circle.c` |
| `patterns/` | Patterns | Star, pyramid, number and character patterns, plus turtle drawings | `python/patterns/butterfly_pattern.py` |
| `math/` | Math | Factorial, Fibonacci, primes, Armstrong numbers, GCD, number palindromes, base conversion, fast exponentiation, the Chinese remainder theorem and FFT | `c/math/armstrong.c` |
| `strings/` | Strings | Palindromes, anagrams, pangrams, word counts and reversing text | `python/strings/Valid_Anagram.py` |
| `sorting/` | Sorting | Sorting algorithms | `cpp/sorting/Radix_sort.cpp` |
| `searching/` | Searching | Searching algorithms | `python/searching/binary_search.py` |
| `data-structures/` | Data structures | Arrays, linked lists, stacks, queues, trees, heaps, hash maps and hash sets | `cpp/data-structures/avl_tree.cpp` |
| `graphs/` | Graphs | BFS and DFS, shortest paths, minimum spanning trees and the travelling salesman problem | `cpp/graphs/dijkstra_shortest_path.cpp` |
| `dynamic-programming/` | Dynamic programming | Knapsack, longest common subsequence, matrix chain multiplication and similar problems | `cpp/dynamic-programming/0-1_Knapsack.cpp` |
| `backtracking/` | Recursion and backtracking | Sudoku, N-Queens, Tower of Hanoi, permutations, generating parentheses and the knight's tour | `python/backtracking/sudoku_solver.py` |
| `problems/` | Coding problems | LeetCode, GeeksforGeeks and interview problems that don't fit another topic | `cpp/problems/trapRainWater.cpp` |
| `oop/` | Object-oriented programming | Classes, objects, constructors, inheritance, interfaces and polymorphism | `java/oop/inheritance.java` |
| `cryptography/` | Cryptography | Ciphers, encryption and hashing | `cpp/cryptography/Caesar_Cipher.cpp` |
| `networking/` | Networking and systems | Error detection with CRC, checksums, Hamming codes and VRC, CPU scheduling, sockets, email and system checks | `c/networking/hamming.c` |
| `security/` | Security tools | Scanners, password crackers and spoofers, under the rules in [section 7](#7-security-tools) | `python/security/nmap_scanner.py` |
| `games/` | Games | Games of any size | `python/games/tictactoe.py` |
| `apps/` | Apps and utilities | Command-line, desktop and web apps and tools, such as to-do lists, password tools, calculators, shopping lists, APIs, AI agents and web pages | `java/apps/ToDoListApp.java` |

If nothing fits, ask in your issue before you start. A maintainer can add a topic to `topics.json`.

### Projects

A program with several files, such as a browser game, a Flask app or a Cargo crate, is a **project**. It gets its own folder inside a topic:

```text
javascript/games/snake_game_project/
├── index.html
├── CSS/style.css
└── main_data/music/food.mp3
rust/games/rock_paper_scissors/
├── Cargo.toml
└── src/main.rs
```

Inside a project folder you can also add HTML, CSS, images, sounds and config files. Any folder can hold docs and data: `README.md`, `.txt`, `.json`, `.csv`, `.yml`, `.toml`, `requirements.txt`, `package.json`, `Cargo.toml` and similar.

## 3. Naming your files

- **Describe what the code does.** Good names are `binary_search.py`, `DijkstraShortestPath.java` and `reverse_linked_list.cpp`. Avoid names like `solution.java`, `main.py`, `test.cpp` or `new.c`.
- **Always add the extension** for the language. A file called `flash_app` with no extension can't be checked, highlighted or run.
- **No spaces.** Use underscores, hyphens or camelCase, so `merge_sort.c` and not `merge sort.c`. The same goes for project folders.
- **Don't start a name with a hyphen**, as in `-test.py`. Command-line tools read it as an option.
- **Java.** The file name must match the public class, so `public class WordPattern` goes in `WordPattern.java`.
- **Python.** Names like `binary_search.py`, in lowercase with underscores, can be imported. Names with hyphens or spaces can't.
- Check that a file with the same name doesn't already exist in the topic folder.

## 4. What makes a good snippet

- **One change per pull request.** Add one algorithm or one program, or make one fix. Small pull requests are reviewed faster than one big one.
- **It compiles and runs.** Use the standard library where you can. If you need packages, list them in `requirements.txt`, `package.json` or `Cargo.toml` inside your project folder.
- **Explain it.** Start the file with a comment that says what it does and how to run it. For algorithms, add the time and space complexity. Add comments where the code isn't obvious.
- **Keep it small and readable.** Use meaningful variable names, and leave out unused code and dependencies you don't need.
- **Python 3**, not Python 2. In C and C++, use standard headers. Avoid `conio.h` and `windows.h`, which only exist on Windows.

## 5. What not to commit

- **Compiled programs or build output.** This means `a.out`, `.exe`, `.o`, `.class` and `.pyc` files, and the extensionless program your compiler wrote next to your `.cpp` file. Commit the source only. If you compile inside the repository, use `-o /tmp/prog` or add the output to `.gitignore`.
- **Secrets.** This means `.env` files, API keys, passwords and private keys such as `.pem` files or `id_rsa`. Everything pushed to GitHub is public, and deleting a file later doesn't remove it from history. Read keys from environment variables, and commit a `.env.example` with placeholder values if your code needs settings.
- **Empty files**, archives such as `.zip` and `.rar` files, `node_modules/`, virtual environments, IDE folders and files over 1 MB.

## 6. Copied code and licensing

CodesHub is licensed under the [GNU General Public License v2.0](LICENSE), and by contributing you agree that your contribution is licensed under it too.

- Submit code you wrote yourself.
- If you adapt someone else's code, it must be under a licence compatible with GPL-2.0. Credit it in a comment at the top of the file with the author, a link to the source and the licence.
- Don't paste solutions copied from websites, books or course material whose licence doesn't allow it. Explaining a well-known algorithm in your own code is fine.

## 7. Security tools

Snippets such as port scanners, password crackers or packet sniffers are welcome for learning. They go in a `security/` topic folder and follow two rules:

- Start the file with a comment like: `# For educational use only. Run this only against systems you own or have written permission to test.`
- No malware, credential stealers, phishing kits, or code that attacks real third-party services.

---

## Automated checks

Every pull request runs the **PR checks** workflow. It looks only at the files your pull request adds or changes, so older files never block you. It never runs your code. It only parses or compiles it.

These **file rules** fail the check:

- Compiled programs or other binary files. Images, sounds and fonts are fine inside a language folder.
- Files over 1 MB, empty files, and files saved as UTF-16 instead of UTF-8.
- `.env` files, private keys, and code containing something that looks like a real API key or token.
- New files with no extension, with spaces in their name, or with an extension that doesn't belong in their folder, such as a `.java` file in `python/`.
- New files outside a topic folder. That means files directly in a language folder such as `python/`, or in a folder that `.github/topics.json` doesn't list. The message lists the topics and suggests the closest one.
- File or folder names starting with `-`, symbolic links and Git submodules. Snippets must be regular files.
- New files at the top of the repository, or in a new top-level folder.
- `requirements.txt` lines that `pip` can't read.

A file you moved or renamed without changing its contents gets the folder and name rules only.

These **syntax and compile checks** run on changed files:

| Language | What runs |
|---|---|
| Python | `compile()`, the same check as `python3 -m py_compile` |
| C | `gcc -fsyntax-only` |
| C++ | `g++ -std=c++17 -fsyntax-only` |
| Java | `javac`, one file at a time. It finds classes in the same folder or package. |
| JavaScript | `node --check` on `.js`, `.mjs` and `.cjs` files |
| TypeScript | `tsc --noEmit`. Syntax errors fail and type errors are warnings. |
| Go | `gofmt -e`. `go vet` findings are warnings. |
| Rust | `rustc --emit=metadata` for single files. Files inside a Cargo crate get a syntax-only check with `rustfmt`, because building a crate would run its build script and dependencies. |
| PHP | `php -l` |
| C# | not checked yet |

If a check fails, open the **Details** link next to it on your pull request. The summary lists each problem with a short explanation and how to fix it. Errors are also marked on their lines in the **Files changed** tab. Push a fix to the same branch and the checks run again.

### Run the checks on your computer

You need Python 3.8 or newer and Git. The compile checks use whichever compilers you have installed and skip the rest.

```bash
# once: add the main repository as "upstream"
git remote add upstream https://github.com/diwas7777/CodesHub.git

# before each push: commit your work, then
git fetch upstream
python3 .github/scripts/check_pr.py --base upstream/main
```

The script checks committed files, so commit first. These options help:

- `--no-compile` runs only the file rules, without compilers.
- `CHECK_CC=clang CHECK_CXX=clang++ python3 .github/scripts/check_pr.py` picks a different C or C++ compiler. On macOS the script falls back to `cc` and `c++`.
- `python3 .github/scripts/check_pr.py --help` lists everything else.

---

## How to submit a pull request

1. **Fork** the repository and clone your fork.
2. **Create a branch** with a descriptive name:
   ```bash
   git checkout -b add-python-binary-search
   ```
3. **Add your file** to its topic folder, such as `python/searching/binary_search.py`, and commit with a clear message, such as `Add binary search in Python`.
4. **Run the checks** as shown above.
5. **Push** and open a pull request to `main`. Fill in the template and add `Closes #<issue number>`.

Maintainers aim to reply within a week. If a reviewer asks for changes, push them to the same branch. You don't need to open a new pull request.

## Reporting issues

- Search the [existing issues](https://github.com/diwas7777/CodesHub/issues) before creating a new one.
- Use the **Broken snippet** form for code that doesn't compile or gives wrong results, and include the error output.
- Use the **Snippet proposal** form to suggest new code. Explain what it shows, why it helps learners and which topic folder it belongs in.

Changes to the website or the automated checks are welcome too. Open an issue first so we can agree on the approach. [`site/README.md`](site/README.md) explains how the website works.
