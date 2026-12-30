#!/usr/bin/env python3
"""Check the files a CodesHub pull request adds or changes.

Run it from anywhere inside your clone before you push:

    python3 .github/scripts/check_pr.py                       # compare with upstream/main or origin/main
    python3 .github/scripts/check_pr.py --base upstream/main  # choose the branch to compare with
    python3 .github/scripts/check_pr.py --no-compile          # folder and file-name rules only

Only files added or modified since your branch split from the base branch are
checked, so problems in older files never block you unless you edit them.
Commit your changes first: the script reads committed files, not your editor.

Two kinds of checks run:

* Policy checks: binaries, oversized or empty files, secrets, missing
  extensions, spaces in names, files outside the language folders, and new
  files outside a topic folder such as python/sorting/.
* Syntax/compile checks with the toolchains it finds on your PATH (gcc, javac,
  node, rustc, ...). A missing toolchain is skipped with a note.

The script never runs contributor code. Compile checks only parse or
type-check, inside a temporary copy of the files.

Standard library only; works with Python 3.8 or newer. Set CHECK_CC,
CHECK_CXX, CHECK_JAVAC, CHECK_NODE, CHECK_NPX, CHECK_GO, CHECK_GOFMT,
CHECK_RUSTC, CHECK_RUSTFMT or CHECK_PHP to use a different compiler, and
CHECK_TYPESCRIPT_VERSION to pick the TypeScript release fetched with npx.
"""

from __future__ import annotations

import argparse
import difflib
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, Iterable, List, Optional, Sequence, Set, Tuple

# --------------------------------------------------------------------------
# Policy configuration
# --------------------------------------------------------------------------

MAX_FILE_BYTES = 1_000_000  # 1 MB per file
READ_LIMIT = 2_000_000  # bytes of each changed file read for content checks
EXPORT_LIMIT = 5_000_000  # larger files are not copied into the compile sandbox

# Language folder -> extensions that belong in it.
LANG_FOLDERS: Dict[str, Set[str]] = {
    "c": {".c", ".h"},
    "cpp": {".cpp", ".cc", ".cxx", ".c++", ".h", ".hpp", ".hh", ".hxx", ".ipp", ".tpp"},
    "csharp": {".cs", ".csx", ".csproj", ".sln"},
    "go": {".go", ".mod", ".sum"},
    "html": {".html", ".htm", ".css", ".js", ".svg"},
    "java": {".java"},
    "javascript": {".js", ".mjs", ".cjs", ".jsx", ".html", ".htm", ".css"},
    "php": {".php", ".html", ".htm", ".css", ".js"},
    "python": {".py", ".pyi", ".ipynb"},
    "rust": {".rs"},
    "typescript": {".ts", ".tsx", ".mts", ".cts", ".html", ".htm", ".css"},
    "bash": {".sh", ".bash"},
}

# The usual extension for a language folder, used in rename suggestions.
LANG_PRIMARY_EXT = {
    "c": ".c", "cpp": ".cpp", "csharp": ".cs", "go": ".go", "html": ".html",
    "java": ".java", "javascript": ".js", "php": ".php", "python": ".py",
    "rust": ".rs", "typescript": ".ts", "bash": ".sh",
}

# Where a source file with this extension belongs.
HOME_FOLDER = {
    ".c": "c", ".cpp": "cpp", ".cc": "cpp", ".cxx": "cpp", ".c++": "cpp", ".hpp": "cpp",
    ".cs": "csharp", ".go": "go", ".html": "html", ".htm": "html", ".java": "java",
    ".js": "javascript", ".mjs": "javascript", ".cjs": "javascript", ".jsx": "javascript",
    ".php": "php", ".py": "python", ".ipynb": "python", ".rs": "rust",
    ".ts": "typescript", ".tsx": "typescript", ".sh": "bash",
}

# Docs, data and config files that are fine in any language folder
# (README.md, requirements.txt, package.json, Cargo.toml, pom.xml, ...).
SUPPORT_EXTS = {
    ".md", ".txt", ".rst", ".json", ".csv", ".tsv", ".yml", ".yaml", ".toml",
    ".xml", ".lock", ".cfg", ".ini", ".sql",
}

# Extra files allowed in a project subfolder (Lang/<project>/...), such as a
# Flask app's templates or a Java project's build files.
PROJECT_EXTS = {
    ".html", ".htm", ".css", ".js", ".svg", ".sh", ".bat", ".ps1",
    ".gradle", ".kts", ".properties",
}

# Images, sounds and fonts used by web or game projects.
ASSET_EXTS = {
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".ico", ".svg",
    ".mp3", ".wav", ".ogg", ".ttf", ".otf", ".woff", ".woff2",
}

ARCHIVE_EXTS = {".zip", ".rar", ".7z", ".tar", ".gz", ".tgz", ".bz2", ".xz", ".jar", ".war"}

BUILD_OUTPUT_EXTS = {
    ".o", ".obj", ".exe", ".dll", ".so", ".dylib", ".a", ".lib", ".class",
    ".pyc", ".pyo", ".out", ".wasm", ".pdb", ".ilk",
}

# Files that may legitimately have no extension.
NO_EXTENSION_OK = {
    "Makefile", "makefile", "GNUmakefile", "Dockerfile", "Containerfile",
    "Procfile", "README", "LICENSE", "LICENCE", "COPYING", "Gemfile",
    "Rakefile", "Vagrantfile", "CODEOWNERS", "CNAME", "Pipfile",
}

# Dotfiles that are fine to commit.
DOTFILES_OK = {
    ".gitignore", ".gitattributes", ".gitkeep", ".keep", ".editorconfig",
    ".prettierrc", ".prettierignore", ".eslintrc", ".eslintignore", ".nvmrc",
    ".python-version", ".dockerignore", ".npmignore", ".babelrc", ".nojekyll",
    ".htaccess", ".clang-format", ".flake8", ".pylintrc",
    ".env.example", ".env.sample", ".env.template",
}

# Files that are allowed to be empty.
EMPTY_OK = {"__init__.py", ".gitkeep", ".keep", "py.typed"}

ENV_TEMPLATES = {".env.example", ".env.sample", ".env.template"}
SECRET_EXTS = {".pem", ".key", ".p12", ".pfx", ".jks", ".keystore"}
SECRET_NAMES = {".npmrc", ".pypirc", ".netrc", ".htpasswd"}
SSH_KEY_PREFIXES = ("id_rsa", "id_dsa", "id_ecdsa", "id_ed25519")

# Well-known credential formats. Matches are reported by line, never echoed.
SECRET_PATTERNS: List[Tuple[str, "re.Pattern[str]"]] = [
    ("private key", re.compile(r"-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY")),
    ("AWS access key", re.compile(r"\b(?:AKIA|ASIA)[0-9A-Z]{16}\b")),
    ("GitHub token", re.compile(r"\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})\b")),
    ("Google API key", re.compile(r"\bAIza[0-9A-Za-z_\-]{35}\b")),
    ("OpenAI or Anthropic API key", re.compile(r"\bsk-(?:proj-|ant-[a-z0-9]{2,8}-)[A-Za-z0-9_\-]{20,}")),
    ("Slack token", re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{10,}")),
    ("Stripe secret key", re.compile(r"\b[sr]k_live_[0-9A-Za-z]{20,}")),
]

# Headers that only exist on Windows or in Turbo C. Code that includes them
# can't be compiled on the Linux CI machine, so we warn instead of failing.
PLATFORM_HEADERS = {
    "conio.h", "windows.h", "graphics.h", "dos.h", "winsock2.h", "winsock.h",
    "direct.h", "process.h", "io.h", "bios.h", "alloc.h", "mmsystem.h",
}

# TypeScript diagnostics about the environment (missing @types/node, an npm
# package that isn't installed). They say nothing about the snippet itself.
TS_ENVIRONMENT_CODES = {"2307", "2580", "2591", "2584", "2792", "2875", "7016"}

STATUS_NEW = {"A", "C", "R"}

# The topic list. New files go in <Language>/<topic>/, where <topic> is a slug from this file.
TOPICS_FILE = ".github/topics.json"

# Hints for suggesting a topic from a file or folder name. The first topic with a word that
# matches wins. Each pattern must match a whole word of the name, so "prim" doesn't match "prime".
TOPIC_HINTS: List[Tuple[str, str]] = [
    ("security", r"\w*crack\w*|spoof\w*|\w*scanner|nmap|\w*flood\w*|recon|subdomains?|sniff\w*|keylog\w*|brute\w*"),
    ("cryptography", r"\w*cipher|encrypt\w*|decrypt\w*|caesar|vigenere|rsa|md5|sha\d*|hashing"),
    ("sorting", r"\w*sort\w*"),
    ("graphs", r"graphs?|dijkstras?|bfs|dfs|floyds?|warshall|kruskals?|prims?|salesman|tsp|topological|bellman"),
    ("dynamic-programming", r"knapsack|lcs|kadanes?|dynamic|dp|coin|chain|edit"),
    ("backtracking", r"sudoku|suduko|queens?|hanoi|permutations?|parenthes[ie]s|backtrack\w*|knights?|maze|"
                     r"combination\w*|subsets"),
    ("oop", r"objects?|inheritance|polymorphism\w*|encapsulation|abstraction|interfaces?|constructors?|oop"),
    ("games", r"\w*game|tictactoe|tic|snake|hangman|guess\w*|rock|quiz\w*|pong|chess"),
    ("apps", r"app|todo\w*|manager|management|generator|clock|downloader|tracker|api|bot|agent|cli|shopping\w*|"
             r"directory|password"),
    ("data-structures", r"trees?|bst|binarytree|linked\w*|stacks?|queues?|heaps?|hash|map|set|hashmap|hashset|"
                        r"arrays?|trie|nodes?|list"),
    ("searching", r"\w*search|occurr?ences?|\w*occurr?ence"),
    ("patterns", r"\w*patterns?|\w*pyramid\w*|stars?|triangle|diamond|butterfly|pascals?|spiral|rhombus|hollow|"
                 r"spirograph|turtle"),
    ("networking", r"tcp\w*|udp|socket|crc|checksum|hamming|vrc|parity|e?mail|smtp|http|ping|\w*speedtest|"
                   r"scheduling|sjf|fcfs"),
    ("math", r"factorial|fibonacci\w*|primes?|armstrong|gcd|lcm|roman|exponentiation|power|sqrt|matrix|theorem|"
             r"series|magic|spy|digits?|decimal|complement|natural|binomial"),
    ("strings", r"strings?|anagram|pangram|palindrom\w*|words?|vowels?|substring|prefix|sentence"),
    ("basics", r"hello\w*|helloworld|add\w*|area\w*|even|odd|leap|swap|switch\w*|loop|for|temperature|interest|"
               r"calculator|input|variables?|arrow|function"),
]

# --------------------------------------------------------------------------
# Data types
# --------------------------------------------------------------------------


@dataclass
class Change:
    status: str  # git status letter: A, M, R, C or T
    path: str
    mode: str = "100644"
    sha: str = ""
    old_path: Optional[str] = None
    old_sha: str = ""  # blob before the change, from `git diff --raw`

    @property
    def is_new(self) -> bool:
        return self.status in STATUS_NEW

    @property
    def is_pure_move(self) -> bool:
        """A rename that leaves the contents unchanged: the blob is the same before and after.

        Git's similarity score is rounded, so it can't tell a pure move from a small edit.
        """
        return self.status == "R" and bool(self.sha) and self.old_sha == self.sha


@dataclass
class FileInfo:
    size: int
    data: bytes  # first READ_LIMIT bytes
    git_says_binary: bool = False


@dataclass
class Finding:
    level: str  # "error", "warning" or "notice"
    rule: str
    path: Optional[str]
    title: str
    message: str
    fix: str = ""
    line: Optional[int] = None
    detail: str = ""

    def as_dict(self) -> dict:
        return {k: v for k, v in self.__dict__.items() if v not in (None, "")}


@dataclass
class Topic:
    slug: str
    name: str
    description: str


@dataclass
class PolicyContext:
    base_top_dirs: Set[str]
    base_dirs: Set[str]
    maintainer: bool = False
    # Topic slug -> Topic, in display order. Empty when there is no topics file: then the
    # topic-folder rule is off and every subfolder of a language folder is a project.
    topics: Dict[str, Topic] = field(default_factory=dict)


# --------------------------------------------------------------------------
# Small helpers
# --------------------------------------------------------------------------


def split_ext(name: str) -> str:
    """Return the extension of a file name ('' for none), keeping its case."""
    if name.startswith(".") and name.count(".") == 1:
        return ""  # a dotfile such as .gitignore
    dot = name.rfind(".")
    return "" if dot <= 0 else name[dot:]


def basename(path: str) -> str:
    return path.rsplit("/", 1)[-1]


def top_level(path: str) -> Optional[str]:
    return path.split("/", 1)[0] if "/" in path else None


def is_binary(data: bytes) -> bool:
    """Git's own heuristic: a NUL byte in the first 8000 bytes."""
    return b"\0" in data[:8000]


def has_utf16_bom(data: bytes) -> bool:
    return data[:2] in (b"\xff\xfe", b"\xfe\xff")


def decode(data: bytes) -> str:
    return data.decode("utf-8", errors="replace")


def human_size(size: int) -> str:
    if size >= 1_000_000:
        return "%.1f MB" % (size / 1_000_000)
    return "%d KB" % max(1, round(size / 1000))


def compiled_kind(data: bytes) -> Optional[str]:
    """Name the kind of compiled program a binary blob is, if we recognise it."""
    head = data[:4]
    if head == b"\x7fELF":
        return "a Linux program (ELF executable)"
    if head in (b"\xcf\xfa\xed\xfe", b"\xce\xfa\xed\xfe", b"\xfe\xed\xfa\xcf", b"\xfe\xed\xfa\xce"):
        return "a macOS program (Mach-O executable)"
    if head == b"\xca\xfe\xba\xbe":
        return "a compiled Java class or macOS universal program"
    if data[:2] == b"MZ":
        return "a Windows program (.exe or .dll)"
    return None


def suggest_folder(path: str) -> Optional[str]:
    return HOME_FOLDER.get(split_ext(basename(path)).lower())


def parse_topics(text: str) -> Dict[str, Topic]:
    """Read topics.json: an array of {"slug", "name", "description"} objects, in display order."""
    data = json.loads(text)
    if not isinstance(data, list):
        raise ValueError("expected a JSON array of topics")
    topics: Dict[str, Topic] = {}
    for item in data:
        if not isinstance(item, dict) or not all(isinstance(item.get(k), str) for k in ("slug", "name", "description")):
            raise ValueError("every topic needs a \"slug\", a \"name\" and a \"description\"")
        topics[item["slug"]] = Topic(item["slug"], item["name"].strip(), item["description"].strip())
    return topics


def project_root(path: str, topics: Dict[str, Topic]) -> Optional[str]:
    """The project folder a file belongs to, or None for a single-file snippet.

    Lang/<topic>/<project>/... is a project inside a topic. Without topics, or in a folder
    that isn't a topic, the old rule applies: every subfolder of a language folder is a project.
    """
    parts = path.split("/")
    if top_level(path) not in LANG_FOLDERS or len(parts) < 3:
        return None
    if topics and parts[1] in topics:
        return "/".join(parts[:3]) if len(parts) >= 4 else None
    return "/".join(parts[:2])


def _name_words(name: str) -> List[str]:
    stem = name[: -len(split_ext(name))] if split_ext(name) else name
    stem = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", stem)
    stem = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1_\2", stem)
    return [word for word in re.split(r"[^a-z0-9]+", stem.lower()) if word]


def _normal_topic(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def suggest_topic(names: Sequence[str], topics: Dict[str, Topic]) -> Optional[str]:
    """Guess the topic for a file from its folder or file names, or None if nothing fits.

    A name that is a misspelling or a variant of a topic (`Sorting`, `data_structures`,
    `ObjectOrientedProgramming`) wins. Otherwise the words in the names are matched
    against TOPIC_HINTS.
    """
    variants: Dict[str, str] = {}
    for slug, topic in topics.items():
        variants[_normal_topic(slug)] = slug
        variants[_normal_topic(topic.name)] = slug
        variants[_normal_topic(topic.name).replace("-", "")] = slug
    for name in names:
        key = _normal_topic(name)
        if key in variants:
            return variants[key]
        close = difflib.get_close_matches(key, list(variants), n=1, cutoff=0.8)
        if close:
            return variants[close[0]]
    words = [word for name in names for word in _name_words(name)]
    for slug, pattern in TOPIC_HINTS:
        if slug in topics and any(re.fullmatch(pattern, word) for word in words):
            return slug
    return None


def _is_topic_variant(name: str, topic: Topic) -> bool:
    """True when a folder name is the topic in another case or spelling: `Sorting`, `data_structures`."""
    forms = {_normal_topic(topic.slug), _normal_topic(topic.name)}
    return _normal_topic(name) in forms | {form.replace("-", "") for form in forms}


def topic_list(topics: Dict[str, Topic]) -> str:
    """The topics as a Markdown list, one line each."""
    return "\n".join("- `%s`: %s" % (slug, topic.description) for slug, topic in topics.items())


def secret_file_reason(path: str) -> Optional[str]:
    name = basename(path)
    lower = name.lower()
    if lower in ENV_TEMPLATES:
        return None
    if lower == ".env" or lower.startswith(".env.") or lower.endswith(".env"):
        return "`.env` files usually hold passwords and API keys"
    if lower.startswith(SSH_KEY_PREFIXES):
        return "this looks like an SSH key"
    if split_ext(lower) in SECRET_EXTS:
        return "`%s` files usually hold private keys or certificates" % split_ext(lower)
    if lower in SECRET_NAMES:
        return "`%s` files often contain login tokens" % name
    return None


def find_secrets(text: str) -> List[Tuple[int, str]]:
    hits = []
    for number, line in enumerate(text.splitlines(), 1):
        for kind, pattern in SECRET_PATTERNS:
            if pattern.search(line):
                hits.append((number, kind))
                break
    return hits


_REQ_NAME = r"[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?"
_REQ_OP = r"(?:===|==|~=|!=|<=|>=|<|>)"
_REQ_VERSION = r"%s\s*[A-Za-z0-9.*+!_-]+" % _REQ_OP
REQUIREMENT_RE = re.compile(
    r"^{name}\s*(?:\[\s*(?:{name}\s*(?:,\s*{name}\s*)*)?\])?\s*"
    r"(?:@\s*\S+|\(?\s*{ver}(?:\s*,\s*{ver})*\s*\)?)?\s*(?:;.*)?$".format(name=_REQ_NAME, ver=_REQ_VERSION)
)
REQUIREMENT_URL_RE = re.compile(r"^(?:git\+|hg\+|svn\+|bzr\+|https?://|file:|\.{0,2}/)\S+$")


def check_requirements(text: str) -> List[Tuple[int, str]]:
    """Return (line number, line) for lines pip could not read as a requirement."""
    bad = []
    pending = ""
    start = 0
    for number, raw in enumerate(text.splitlines(), 1):
        line = raw.rstrip()
        if not pending:
            start = number
        if line.endswith("\\"):
            pending += line[:-1] + " "
            continue
        line = pending + line
        pending = ""
        line = re.sub(r"(^|\s)#.*$", "", line).strip()  # comments need a space before '#'
        line = re.sub(r"\s+--[a-z-]+(?:[= ]\S+)?", "", line).strip()  # --hash=..., per-line options
        if not line or line.startswith("-"):
            continue
        if REQUIREMENT_RE.match(line) or REQUIREMENT_URL_RE.match(line) or line.endswith((".whl", ".tar.gz", ".zip")):
            continue
        bad.append((start, raw.strip()))
    return bad


# --------------------------------------------------------------------------
# Policy checks (pure functions; unit-tested)
# --------------------------------------------------------------------------


def check_file(change: Change, info: FileInfo, ctx: PolicyContext) -> Tuple[List[Finding], bool]:
    """Run the policy rules on one changed file.

    Returns the findings and whether the file should go on to compile checks.
    """
    path = change.path
    name = basename(path)
    ext = split_ext(name)
    top = top_level(path)
    out: List[Finding] = []

    def add(level: str, rule: str, title: str, message: str, fix: str = "", line: Optional[int] = None) -> None:
        out.append(Finding(level, rule, path, title, message, fix, line))

    dashed = next((part for part in path.split("/") if part.startswith("-")), None)
    if dashed is not None:
        # Compilers would read a name like "-fplugin=x.so" as an option, so such files never reach them.
        add("error", "dash-in-path", "Name starts with a hyphen",
            "`%s` starts with `-`. Command-line tools read names like that as options, so this file can't be "
            "checked safely." % dashed,
            "Rename it so that no file or folder name starts with `-`, for example "
            "`git mv -- \"%s\" \"%s\"`." % (path, path.replace("/-", "/").lstrip("-")))
        return out, False

    if change.mode == "160000":
        add("error", "submodule", "Git submodule added",
            "This is a Git submodule, which is a link to another repository. Snippets must be regular files "
            "stored in this repository.",
            "Remove it with `git rm %s` and copy in the source files you need, if their licence allows it." % path)
        return out, False
    if change.mode == "120000":
        add("error", "symlink", "Symbolic link added",
            "This is a symbolic link, but snippets must be regular files. Links break on Windows and can point "
            "outside the repository.",
            "Replace the link with a copy of the real file: `git rm %s`, copy the file there, then commit." % path)
        return out, False

    reason = secret_file_reason(path)
    if reason:
        add("error", "secret-file", "Secret file committed",
            "%s%s, and everything pushed to GitHub is public, even after you delete it." % (reason[0].upper(), reason[1:]),
            "Remove it with `git rm --cached %s`, add it to `.gitignore`, and commit. "
            "If it holds a real key or password, revoke it now. Deleting the file does not remove it from Git history. "
            "To show which settings your code needs, commit a `.env.example` with placeholder values instead." % path)
        return out, False

    if change.is_pure_move:
        # Moved without changes: the contents were already on the base branch, so only the
        # rules about the new location and name apply.
        return _location_findings(path, name, ext, top, decode(info.data), ctx), False

    data = info.data
    compile_ok = True

    if info.size > MAX_FILE_BYTES:
        add("error", "too-large", "File too large",
            "This file is %s; the limit is %s per file." % (human_size(info.size), human_size(MAX_FILE_BYTES)),
            "Snippets should be small. Leave out large data sets, videos and generated files, and link to them instead.")
        compile_ok = False

    if has_utf16_bom(data):
        add("error", "utf16", "File saved as UTF-16",
            "This file is saved as UTF-16 text, which compilers, pip and GitHub's diff view can't read.",
            "Save it as UTF-8. In VS Code, click the encoding in the status bar and choose *Save with Encoding* > *UTF-8*. "
            "In PowerShell, `pip freeze > requirements.txt` writes UTF-16; use "
            "`pip freeze | Out-File -Encoding utf8 requirements.txt` instead.")
        return out, False

    if is_binary(data) or info.git_says_binary:
        kind = compiled_kind(data)
        lower_ext = ext.lower()
        if kind or lower_ext in BUILD_OUTPUT_EXTS:
            add("error", "compiled-binary", "Compiled program committed",
                "This is %s, not source code. Build output can't be reviewed, only runs on one kind of computer, "
                "and anyone can rebuild it from your source file." % (kind or "a `%s` build output file" % ext),
                "Delete it with `git rm %s` and commit. To keep it out next time, compile to a folder outside the "
                "repository, such as `g++ prog.cpp -o /tmp/prog`, or add the program name to `.gitignore`." % path)
        elif lower_ext in ARCHIVE_EXTS:
            add("error", "archive", "Archive committed",
                "Archives such as `%s` files can't be reviewed on GitHub." % ext,
                "Unpack it and commit the source files themselves.")
        elif lower_ext in ASSET_EXTS:
            # An image, sound or font used by a project: fine, as long as it is in the right place.
            if change.is_new:
                out.extend(_location_findings(path, name, ext, top, "", ctx))
        else:
            add("error", "binary-file", "Binary file committed",
                "This is a binary file, so reviewers can't read it in the pull request.",
                "Commit source code as plain text. Images, sounds and fonts are fine inside a project folder, "
                "for example `javascript/my_game/img/player.png`.")
        return out, False

    text = decode(data)
    if not text.strip() and name not in EMPTY_OK:
        add("error", "empty-file", "Empty file",
            "This file is empty.",
            "Add your code to it, or remove it with `git rm %s` if you added it by mistake." % path)
        compile_ok = False

    for line, kind in find_secrets(text):
        add("error", "secret-content", "Possible secret in code",
            "Line %d looks like a %s. Anything pushed to GitHub is public." % (line, kind),
            "Remove it and read the value from an environment variable instead, such as `os.environ[\"API_KEY\"]`. "
            "If it is a real key, revoke it now. It stays in Git history even after you delete it.",
            line)

    if re.fullmatch(r"requirements[\w.-]*\.txt", name) and compile_ok:
        for line, content in check_requirements(text)[:5]:
            add("error", "requirements", "Invalid line in requirements.txt",
                "Line %d isn't a package requirement, so `pip install -r %s` fails: `%s`"
                % (line, name, content[:80]),
                "List one package per line, such as `streamlit==1.42.2`. Put instructions like how to run the app "
                "in a README.md, or in a comment line starting with `#`.",
                line)

    if change.is_new:
        out.extend(_location_findings(path, name, ext, top, text, ctx))

    return out, compile_ok


def _location_findings(path: str, name: str, ext: str, top: Optional[str], text: str,
                       ctx: PolicyContext) -> List[Finding]:
    """Rules about where a new file lives and what it's called."""
    out: List[Finding] = []
    structural = "warning" if ctx.maintainer else "error"
    folders = ", ".join("`%s/`" % f for f in sorted(LANG_FOLDERS, key=str.lower))

    if top is None:
        home = suggest_folder(path) or "python"
        if ctx.topics:
            topic = suggest_topic([name], ctx.topics) or "<topic>"
            example = "`git mv %s %s/%s/%s`" % (name, home, topic, name)
            where = "Snippets live in a topic folder inside a language folder, such as `%s/%s/`." % (
                home, topic if topic != "<topic>" else next(iter(ctx.topics)))
        else:
            example = "`git mv %s %s/%s`" % (name, home, name)
            where = "Snippets live in a language folder: %s." % folders
        out.append(Finding(
            structural, "root-file", path, "File added to the repository root",
            "New files can't go in the top folder of the repository. %s" % where,
            "Move it there with a descriptive name, for example %s." % example))
        return out

    if top not in ctx.base_top_dirs and top not in LANG_FOLDERS:
        twin = next((d for d in ctx.base_top_dirs | set(LANG_FOLDERS) if d.lower() == top.lower()), None)
        home = twin or suggest_folder(path)
        topic = (suggest_topic([top, name], ctx.topics) or "<topic>") if ctx.topics else None
        inside = "%s/%s/" % (home, topic) if topic else "%s/" % home
        if twin:
            hint = "Folder names are case-sensitive. Use `%s/`, not `%s/`." % (twin, top)
        elif home:
            hint = ("Move your files into `%s`. A multi-file project goes in its own folder there, such as `%s%s/`."
                    % (inside, inside, top))
        else:
            hint = ("Move your files into the language folder they belong to. A multi-file project goes in its own "
                    "folder inside a topic folder, such as `python/games/%s/`." % top)
        out.append(Finding(
            structural, "new-top-level-dir", path, "New top-level folder",
            "`%s/` would be a new top-level folder. Snippets go in an existing language folder: %s." % (top, folders),
            hint))
        return out

    parts = path.split("/")
    for depth, part in enumerate(parts):
        prefix = "/".join(parts[: depth + 1])
        is_file = depth == len(parts) - 1
        if " " in part and (is_file or prefix not in ctx.base_dirs):
            fixed = "/".join(parts[:depth] + [re.sub(r"\s+", "_", part)])
            out.append(Finding(
                "error", "space-in-path", path, "Space in file or folder name",
                "`%s` has a space in it. Spaces break command lines and links." % part,
                "Rename it with underscores or hyphens, for example `git mv \"%s\" %s`." % (prefix, fixed)))
            break

    if ctx.topics and top in LANG_FOLDERS:
        out.extend(_topic_findings(path, parts, ctx, structural))

    if not ext:
        if name in NO_EXTENSION_OK or name in DOTFILES_OK:
            return out
        guess = _guess_extension(top, text)
        fix = ("Rename it, for example `git mv %s %s%s`." % (path, path, guess) if guess
               else "Rename it with the extension for its language, such as `.py`, `.java` or `.cpp`.")
        out.append(Finding(
            "error", "no-extension", path, "File has no extension",
            "`%s` has no extension, so editors, GitHub and these checks can't tell which language it is." % name,
            fix))
        return out

    if name in DOTFILES_OK or top not in LANG_FOLDERS:
        return out
    allowed = LANG_FOLDERS[top] | SUPPORT_EXTS | ASSET_EXTS
    if project_root(path, ctx.topics):
        allowed = allowed | PROJECT_EXTS
    if ext in allowed:
        return out
    if ext.lower() in allowed:
        out.append(Finding(
            "error", "extension-case", path, "Extension in the wrong case",
            "`%s` should be lowercase `%s`. Compilers look for the lowercase extension." % (ext, ext.lower()),
            "Rename it: `git mv %s %s`." % (path, path[: -len(ext)] + ext.lower())))
        return out
    home = suggest_folder(path)
    if home and home != top:
        moved = "%s/%s" % (home, path.split("/", 1)[1])
        fix = "Move it to the `%s/` folder: `git mv %s %s`." % (home, path, moved)
    else:
        shown = ", ".join("`%s`" % e for e in sorted(LANG_FOLDERS[top]))
        fix = ("`%s/` takes %s files, plus docs and data such as `.md`, `.txt` and `.json`. "
               "If this file is part of a multi-file project, put the project in its own subfolder." % (top, shown))
    out.append(Finding(
        "error", "wrong-folder", path, "File in the wrong language folder",
        "`%s` files don't belong in `%s/`." % (ext, top), fix))
    return out


def _topic_findings(path: str, parts: List[str], ctx: PolicyContext, level: str) -> List[Finding]:
    """New files in a language folder must sit in a topic folder: <Lang>/<topic>/..."""
    lang = parts[0]
    if len(parts) >= 3 and parts[1] in ctx.topics:
        return []
    listing = "The topic folders are:\n\n%s" % topic_list(ctx.topics)
    if len(parts) == 2:
        guess = suggest_topic([parts[1]], ctx.topics)
        target = "%s/%s/%s" % (lang, guess or "<topic>", parts[1])
        title = "File not in a topic folder"
        message = ("`%s` is directly in `%s/`. Files go in a topic folder inside the language folder, such as "
                   "`%s/%s/`." % (path, lang, lang, guess or next(iter(ctx.topics))))
        if guess:
            first = "`%s` looks like the closest topic: `git mv %s %s`." % (guess, path, target)
        else:
            first = "Pick the topic that fits best and move the file: `git mv %s %s`." % (path, target)
    else:
        folder = parts[1]
        guess = suggest_topic([folder] + parts[2:], ctx.topics)
        title = "Unknown topic folder"
        message = ("`%s/%s/` is not a topic folder. New files go in one of the topic folders listed in `%s`."
                   % (lang, folder, TOPICS_FILE))
        if guess and _is_topic_variant(folder, ctx.topics[guess]):
            first = "Folder names must match exactly. Use `%s/%s/`, not `%s/%s/`." % (lang, guess, lang, folder)
        elif guess:
            first = ("`%s` looks like the closest topic. If `%s/` is a multi-file project, move it inside the "
                     "topic: `git mv %s/%s %s/%s/%s`." % (guess, folder, lang, folder, lang, guess, folder))
        else:
            first = ("Move your files into the topic that fits best. A multi-file project goes in its own folder "
                     "inside a topic, such as `%s/apps/%s/`." % (lang, folder))
    return [Finding(level, "topic-folder", path, title, message, "%s\n\n%s" % (first, listing))]


def _guess_extension(top: Optional[str], text: str) -> Optional[str]:
    first = text.lstrip()[:200]
    if first.startswith("#!"):
        shebang = first.splitlines()[0]
        for needle, guess in (("python", ".py"), ("node", ".js"), ("bash", ".sh"), ("/sh", ".sh"), ("php", ".php")):
            if needle in shebang:
                return guess
    return LANG_PRIMARY_EXT.get(top or "")


# --------------------------------------------------------------------------
# Git access
# --------------------------------------------------------------------------


class GitError(RuntimeError):
    pass


class Git:
    def __init__(self, repo: str):
        self.repo = repo

    def run(self, *args: str, input_bytes: Optional[bytes] = None) -> bytes:
        cmd = ["git", "-C", self.repo, "-c", "core.quotepath=off", "--literal-pathspecs", *args]
        proc = subprocess.run(cmd, input=input_bytes, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        if proc.returncode != 0:
            raise GitError("`git %s` failed: %s" % (" ".join(args), decode(proc.stderr).strip()))
        return proc.stdout

    def rev(self, ref: str) -> str:
        try:
            return decode(self.run("rev-parse", "--verify", "--quiet", ref + "^{commit}")).strip()
        except GitError:
            hint = " Run `git fetch upstream` or `git fetch origin` first." if "/" in ref else ""
            raise GitError("Couldn't find `%s`.%s" % (ref, hint)) from None

    def ref_exists(self, ref: str) -> bool:
        try:
            self.rev(ref)
            return True
        except GitError:
            return False

    def changes(self, base: str, head: str) -> List[Change]:
        raw = self.run("diff", "--raw", "-z", "--no-abbrev", "--find-renames", "--no-ext-diff", base, head)
        tokens = raw.split(b"\0")
        result: List[Change] = []
        i = 0
        while i < len(tokens):
            meta = decode(tokens[i])
            if not meta.startswith(":"):
                i += 1
                continue
            _, new_mode, old_sha, new_sha, status = meta[1:].split(" ")
            letter = status[0]
            if letter in "RC":
                old, new = decode(tokens[i + 1]), decode(tokens[i + 2])
                i += 3
            else:
                old, new = None, decode(tokens[i + 1])
                i += 2
            if letter in "AMRCT":
                result.append(Change(letter, new, new_mode, new_sha, old, old_sha))
        return result

    def binary_paths(self, base: str, head: str) -> Set[str]:
        """Paths git itself treats as binary (numstat shows '-')."""
        raw = self.run("diff", "--numstat", "-z", "--no-renames", "--no-ext-diff", base, head)
        found = set()
        for entry in raw.split(b"\0"):
            parts = decode(entry).split("\t", 2)
            if len(parts) == 3 and parts[0] == "-" and parts[1] == "-":
                found.add(parts[2])
        return found

    def tree_dirs(self, rev: str) -> Tuple[Set[str], Set[str]]:
        """Return (top-level folders, every folder) in a commit."""
        raw = self.run("ls-tree", "-r", "-d", "-z", "--name-only", rev)
        dirs = {decode(d) for d in raw.split(b"\0") if d}
        return {d for d in dirs if "/" not in d}, dirs

    def tree_files(self, rev: str, paths: Sequence[str] = ()) -> List[Tuple[str, str, int, str]]:
        """Return (mode, sha, size, path) for the blobs under the given paths."""
        raw = self.run("ls-tree", "-r", "-l", "-z", rev, "--", *paths)
        entries = []
        for item in raw.split(b"\0"):
            if not item:
                continue
            meta, _, name = decode(item).partition("\t")
            mode, kind, sha, size = meta.split()
            if kind == "blob":
                entries.append((mode, sha, int(size) if size.isdigit() else 0, name))
        return entries

    def read_blob(self, sha: str, limit: int) -> Tuple[int, bytes]:
        size = int(decode(self.run("cat-file", "-s", sha)).strip())
        proc = subprocess.Popen(["git", "-C", self.repo, "cat-file", "blob", sha], stdout=subprocess.PIPE)
        assert proc.stdout is not None
        data = proc.stdout.read(limit)
        proc.stdout.close()
        proc.wait()
        return size, data

    def read_blobs(self, shas: Sequence[str]) -> Dict[str, bytes]:
        """Read whole blobs in one `git cat-file --batch` call."""
        if not shas:
            return {}
        raw = self.run("cat-file", "--batch", input_bytes=("\n".join(shas) + "\n").encode())
        blobs: Dict[str, bytes] = {}
        pos = 0
        while pos < len(raw):
            end = raw.index(b"\n", pos)
            header = decode(raw[pos:end]).split()
            pos = end + 1
            if len(header) < 3 or header[1] == "missing":
                continue
            size = int(header[2])
            blobs[header[0]] = raw[pos:pos + size]
            pos += size + 1
        return blobs


# --------------------------------------------------------------------------
# Compile checks
# --------------------------------------------------------------------------

PY_CHECK = r"""
import json, sys, warnings
warnings.simplefilter("ignore")
path = sys.argv[1]
with open(path, "rb") as handle:
    source = handle.read()
try:
    compile(source, path, "exec", dont_inherit=True)
except SyntaxError as exc:
    print(json.dumps({"line": exc.lineno, "msg": "%s: %s" % (type(exc).__name__, exc.msg)}))
    sys.exit(1)
except Exception as exc:
    print(json.dumps({"line": None, "msg": "%s: %s" % (type(exc).__name__, exc)}))
    sys.exit(1)
"""

STDCXX_SHIM = """\
// Stand-in for GCC's <bits/stdc++.h> so the checks also work with clang.
#include <algorithm>
#include <array>
#include <bitset>
#include <cassert>
#include <cctype>
#include <cfloat>
#include <chrono>
#include <climits>
#include <cmath>
#include <complex>
#include <cstddef>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <ctime>
#include <deque>
#include <exception>
#include <fstream>
#include <functional>
#include <iomanip>
#include <iostream>
#include <iterator>
#include <limits>
#include <list>
#include <map>
#include <memory>
#include <numeric>
#include <optional>
#include <queue>
#include <random>
#include <set>
#include <sstream>
#include <stack>
#include <stdexcept>
#include <string>
#include <string_view>
#include <tuple>
#include <type_traits>
#include <unordered_map>
#include <unordered_set>
#include <utility>
#include <variant>
#include <vector>
"""

COMPILE_LANG = {
    ".py": "python", ".c": "c", ".cpp": "cpp", ".cc": "cpp", ".cxx": "cpp", ".c++": "cpp",
    ".hpp": "cpp", ".hh": "cpp", ".hxx": "cpp", ".java": "java", ".js": "js", ".mjs": "js",
    ".cjs": "js", ".ts": "ts", ".tsx": "ts", ".mts": "ts", ".cts": "ts", ".go": "go",
    ".rs": "rust", ".php": "php", ".cs": "csharp",
}

# Languages whose checks need the neighbouring files (headers, other classes, modules).
NEEDS_FOLDER = {"c", "cpp", "go", "java", "ts", "rust"}

LOCAL_COMMANDS = {
    "python": "python3 -m py_compile {path}",
    "c": "gcc -fsyntax-only {path}",
    "cpp": "g++ -std=c++17 -fsyntax-only {path}",
    "java": "javac -d /tmp/out {path}",
    "js": "node --check {path}",
    "ts": "npx -p typescript tsc --noEmit {path}",
    "go": "gofmt -e -l {path}",
    "rust": "rustc --edition 2021 --emit=metadata {path}",
    "php": "php -l {path}",
}

LANG_NAMES = {
    "python": "Python", "c": "C", "cpp": "C++", "java": "Java", "js": "JavaScript",
    "ts": "TypeScript", "go": "Go", "rust": "Rust", "php": "PHP", "csharp": "C#",
}


# The website has its own CI job that installs its dependencies and type-checks it.
# Without its node_modules, tsc reports every import as an error, so skip it here.
OWN_CI_LANGS = {"site": {"js", "ts"}}


def compile_language(path: str) -> Optional[str]:
    ext = split_ext(basename(path))
    if ext == ".h":
        return "cpp" if top_level(path) == "cpp" else "c"
    lang = COMPILE_LANG.get(ext)
    if lang in OWN_CI_LANGS.get(top_level(path) or "", set()):
        return None
    return lang


def java_source_root(path: str, text: str) -> str:
    """The folder javac should use as -sourcepath for this file."""
    folder = path.rsplit("/", 1)[0] if "/" in path else ""
    match = re.search(r"^\s*package\s+([\w.]+)\s*;", text, re.MULTILINE)
    if match:
        pkg = match.group(1).replace(".", "/")
        if folder == pkg:
            return ""
        if folder.endswith("/" + pkg):
            return folder[: -len(pkg) - 1]
    return folder


class Tools:
    """Locate the compilers, honouring CHECK_* environment overrides."""

    def __init__(self, env: Optional[Dict[str, str]] = None):
        self.env = dict(os.environ if env is None else env)
        self.cc = self._pick("CHECK_CC", ["gcc", "cc", "clang"])
        self.cxx = self._pick("CHECK_CXX", ["g++", "c++", "clang++"])
        self.javac = self._pick("CHECK_JAVAC", ["javac"])
        self.node = self._pick("CHECK_NODE", ["node"])
        self.npx = self._pick("CHECK_NPX", ["npx"])
        self.gofmt = self._pick("CHECK_GOFMT", ["gofmt"])
        self.go = self._pick("CHECK_GO", ["go"])
        self.rustc = self._pick("CHECK_RUSTC", ["rustc"])
        self.rustfmt = self._pick("CHECK_RUSTFMT", ["rustfmt"])
        self.php = self._pick("CHECK_PHP", ["php"])
        self.ts_version = self.env.get("CHECK_TYPESCRIPT_VERSION", "5.9.3")
        if self.javac and not self._works([self.javac, "-version"]):
            self.javac = None  # macOS ships a javac stub that only asks you to install Java
        if self.rustfmt and not self._works([self.rustfmt, "--version"]):
            self.rustfmt = None  # rustup's proxy exists even when the rustfmt component isn't installed

    def _pick(self, var: str, names: Sequence[str]) -> Optional[str]:
        if self.env.get(var):
            return shutil.which(self.env[var]) or None
        for name in names:
            found = shutil.which(name)
            if found:
                return found
        return None

    @staticmethod
    def _works(cmd: List[str]) -> bool:
        try:
            return subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                  timeout=30).returncode == 0
        except (OSError, subprocess.SubprocessError):
            return False


def tool_env() -> Dict[str, str]:
    """Environment for compiler runs: no user hooks, no network, English messages."""
    env = dict(os.environ)
    for var in ("NODE_OPTIONS", "CLASSPATH", "JAVA_TOOL_OPTIONS", "JDK_JAVA_OPTIONS", "_JAVA_OPTIONS",
                "GOFLAGS", "RUSTFLAGS", "RUSTC_WRAPPER", "PYTHONPATH",
                "PYTHONSTARTUP", "PHPRC", "PHP_INI_SCAN_DIR"):
        env.pop(var, None)
    env.update({
        "LC_ALL": "C", "LANG": "C",
        "GOTOOLCHAIN": "local", "GOPROXY": "off", "CGO_ENABLED": "0",
        "PYTHONDONTWRITEBYTECODE": "1",
        "npm_config_update_notifier": "false", "npm_config_fund": "false", "npm_config_audit": "false",
    })
    return env


class Sandbox:
    """A temporary copy of the files needed to compile the changed files."""

    def __init__(self, git: Git, rev: str, root: Path):
        self.git = git
        self.rev = rev
        self.root = root
        self.src = root / "src"
        self.run_dir = root / "run"  # an empty working directory for tool runs
        self.src.mkdir()
        self.run_dir.mkdir()
        self.env = tool_env()

    def export(self, paths: Iterable[str]) -> None:
        wanted = sorted(set(paths))
        entries = self.git.tree_files(self.rev, wanted) if wanted else []
        keep = [(sha, name) for mode, sha, size, name in entries
                if mode in ("100644", "100755") and size <= EXPORT_LIMIT]
        blobs = self.git.read_blobs([sha for sha, _ in keep])
        for sha, name in keep:
            target = (self.src / name).resolve()
            if os.path.commonpath([str(target), str(self.src.resolve())]) != str(self.src.resolve()):
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(blobs.get(sha, b""))

    def abs(self, rel: str) -> str:
        return str(self.src / rel)

    def rel(self, reported: str, cwd: Optional[Path] = None) -> str:
        """Map a path printed by a tool back to a repository path."""
        reported = reported.strip()
        candidate = Path(reported)
        if not candidate.is_absolute():
            candidate = (cwd or self.run_dir) / candidate
        for base in (self.src, self.src.resolve()):
            try:
                return Path(os.path.normpath(str(candidate))).relative_to(base).as_posix()
            except ValueError:
                continue
        return reported

    def run(self, cmd: List[str], timeout: int = 120, cwd: Optional[Path] = None,
            extra_env: Optional[Dict[str, str]] = None) -> Tuple[Optional[int], str]:
        env = dict(self.env)
        env.update(extra_env or {})
        try:
            proc = subprocess.run(cmd, cwd=str(cwd or self.run_dir), env=env, stdin=subprocess.DEVNULL,
                                  stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=timeout)
        except subprocess.TimeoutExpired:
            return None, "Timed out after %d seconds." % timeout
        except OSError as exc:
            return None, str(exc)
        return proc.returncode, decode(proc.stdout)

    def clean_output(self, output: str, limit: int = 40) -> str:
        """Shorten tool output and replace sandbox paths with repository paths."""
        for base in {str(self.src.resolve()), str(self.src)}:
            output = output.replace(base + os.sep, "").replace(base + "/", "")
        lines = [line for line in output.splitlines() if line.strip()]
        if len(lines) > limit:
            lines = lines[:limit] + ["... (%d more lines)" % (len(lines) - limit)]
        return "\n".join(lines)


GCC_LINE = re.compile(
    r"^(?P<file>(?:[A-Za-z]:)?[^:\n]+):(?P<line>\d+):(?:(?P<col>\d+):)?\s*"
    r"(?P<sev>fatal error|error|warning|note)(?:\[\w+\])?:\s*(?P<msg>.*)$"
)
PLAIN_LINE = re.compile(r"^(?P<file>(?:[A-Za-z]:)?[^:\n]+):(?P<line>\d+):(?:(?P<col>\d+):)?\s*(?P<msg>.*)$")
TSC_LINE = re.compile(r"^(?P<file>.+?)\((?P<line>\d+),(?P<col>\d+)\): (?P<sev>error|warning) TS(?P<code>\d+): (?P<msg>.*)$")
MISSING_HEADER = re.compile(r"(?:'|\")?(?P<header>[\w./+-]+\.h)(?:'|\")?(?::)? (?:file not found|No such file or directory)")


# Classes beginners often use without importing them.
JAVA_UTIL_CLASSES = {
    "ArrayDeque", "ArrayList", "Arrays", "Collections", "Deque", "HashMap", "HashSet", "Iterator",
    "LinkedHashMap", "LinkedHashSet", "LinkedList", "List", "Map", "Objects", "Optional", "PriorityQueue",
    "Queue", "Random", "Scanner", "Set", "Stack", "TreeMap", "TreeSet", "Vector",
}


def _compile_finding(lang: str, path: str, line: Optional[int], msg: str, detail: str,
                     level: str = "error", command: Optional[str] = None) -> Finding:
    name = LANG_NAMES[lang]
    hint = "Fix the error%s." % (" on line %d" % line if line else "")
    if "Missing parentheses in call to 'print'" in msg:
        hint = "This looks like Python 2 code. CodesHub uses Python 3: write `print(...)` with parentheses."
    missing = re.search(r"cannot find symbol: class (\w+)", msg)
    if lang == "java" and missing and missing.group(1) in JAVA_UTIL_CLASSES:
        hint = "Add `import java.util.%s;` (or `import java.util.*;`) at the top of the file." % missing.group(1)
    public = re.search(r"class (\w+) is public, should be declared in a file named (\w+\.java)", msg)
    if lang == "java" and public:
        folder = path.rsplit("/", 1)[0] + "/" if "/" in path else ""
        hint = ("In Java, a public class must live in a file with the same name. Rename the file with "
                "`git mv %s %s%s`, or rename the class." % (path, folder, public.group(2)))
    fix = hint + " Then push to the same branch."
    if command is None:
        command = LOCAL_COMMANDS.get(lang, "").format(path='"%s"' % path if " " in path else path)
    if command:
        fix += " To check on your own computer first, run `%s`." % command
    title = ("%s doesn't compile" % name) if level == "error" else ("%s compile warning" % name)
    return Finding(level, "compile", path, title, msg.strip(), fix, line, detail)


def _gcc_findings(sb: Sandbox, lang: str, path: str, output: str, limit: int = 5) -> List[Finding]:
    findings: List[Finding] = []
    detail = sb.clean_output(output)
    for raw in output.splitlines():
        m = GCC_LINE.match(raw)
        if not m or m.group("sev") not in ("error", "fatal error"):
            continue
        header = MISSING_HEADER.search(m.group("msg"))
        if header and basename(header.group("header")).lower() in PLATFORM_HEADERS:
            findings.append(Finding(
                "warning", "platform-header", path, "Uses a Windows-only header",
                "This code includes `%s`, which only exists on Windows or in Turbo C, so it couldn't be compiled "
                "here." % header.group("header"),
                "If you can, use standard headers instead, such as `<stdio.h>` rather than `<conio.h>`, so the "
                "snippet works for everyone.", int(m.group("line")), detail))
            return findings
        findings.append(_compile_finding(lang, sb.rel(m.group("file")), int(m.group("line")),
                                         m.group("msg"), "" if findings else detail))
        if len(findings) >= limit:
            break
    return findings


def check_c_family(sb: Sandbox, tools: Tools, lang: str, paths: List[str]) -> List[Finding]:
    compiler = tools.cc if lang == "c" else tools.cxx
    if not compiler:
        return [_skipped(lang, paths, "no C compiler (gcc/cc)" if lang == "c" else "no C++ compiler (g++/c++)")]
    shim = sb.root / "shim"
    if lang == "cpp" and not (shim / "bits").exists():
        (shim / "bits").mkdir(parents=True)
        (shim / "bits" / "stdc++.h").write_text(STDCXX_SHIM)
    findings: List[Finding] = []
    for path in paths:
        if lang == "c":
            cmd = [compiler, "-fsyntax-only", "-w", "-x", "c", sb.abs(path)]
        else:
            cmd = [compiler, "-fsyntax-only", "-w", "-std=c++17", "-x", "c++", "-idirafter", str(shim), sb.abs(path)]
        code, output = sb.run(cmd)
        if code == 0:
            continue
        found = _gcc_findings(sb, lang, path, output)
        if not found:
            found = [_compile_finding(lang, path, None, _first_line(output, "The compiler failed."),
                                      sb.clean_output(output))]
        findings.extend(found)
    return findings


def check_python(sb: Sandbox, paths: List[str]) -> List[Finding]:
    findings = []
    for path in paths:
        code, output = sb.run([sys.executable, "-I", "-c", PY_CHECK, sb.abs(path)])
        if code == 0:
            continue
        try:
            info = json.loads(output.strip().splitlines()[-1])
            findings.append(_compile_finding("python", path, info.get("line"), info["msg"], ""))
        except (ValueError, IndexError, KeyError):
            findings.append(_compile_finding("python", path, None, _first_line(output, "Python couldn't parse it."),
                                             sb.clean_output(output)))
    return findings


def check_java(sb: Sandbox, tools: Tools, paths: List[str], texts: Dict[str, str]) -> List[Finding]:
    if not tools.javac:
        return [_skipped("java", paths, "no Java compiler (javac)")]
    findings: List[Finding] = []
    for index, path in enumerate(paths):
        out_dir = sb.root / ("javac-%d" % index)
        out_dir.mkdir()
        root = java_source_root(path, texts.get(path, ""))
        cmd = [tools.javac, "-proc:none", "-implicit:none", "-Xlint:none", "-nowarn", "-encoding", "UTF-8",
               "-d", str(out_dir), "-cp", str(out_dir), "-sourcepath", sb.abs(root) if root else str(sb.src),
               sb.abs(path)]
        code, output = sb.run(cmd)
        if code == 0:
            continue
        detail = sb.clean_output(output)
        own, others = [], set()
        lines = output.splitlines()
        for index, raw in enumerate(lines):
            m = GCC_LINE.match(raw)
            if not m or m.group("sev") != "error":
                continue
            where = sb.rel(m.group("file"))
            if where != path:
                others.add(where)
                continue
            msg = m.group("msg")
            symbol = next((s.split(":", 1)[1].strip() for s in lines[index + 1:index + 5]
                           if s.strip().startswith("symbol:")), None)
            if msg == "cannot find symbol" and symbol:
                msg = "cannot find symbol: %s" % re.sub(r"\s+", " ", symbol)
            own.append(_compile_finding("java", path, int(m.group("line")), msg, "" if own else detail))
        findings.extend(own[:5])
        if not own and others:
            findings.append(Finding(
                "warning", "compile-dependency", path, "Depends on a file that doesn't compile",
                "This file uses classes from %s, which doesn't compile." % ", ".join("`%s`" % o for o in sorted(others)),
                "That isn't your change's fault, but mention it in your pull request so a maintainer can fix it.",
                None, detail))
        elif not own:
            findings.append(_compile_finding("java", path, None, _first_line(output, "javac failed."), detail))
    return findings


def check_js(sb: Sandbox, tools: Tools, paths: List[str]) -> List[Finding]:
    if not tools.node:
        return [_skipped("js", paths, "Node.js (node)")]
    findings: List[Finding] = []
    for index, path in enumerate(paths):
        code, output = sb.run([tools.node, "--check", sb.abs(path)])
        if code != 0 and re.search(r"Cannot use import statement|Unexpected token 'export'", output):
            # An ES module in a .js file; older Node versions need the .mjs extension to parse it.
            copy = sb.root / ("esm-%d" % index) / (basename(path).rsplit(".", 1)[0] + ".mjs")
            copy.parent.mkdir()
            shutil.copyfile(sb.abs(path), str(copy))
            code, output = sb.run([tools.node, "--check", str(copy)])
            output = output.replace(str(copy), sb.abs(path))
        if code == 0:
            continue
        line = None
        m = re.search(r"^(?P<file>.+):(?P<line>\d+)$", output, re.MULTILINE)
        if m:
            line = int(m.group("line"))
        err = re.search(r"^(\w*Error: .*)$", output, re.MULTILINE)
        msg = err.group(1) if err else _first_line(output, "node couldn't parse it.")
        if "Unexpected token '<'" in msg:
            findings.append(Finding(
                "warning", "jsx", path, "Looks like JSX or HTML",
                "Node found a `<` it didn't expect on line %s. That usually means React JSX or HTML inside a "
                "`.js` file, which Node can't check, so this file was skipped." % (line or "?"),
                "If this is React code, rename the file to `.jsx`. If it's a web page, save it as `.html`. "
                "Otherwise fix the syntax error.",
                line, sb.clean_output(output, 15)))
            continue
        findings.append(_compile_finding("js", path, line, msg, sb.clean_output(output, 15)))
    return findings


def check_ts(sb: Sandbox, tools: Tools, paths: List[str]) -> List[Finding]:
    if not tools.npx:
        return [_skipped("ts", paths, "npx (Node.js)")]
    cmd = [tools.npx, "--yes", "--package", "typescript@%s" % tools.ts_version, "--", "tsc",
           "--noEmit", "--pretty", "false", "--skipLibCheck", "--target", "es2022", "--module", "esnext",
           "--moduleResolution", "bundler", "--allowImportingTsExtensions", "--jsx", "preserve",
           "--lib", "es2022,dom"] + [sb.abs(p) for p in paths]
    code, output = sb.run(cmd, timeout=300)
    if code == 0:
        return []
    findings: List[Finding] = []
    seen = 0
    for raw in output.splitlines():
        m = TSC_LINE.match(raw)
        if not m:
            continue
        seen += 1
        if m.group("code") in TS_ENVIRONMENT_CODES:
            continue
        where = sb.rel(m.group("file"))
        level = "error" if m.group("code").startswith("1") and len(m.group("code")) == 4 else "warning"
        msg = "TS%s: %s" % (m.group("code"), m.group("msg"))
        if sum(1 for f in findings if f.path == where) >= 5:
            continue
        findings.append(_compile_finding("ts", where, int(m.group("line")), msg, "", level))
    if not seen:
        return [Finding("notice", "skipped", None, "TypeScript check skipped",
                        "Couldn't run the TypeScript compiler, so %d TypeScript file(s) were not checked. "
                        "`npx` may be offline." % len(paths), "", None, sb.clean_output(output, 15))]
    if findings:
        findings[0].detail = sb.clean_output(output)
    return findings


def check_go(sb: Sandbox, tools: Tools, paths: List[str], head_files: Set[str],
             topics: Dict[str, Topic]) -> List[Finding]:
    if not tools.gofmt:
        return [_skipped("go", paths, "Go (gofmt)")]
    findings: List[Finding] = []
    for path in paths:
        code, output = sb.run([tools.gofmt, "-e", "-l", sb.abs(path)])
        if code != 0:
            errors = [PLAIN_LINE.match(raw) for raw in output.splitlines()]
            errors = [m for m in errors if m and sb.rel(m.group("file")) == path]
            detail = sb.clean_output(output)
            if errors:
                for m in errors[:5]:
                    findings.append(_compile_finding("go", path, int(m.group("line")), m.group("msg"),
                                                     detail if m is errors[0] else ""))
            else:
                findings.append(_compile_finding("go", path, None, _first_line(output, "gofmt failed."), detail))
            continue
        if not tools.go:
            continue
        # go vet type-checks the file. Type errors come out as "vet: file:line:col: msg" and fail the
        # check; analyzer hints and missing third-party modules (no network here) are only warnings.
        folder = Path(sb.abs(path)).parent
        # Files in a project folder (go/<topic>/<project>/) form one package, so they are vetted
        # together. Single-file snippets, such as those directly in go/<topic>/, are vetted alone.
        parent = path.rsplit("/", 1)[0]
        files = [basename(path)]
        if project_root(path, topics):
            files = sorted(basename(f) for f in head_files if f.rsplit("/", 1)[0] == parent
                           and f.endswith(".go") and not f.endswith("_test.go")) or files
        # "./name" can't be mistaken for an option, even if a sibling file's name starts with "-".
        code, output = sb.run([tools.go, "vet"] + ["./" + f for f in files], cwd=folder,
                              extra_env={"GOCACHE": str(sb.root / "gocache"), "GOPATH": str(sb.root / "gopath")})
        if code in (0, None) and output.strip() == "":
            continue
        detail = sb.clean_output(output, 20)
        missing_module = re.search(r"no required module provides|cannot find (?:package|module)|go\.mod file not "
                                   r"found|requires go >=|is not in std", output)
        type_errors = []
        hints = []
        for raw in output.splitlines():
            is_type_error = raw.startswith("vet: ")
            m = PLAIN_LINE.match(raw[5:] if is_type_error else raw)
            if m and basename(m.group("file")) == basename(path):
                (type_errors if is_type_error else hints).append(m)
        if type_errors and not missing_module:
            for m in type_errors[:5]:
                findings.append(_compile_finding("go", path, int(m.group("line")), m.group("msg"),
                                                 detail if m is type_errors[0] else "",
                                                 command="go vet %s" % path))
        elif code != 0:
            first = (type_errors + hints)[0] if type_errors or hints else None
            findings.append(Finding(
                "warning", "go-vet", path,
                "Go dependencies not checked" if missing_module else "go vet reported a problem",
                first.group("msg") if first else _first_line(output, "go vet failed."),
                "This file imports packages that aren't in Go's standard library, so it couldn't be fully "
                "checked. Make sure it builds with `go build`." if missing_module
                else "Run `go vet %s` locally to see the details." % path,
                int(first.group("line")) if first else None, detail))
    return findings


def check_rust(sb: Sandbox, tools: Tools, paths: List[str], head_files: Set[str]) -> List[Finding]:
    """Compile single-file snippets with rustc; parse files inside a Cargo crate with rustfmt.

    `cargo` is never run: building a crate runs its build script, proc macros and dependencies.
    """
    findings: List[Finding] = []
    singles = [p for p in paths if _cargo_root(p, head_files) is None]
    in_crates = [p for p in paths if _cargo_root(p, head_files) is not None]

    if singles and not tools.rustc:
        findings.append(_skipped("rust", singles, "Rust (rustc)"))
    elif singles:
        for index, path in enumerate(singles):
            out = sb.root / ("rustc-%d" % index)
            out.mkdir()
            cmd = [tools.rustc, "--edition", "2021", "--crate-type", "lib", "--crate-name", "snippet",
                   "--emit=metadata", "-o", str(out / "snippet.rmeta"), "--error-format=short", "-A", "warnings",
                   sb.abs(path)]
            code, output = sb.run(cmd)
            if code != 0:
                findings.extend(_rust_findings(sb, path, output))

    if in_crates and not tools.rustfmt:
        findings.append(_skipped("rust", in_crates, "rustfmt"))
    elif in_crates:
        config = sb.root / "rustfmt.toml"  # an empty config, so the crate's own rustfmt.toml is ignored
        config.write_text("")
        for path in in_crates:
            cmd = [tools.rustfmt, "--edition", "2021", "--emit", "stdout", "--config-path", str(config),
                   sb.abs(path)]
            code, output = sb.run(cmd)
            if code not in (0, None):
                findings.extend(_rustfmt_findings(sb, path, output, _cargo_root(path, head_files) or ""))
    return findings


RUSTFMT_LOCATION = re.compile(r"^\s*--> (?P<file>.+?):(?P<line>\d+):(?P<col>\d+)\s*$")


def _rustfmt_findings(sb: Sandbox, path: str, output: str, crate: str) -> List[Finding]:
    """Turn rustfmt's parse errors ("error: msg" then " --> file:line:col") into findings."""
    findings: List[Finding] = []
    detail = sb.clean_output(output)
    command = "cargo check --manifest-path %s/Cargo.toml" % crate
    message = None
    for raw in output.splitlines():
        if raw.startswith("error"):
            message = raw.split(":", 1)[1].strip() if ":" in raw else raw
            continue
        m = RUSTFMT_LOCATION.match(raw)
        if m and message:
            findings.append(_compile_finding("rust", sb.rel(m.group("file")), int(m.group("line")), message,
                                             "" if findings else detail, command=command))
            message = None
            if len(findings) >= 5:
                break
    return findings or [_compile_finding("rust", path, None, _first_line(output, "rustfmt couldn't parse it."),
                                         detail, command=command)]


def _cargo_root(path: str, head_files: Set[str]) -> Optional[str]:
    parts = path.split("/")[:-1]
    while len(parts) >= 1:
        folder = "/".join(parts)
        if folder + "/Cargo.toml" in head_files:
            return folder
        parts.pop()
    return None


def _rust_findings(sb: Sandbox, path: str, output: str) -> List[Finding]:
    findings: List[Finding] = []
    detail = sb.clean_output(output)
    for raw in output.splitlines():
        m = GCC_LINE.match(raw)
        if not m or m.group("sev") != "error":
            continue
        findings.append(_compile_finding("rust", sb.rel(m.group("file")), int(m.group("line")), m.group("msg"),
                                         "" if findings else detail))
        if len(findings) >= 5:
            break
    return findings or [_compile_finding("rust", path, None, _first_line(output, "rustc failed."), detail)]


def check_php(sb: Sandbox, tools: Tools, paths: List[str]) -> List[Finding]:
    if not tools.php:
        return [_skipped("php", paths, "PHP (php)")]
    findings = []
    for path in paths:
        code, output = sb.run([tools.php, "-n", "-l", sb.abs(path)])
        if code == 0:
            continue
        m = re.search(r"(?:Parse|Fatal) error:\s*(?P<msg>.*?) in .+? on line (?P<line>\d+)", output)
        if m:
            findings.append(_compile_finding("php", path, int(m.group("line")), m.group("msg"),
                                             sb.clean_output(output, 10)))
        else:
            findings.append(_compile_finding("php", path, None, _first_line(output, "php -l failed."),
                                             sb.clean_output(output, 10)))
    return findings


def _skipped(lang: str, paths: List[str], missing: str) -> Finding:
    return Finding("notice", "skipped", None, "%s check skipped" % LANG_NAMES[lang],
                   "%d %s file(s) weren't compiled because %s isn't installed: %s."
                   % (len(paths), LANG_NAMES[lang], missing, ", ".join("`%s`" % p for p in paths[:5])))


def _first_line(output: str, default: str) -> str:
    for line in output.splitlines():
        if line.strip():
            return line.strip()[:300]
    return default


def run_compile_checks(git: Git, head: str, targets: List[str], texts: Dict[str, str],
                       head_files: Set[str], tools: Tools,
                       topics: Optional[Dict[str, Topic]] = None) -> List[Finding]:
    by_lang: Dict[str, List[str]] = {}
    for path in targets:
        lang = compile_language(path)
        if lang:
            by_lang.setdefault(lang, []).append(path)
    if not by_lang:
        return []

    findings: List[Finding] = []
    if "csharp" in by_lang:
        cs = by_lang.pop("csharp")
        findings.append(Finding("notice", "skipped", None, "C# check skipped",
                                "C# files aren't compiled by these checks yet, so a maintainer will review %d C# "
                                "file(s) by eye." % len(cs)))
    if not by_lang:
        return findings

    export: Set[str] = set()
    for lang, paths in by_lang.items():
        for path in paths:
            folder = path.rsplit("/", 1)[0] if "/" in path else ""
            if lang == "java":
                folder = java_source_root(path, texts.get(path, ""))
            if lang == "rust":
                folder = _cargo_root(path, head_files) or folder
            export.add(folder if lang in NEEDS_FOLDER and folder else path)
            export.add(path)

    with tempfile.TemporaryDirectory(prefix="codeshub-check-") as tmp:
        sb = Sandbox(git, head, Path(tmp))
        sb.export(export)
        for lang in sorted(by_lang):
            paths = sorted(by_lang[lang])
            if lang == "python":
                findings += check_python(sb, paths)
            elif lang in ("c", "cpp"):
                findings += check_c_family(sb, tools, lang, paths)
            elif lang == "java":
                findings += check_java(sb, tools, paths, texts)
            elif lang == "js":
                findings += check_js(sb, tools, paths)
            elif lang == "ts":
                findings += check_ts(sb, tools, paths)
            elif lang == "go":
                findings += check_go(sb, tools, paths, head_files, topics or {})
            elif lang == "rust":
                findings += check_rust(sb, tools, paths, head_files)
            elif lang == "php":
                findings += check_php(sb, tools, paths)
    return findings


# --------------------------------------------------------------------------
# Reporting
# --------------------------------------------------------------------------

ICONS = {"error": "❌", "warning": "⚠️", "notice": "ℹ️"}
CONSOLE_LABELS = {"error": "ERROR", "warning": "WARNING", "notice": "NOTE"}


def dedupe(findings: List[Finding]) -> List[Finding]:
    """Collapse repeats of a folder-level problem (e.g. every file in a new top-level folder)."""
    seen: Set[Tuple[str, str, str, int]] = set()
    result: List[Finding] = []
    for finding in findings:
        if finding.rule == "new-top-level-dir" or (finding.rule == "topic-folder"
                                                   and finding.title == "Unknown topic folder"):
            key = (finding.rule, finding.message, "", 0)
        elif finding.rule == "compile" and finding.line:
            key = (finding.rule, "", finding.path or "", finding.line)  # first error per line is enough
        else:
            key = (finding.rule, finding.message, finding.path or "", finding.line or 0)
        if key in seen:
            continue
        seen.add(key)
        result.append(finding)
    return result


def escape_data(value: str) -> str:
    return value.replace("%", "%25").replace("\r", "%0D").replace("\n", "%0A")


def escape_property(value: str) -> str:
    return escape_data(value).replace(":", "%3A").replace(",", "%2C")


def annotation(finding: Finding) -> str:
    props = []
    if finding.path:
        props.append("file=" + escape_property(finding.path))
        if finding.line:
            props.append("line=%d" % finding.line)
    props.append("title=" + escape_property(finding.title))
    body = finding.message + (" " + finding.fix if finding.fix else "")
    return "::%s %s::%s" % (finding.level, ",".join(props), escape_data(body))


def _code(text: str) -> str:
    """Inline Markdown code that survives backticks in the text."""
    ticks = "`" * (max((len(run) for run in re.findall(r"`+", text)), default=0) + 1)
    pad = " " if text.startswith("`") or text.endswith("`") else ""
    return "%s%s%s%s%s" % (ticks, pad, text, pad, ticks)


def _fence(text: str) -> str:
    fence = "`" * max(3, max((len(run) for run in re.findall(r"`+", text)), default=0) + 1)
    return "%stext\n%s\n%s" % (fence, text, fence)


def markdown_summary(findings: List[Finding], checked: int, base_label: str, merge_base: str,
                     contributing_url: str) -> str:
    errors = [f for f in findings if f.level == "error"]
    warnings = [f for f in findings if f.level == "warning"]
    notices = [f for f in findings if f.level == "notice"]
    lines: List[str] = []
    if errors:
        lines.append("## ❌ %d problem%s to fix" % (len(errors), "" if len(errors) == 1 else "s"))
        lines.append("")
        lines.append("Thanks for your pull request! The automated checks found a few things that need to change "
                     "before a maintainer can merge it. Each one below says what's wrong and how to fix it. "
                     "Push the fixes to the same branch and the checks run again.")
    else:
        lines.append("## ✅ All checks passed")
        lines.append("")
        lines.append("Nothing to fix. A maintainer will review your pull request soon.")
    lines.append("")
    lines.append("Checked %d changed file%s against %s, merge base %s."
                 % (checked, "" if checked == 1 else "s", _code(base_label), _code(merge_base[:10])))
    lines.append("")

    listed = errors + warnings
    if listed:
        lines.append("| | File | Problem |")
        lines.append("|---|---|---|")
        for f in listed:
            where = _code(f.path + (":%d" % f.line if f.line else "")) if f.path else "(whole PR)"
            lines.append("| %s | %s | %s |" % (ICONS[f.level], where.replace("|", "\\|"), f.title.replace("|", "\\|")))
        lines.append("")
        by_path: Dict[str, List[Finding]] = {}
        for f in listed:
            by_path.setdefault(f.path or "", []).append(f)
        for path, items in by_path.items():
            lines.append("### %s" % (_code(path) if path else "General"))
            lines.append("")
            for f in items:
                where = " (line %d)" % f.line if f.line else ""
                lines.append("%s **%s%s.** %s" % (ICONS[f.level], f.title, where, f.message))
                lines.append("")
                if f.fix:
                    lines.append("**How to fix:** %s" % f.fix)
                    lines.append("")
                if f.detail:
                    lines.append("<details><summary>Full output</summary>")
                    lines.append("")
                    lines.append(_fence(f.detail))
                    lines.append("")
                    lines.append("</details>")
                    lines.append("")

    if notices:
        lines.append("### Notes")
        lines.append("")
        for f in notices:
            lines.append("- %s %s%s" % (ICONS["notice"], "%s: " % _code(f.path) if f.path else "", f.message))
        lines.append("")

    lines.append("---")
    lines.append("Run these checks on your own computer before pushing: "
                 "`python3 .github/scripts/check_pr.py --base upstream/main`. "
                 "See [the contributing guide](%s) for details." % contributing_url)
    return "\n".join(lines) + "\n"


def console_report(findings: List[Finding], checked: int, base_label: str) -> str:
    out = ["Checked %d changed file(s) against %s." % (checked, base_label)]
    for f in findings:
        where = (f.path + (":%d" % f.line if f.line else "")) if f.path else "(general)"
        out.append("")
        out.append("%s  %s" % (CONSOLE_LABELS[f.level], where))
        out.append("    %s: %s" % (f.title, f.message))
        if f.fix:
            out.append("    How to fix: %s" % f.fix.replace("\n\n", "\n").replace("\n", "\n      "))
        if f.detail:
            out.extend("    | " + line for line in f.detail.splitlines())
    errors = sum(1 for f in findings if f.level == "error")
    warnings = sum(1 for f in findings if f.level == "warning")
    out.append("")
    if errors:
        out.append("FAILED: %d error(s), %d warning(s)." % (errors, warnings))
    else:
        out.append("PASSED%s." % (" with %d warning(s)" % warnings if warnings else ""))
    return "\n".join(out)


# --------------------------------------------------------------------------
# Main
# --------------------------------------------------------------------------


def load_topics(git: Git, revs: Sequence[str]) -> Dict[str, Topic]:
    """The topic list from the first commit that has one.

    The base branch comes first, so a pull request can't add a topic just to pass its own
    check. A base branch without the file falls back to the pull request's copy. With no
    copy at all, the topic-folder rule is off.
    """
    for rev in revs:
        try:
            text = decode(git.run("show", "%s:%s" % (rev, TOPICS_FILE)))
        except GitError:
            continue
        try:
            return parse_topics(text)
        except ValueError as exc:
            raise GitError("`%s` in `%s` is not valid: %s" % (TOPICS_FILE, rev[:10], exc)) from None
    return {}


def default_base(git: Git) -> str:
    if os.environ.get("GITHUB_BASE_REF"):
        candidate = "origin/" + os.environ["GITHUB_BASE_REF"]
        if git.ref_exists(candidate):
            return candidate
    for candidate in ("upstream/main", "origin/main", "main"):
        if git.ref_exists(candidate):
            return candidate
    raise GitError("Couldn't find a base branch. Pass one with --base, for example --base upstream/main.")


def parse_args(argv: Optional[Sequence[str]]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Check the files a pull request adds or changes. Never runs the code it checks.")
    parser.add_argument("--base", help="branch or commit to compare with (default: upstream/main, then origin/main)")
    parser.add_argument("--head", default="HEAD", help="commit to check (default: HEAD)")
    parser.add_argument("--repo", default=".", help="path to the repository (default: current folder)")
    parser.add_argument("--no-compile", action="store_true", help="skip syntax and compile checks")
    parser.add_argument("--maintainer", action="store_true",
                        help="report new root files and top-level folders as warnings, not errors")
    parser.add_argument("--github", action="store_true", default=os.environ.get("GITHUB_ACTIONS") == "true",
                        help="print GitHub annotations (default: on inside GitHub Actions)")
    parser.add_argument("--summary", default=os.environ.get("GITHUB_STEP_SUMMARY"),
                        help="append a Markdown report to this file (default: $GITHUB_STEP_SUMMARY)")
    parser.add_argument("--json", dest="json_path", help="write the findings to this file as JSON")
    return parser.parse_args(argv)


def main(argv: Optional[Sequence[str]] = None) -> int:
    args = parse_args(argv)
    try:
        repo = decode(subprocess.run(["git", "-C", args.repo, "rev-parse", "--show-toplevel"],
                                     stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=True).stdout).strip()
    except (subprocess.CalledProcessError, OSError):
        print("error: %s is not inside a Git repository." % args.repo, file=sys.stderr)
        return 2
    git = Git(repo)
    try:
        base_label = args.base or default_base(git)
        base = git.rev(base_label)
        head = git.rev(args.head)
        try:
            merge_base = decode(git.run("merge-base", base, head)).strip()
        except GitError:
            raise GitError("`%s` and `%s` have no common history. If this is a shallow clone, run "
                           "`git fetch --unshallow` first." % (base_label, args.head)) from None
        changes = git.changes(merge_base, head)
        git_binary = git.binary_paths(merge_base, head)
        base_top, base_dirs = git.tree_dirs(base)
        topics = load_topics(git, [base, head])
    except GitError as exc:
        print("error: %s" % exc, file=sys.stderr)
        return 2

    ctx = PolicyContext(base_top, base_dirs, args.maintainer, topics)
    findings: List[Finding] = []
    targets: List[str] = []
    texts: Dict[str, str] = {}
    for change in changes:
        if change.mode in ("160000", "120000"):
            info = FileInfo(0, b"")
        else:
            size, data = git.read_blob(change.sha, READ_LIMIT)
            info = FileInfo(size, data, change.path in git_binary)
        file_findings, compile_ok = check_file(change, info, ctx)
        findings.extend(file_findings)
        if compile_ok and compile_language(change.path):
            targets.append(change.path)
            texts[change.path] = decode(info.data)

    if targets and not args.no_compile:
        head_files = {name for _, _, _, name in git.tree_files(head)}
        findings.extend(run_compile_checks(git, head, targets, texts, head_files, Tools(), topics))

    findings = dedupe(findings)
    order = {"error": 0, "warning": 1, "notice": 2}
    findings.sort(key=lambda f: (order[f.level], f.path or "~", f.line or 0))

    if args.github:
        # Tool output can contain text from the pull request. Stop the runner from
        # treating any of it as a workflow command while we print the report.
        token = secrets.token_hex(16)
        print("::stop-commands::%s" % token)
        print(console_report(findings, len(changes), base_label))
        print("::%s::" % token)
        for finding in findings:
            print(annotation(finding))
    else:
        print(console_report(findings, len(changes), base_label))
        if (args.head == "HEAD" and not os.environ.get("CI")
                and decode(git.run("--no-optional-locks", "status", "--porcelain", "--untracked-files=no")).strip()):
            print("\nNote: you have uncommitted changes. They were not checked; commit them and run this again.")

    if args.summary:
        server = os.environ.get("GITHUB_SERVER_URL", "https://github.com")
        repository = os.environ.get("GITHUB_REPOSITORY", "diwas7777/CodesHub")
        url = "%s/%s/blob/main/CONTRIBUTING.md#automated-checks" % (server, repository)
        with open(args.summary, "a", encoding="utf-8") as handle:
            handle.write(markdown_summary(findings, len(changes), base_label, merge_base, url))
    if args.json_path:
        with open(args.json_path, "w", encoding="utf-8") as handle:
            json.dump({"base": base_label, "merge_base": merge_base, "checked": [c.path for c in changes],
                       "findings": [f.as_dict() for f in findings]}, handle, indent=2)

    return 1 if any(f.level == "error" for f in findings) else 0


if __name__ == "__main__":
    sys.exit(main())
