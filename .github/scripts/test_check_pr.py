"""Tests for check_pr.py. Run with:

    python3 -m unittest discover -s .github/scripts -p "test_*.py" -v
"""

from __future__ import annotations

import contextlib
import io
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import check_pr as c  # noqa: E402

# Fake credentials are assembled at runtime so this file never contains one.
FAKE_AWS_KEY = "AKIA" + "ABCDEFGHIJKLMNOP"
FAKE_GITHUB_TOKEN = "ghp_" + "a1B2" * 9
MACHO = b"\xcf\xfa\xed\xfe" + b"\0" * 64
ELF = b"\x7fELF" + b"\0" * 64
PNG = b"\x89PNG\r\n\x1a\n" + b"\0" * 64

REPO_ROOT = Path(__file__).resolve().parents[2]
TOPICS = c.parse_topics((REPO_ROOT / ".github" / "topics.json").read_text(encoding="utf-8"))
TOPICS_JSON = json.dumps([{"slug": t.slug, "name": t.name, "description": t.description} for t in TOPICS.values()])

LANG_DIRS = {"c", "cpp", "java", "javascript", "python", "rust", "typescript", "html", ".github"}
CTX = c.PolicyContext(
    base_top_dirs=LANG_DIRS,
    base_dirs=LANG_DIRS | {"javascript/apps/Funny Car project", "python/apps/LMS"},
    topics=TOPICS,
)
# A base branch without .github/topics.json: no topic rule, every subfolder is a project.
CTX_NO_TOPICS = c.PolicyContext(base_top_dirs=LANG_DIRS, base_dirs=LANG_DIRS | {"python/LMS"})


def check(path, data=b"print('hi')\n", status="A", mode="100644", ctx=CTX, size=None):
    change = c.Change(status, path, mode)
    info = c.FileInfo(len(data) if size is None else size, data)
    return c.check_file(change, info, ctx)


def rules(findings):
    return sorted(f.rule for f in findings)


class NameHelpers(unittest.TestCase):
    def test_split_ext(self):
        self.assertEqual(c.split_ext("main.py"), ".py")
        self.assertEqual(c.split_ext("archive.tar.gz"), ".gz")
        self.assertEqual(c.split_ext("Makefile"), "")
        self.assertEqual(c.split_ext(".gitignore"), "")
        self.assertEqual(c.split_ext("Test.Java"), ".Java")
        self.assertEqual(c.split_ext("Radix_sort.c++"), ".c++")

    def test_secret_file_names(self):
        for name in (".env", "app/.env.local", "python/x/.env.production", "prod.env", "id_rsa", "id_ed25519.pub",
                     "server.pem", "cert.p12", ".npmrc"):
            self.assertIsNotNone(c.secret_file_reason(name), name)
        for name in (".env.example", "python/x/.env.sample", "environment.py", "README.md", "envelope.txt"):
            self.assertIsNone(c.secret_file_reason(name), name)

    def test_compiled_kind(self):
        self.assertIn("Mach-O", c.compiled_kind(MACHO))
        self.assertIn("ELF", c.compiled_kind(ELF))
        self.assertIn("Windows", c.compiled_kind(b"MZ\x90\0"))
        self.assertIsNone(c.compiled_kind(PNG))

    def test_find_secrets(self):
        text = "import os\nkey = '%s'\ntoken = '%s'\n" % (FAKE_AWS_KEY, FAKE_GITHUB_TOKEN)
        self.assertEqual(c.find_secrets(text), [(2, "AWS access key"), (3, "GitHub token")])
        self.assertEqual(c.find_secrets("api_key = os.environ['API_KEY']\n"), [])

    def test_java_source_root(self):
        self.assertEqual(c.java_source_root("java/Foo.java", "class Foo {}"), "java")
        self.assertEqual(c.java_source_root("java/app/src/com/x/Foo.java", "package com.x;\nclass Foo {}"),
                         "java/app/src")
        self.assertEqual(c.java_source_root("java/app/Foo.java", "package com.x;\nclass Foo {}"), "java/app")

    def test_compile_language(self):
        self.assertEqual(c.compile_language("c/list.h"), "c")
        self.assertEqual(c.compile_language("cpp/graph.h"), "cpp")
        self.assertEqual(c.compile_language("cpp/Radix_sort.c++"), "cpp")
        self.assertEqual(c.compile_language("typescript/a.ts"), "ts")
        self.assertIsNone(c.compile_language("python/README.md"))

    def test_site_scripts_are_not_compiled_here(self):
        # The site's own CI job type-checks it with its dependencies installed.
        self.assertIsNone(c.compile_language("site/src/lib/content.ts"))
        self.assertIsNone(c.compile_language("site/src/components/islands/CommandMenu.tsx"))
        self.assertIsNone(c.compile_language("site/astro.config.mjs"))
        self.assertEqual(c.compile_language("javascript/apps/site/app.js"), "js")
        self.assertEqual(c.compile_language("site/tools/report.py"), "python")


class Requirements(unittest.TestCase):
    def test_valid_lines(self):
        text = "\n".join([
            "# comment",
            "streamlit==1.42.2",
            "requests>=2.0,<3",
            "uvicorn[standard] ~= 0.30",
            "numpy; python_version >= '3.9'",
            "pkg @ https://example.com/pkg-1.0.tar.gz",
            "-r other.txt",
            "--index-url https://pypi.org/simple",
            "git+https://github.com/user/repo.git#egg=repo",
            "flask==3.0.0 --hash=sha256:abcdef",
            "Django  # web framework",
            "",
        ])
        self.assertEqual(c.check_requirements(text), [])

    def test_invalid_line(self):
        text = 'streamlit==1.42.2\n\nRun : command "streamlit run app.py"\n'
        self.assertEqual(c.check_requirements(text), [(3, 'Run : command "streamlit run app.py"')])

    def test_pip_install_line(self):
        self.assertEqual(len(c.check_requirements("pip install flask\n")), 1)


class BinaryAndContent(unittest.TestCase):
    def test_compiled_program_without_extension(self):
        findings, compile_ok = check("cpp/math/Add_binary_num", MACHO)
        self.assertEqual(rules(findings), ["compiled-binary"])
        self.assertFalse(compile_ok)

    def test_build_output_by_extension(self):
        findings, _ = check("java/basics/Main.class", b"\0\0junk")
        self.assertEqual(rules(findings), ["compiled-binary"])

    def test_git_marked_binary(self):
        change = c.Change("A", "python/apps/data.bin")
        findings, _ = c.check_file(change, c.FileInfo(10, b"no nul here", git_says_binary=True), CTX)
        self.assertEqual(rules(findings), ["binary-file"])

    def test_archive(self):
        findings, _ = check("javascript/games/game/game.zip", b"PK\x03\x04\0\0")
        self.assertEqual(rules(findings), ["archive"])

    def test_image_in_project_is_fine(self):
        findings, compile_ok = check("javascript/apps/Funny Car project/car.png", PNG)
        self.assertEqual(findings, [])
        self.assertFalse(compile_ok)

    def test_image_at_root_is_a_root_file(self):
        findings, _ = check("logo.png", PNG)
        self.assertEqual(rules(findings), ["root-file"])

    def test_image_in_other_folders_is_fine(self):
        self.assertEqual(check(".github/screenshot.png", PNG)[0], [])

    def test_image_with_space_in_new_name(self):
        findings, _ = check("javascript/games/game/my car.png", PNG)
        self.assertEqual(rules(findings), ["space-in-path"])

    def test_unknown_binary(self):
        findings, _ = check("python/apps/data.bin", b"\0\1\2")
        self.assertEqual(rules(findings), ["binary-file"])

    def test_too_large(self):
        findings, compile_ok = check("python/basics/big.py", b"x = 1\n", size=c.MAX_FILE_BYTES + 1)
        self.assertEqual(rules(findings), ["too-large"])
        self.assertFalse(compile_ok)

    def test_utf16(self):
        findings, _ = check("python/apps/req/requirements.txt", "flask\n".encode("utf-16"))
        self.assertEqual(rules(findings), ["utf16"])

    def test_empty_and_whitespace_only(self):
        for data in (b"", b"\n  \n"):
            findings, compile_ok = check("java/apps/SmartHomeDeviceSimulation.java", data)
            self.assertEqual(rules(findings), ["empty-file"])
            self.assertFalse(compile_ok)

    def test_empty_init_is_fine(self):
        findings, _ = check("python/apps/LMS/__init__.py", b"")
        self.assertEqual(findings, [])

    def test_env_file(self):
        findings, compile_ok = check("python/apps/agentic_ai/.env", b"GEMINI_API_KEY=abc\n")
        self.assertEqual(rules(findings), ["secret-file"])
        self.assertFalse(compile_ok)

    def test_env_example_is_fine(self):
        findings, _ = check("python/apps/agentic_ai/.env.example", b"GEMINI_API_KEY=your-key-here\n")
        self.assertEqual(findings, [])

    def test_secret_in_code(self):
        findings, _ = check("python/apps/aws.py", ("KEY = '%s'\n" % FAKE_AWS_KEY).encode())
        self.assertEqual(rules(findings), ["secret-content"])
        self.assertEqual(findings[0].line, 1)
        self.assertNotIn(FAKE_AWS_KEY, findings[0].message)

    def test_bad_requirements(self):
        findings, _ = check("python/apps/GMC/requirements.txt", b'streamlit==1.42.2\n\nRun : command "streamlit run app.py"')
        self.assertEqual(rules(findings), ["requirements"])
        self.assertEqual(findings[0].line, 3)

    def test_symlink_and_submodule(self):
        for mode, rule in (("120000", "symlink"), ("160000", "submodule")):
            for status in ("A", "M", "T"):
                findings, compile_ok = check("python/basics/thing.py", b"x", status=status, mode=mode)
                self.assertEqual(rules(findings), [rule], (mode, status))
                self.assertIn("regular files", findings[0].message)
                self.assertFalse(compile_ok)


class Location(unittest.TestCase):
    def test_name_starting_with_hyphen(self):
        for path in ("go/basics/-toolexec=evil.go", "cpp/-fplugin=x.cpp", "python/apps/-pkg/main.py", "-rf.py"):
            findings, compile_ok = check(path, b"x = 1\n")
            self.assertEqual(rules(findings), ["dash-in-path"], path)
            self.assertFalse(compile_ok, path)

    def test_hyphen_inside_a_name_is_fine(self):
        self.assertEqual(check("python/problems/two-sum.py")[0], [])

    def test_modified_file_starting_with_hyphen_is_rejected_too(self):
        self.assertEqual(rules(check("python/basics/-x.py", status="M")[0]), ["dash-in-path"])

    def test_root_file(self):
        findings, compile_ok = check("solution.java", b"class Solution {}\n")
        self.assertEqual(rules(findings), ["root-file"])
        self.assertEqual(findings[0].level, "error")
        self.assertIn("java/<topic>/solution.java", findings[0].fix)
        self.assertTrue(compile_ok)

    def test_root_file_suggests_a_topic(self):
        findings, _ = check("bubble_sort.py")
        self.assertIn("git mv bubble_sort.py python/sorting/bubble_sort.py", findings[0].fix)

    def test_root_file_without_topics(self):
        findings, _ = check("solution.java", b"class Solution {}\n", ctx=CTX_NO_TOPICS)
        self.assertIn("java/solution.java", findings[0].fix)

    def test_root_file_by_maintainer_is_a_warning(self):
        ctx = c.PolicyContext(CTX.base_top_dirs, CTX.base_dirs, maintainer=True)
        findings, _ = check("netlify.toml", b"[build]\n", ctx=ctx)
        self.assertEqual([(f.rule, f.level) for f in findings], [("root-file", "warning")])

    def test_modified_root_file_is_fine(self):
        findings, _ = check("README.md", b"# CodesHub\n", status="M")
        self.assertEqual(findings, [])

    def test_new_top_level_dir(self):
        findings, _ = check("program-cpp/cash.cpp", b"int main() {}\n")
        self.assertEqual(rules(findings), ["new-top-level-dir"])
        self.assertIn("cpp/<topic>/program-cpp/", findings[0].fix)

    def test_new_top_level_dir_wrong_case(self):
        # Folders were capitalized before 30 December 2026, so old forks still use `Python/`.
        findings, _ = check("Python/sorting/hello.py")
        self.assertEqual(rules(findings), ["new-top-level-dir"])
        self.assertIn("`python/`", findings[0].fix)

    def test_space_in_new_name(self):
        findings, _ = check("python/basics/my script.py")
        self.assertEqual(rules(findings), ["space-in-path"])
        self.assertIn("python/basics/my_script.py", findings[0].fix)

    def test_space_in_new_folder(self):
        findings, _ = check("python/apps/My Project/main.py")
        self.assertEqual(rules(findings), ["space-in-path"])

    def test_space_in_existing_folder_is_fine(self):
        findings, _ = check("javascript/apps/Funny Car project/wheels.js", b"let x = 1;\n")
        self.assertEqual(findings, [])

    def test_modified_file_with_space_is_fine(self):
        findings, _ = check("python/math/1's complement.py", status="M")
        self.assertEqual(findings, [])

    def test_pure_move_only_checks_the_new_location(self):
        blob = "a" * 40
        change = c.Change("R", "python/sorting/huge.py", sha=blob, old_sha=blob)
        findings, compile_ok = c.check_file(change, c.FileInfo(c.MAX_FILE_BYTES + 1, b"def f(:\n"), CTX)
        self.assertEqual((findings, compile_ok), ([], False))
        change = c.Change("R", "python/my file.py", sha=blob, old_sha=blob)
        self.assertEqual(rules(c.check_file(change, c.FileInfo(5, b"x = 1"), CTX)[0]), ["space-in-path", "topic-folder"])

    def test_rename_with_a_different_blob_is_checked_in_full(self):
        change = c.Change("R", "python/sorting/huge.py", sha="b" * 40, old_sha="a" * 40)
        findings, compile_ok = c.check_file(change, c.FileInfo(c.MAX_FILE_BYTES + 1, b"x = 1\n"), CTX)
        self.assertEqual((rules(findings), compile_ok), (["too-large"], False))

    def test_renamed_file_is_checked_as_new(self):
        findings, _ = check("python/basics/new name.py", status="R")
        self.assertEqual(rules(findings), ["space-in-path"])

    def test_no_extension(self):
        findings, _ = check("python/apps/flash_app", b"import json\n")
        self.assertEqual(rules(findings), ["no-extension"])
        self.assertIn("python/apps/flash_app.py", findings[0].fix)

    def test_no_extension_allowlist(self):
        for path in ("cpp/apps/project/Makefile", "python/apps/app/Dockerfile",
                     "javascript/apps/fastify-password-api/.gitignore", "rust/games/crate/LICENSE",
                     ".github/CODEOWNERS"):
            self.assertEqual(check(path, b"x\n")[0], [], path)

    def test_wrong_folder(self):
        findings, _ = check("python/basics/Main.java", b"class Main {}\n")
        self.assertEqual(rules(findings), ["wrong-folder"])
        self.assertIn("git mv python/basics/Main.java java/basics/Main.java", findings[0].fix)

    def test_unknown_extension_in_language_folder(self):
        findings, _ = check("c/basics/notes.docx", b"text\n")
        self.assertEqual(rules(findings), ["wrong-folder"])

    def test_extension_case(self):
        findings, _ = check("java/apps/HelpdeskApplicationTest.Java", b"class A {}\n")
        self.assertEqual(rules(findings), ["extension-case"])

    def test_support_files_anywhere(self):
        for path in ("python/apps/GMC/requirements.txt", "rust/games/game/Cargo.toml",
                     "javascript/apps/app/package.json", "java/oop/README.md", "python/math/data.csv",
                     "cpp/graphs/graph/CMakeLists.txt"):
            self.assertEqual(check(path, b"x\n")[0], [], path)

    def test_web_files_in_project_folder(self):
        self.assertEqual(check("python/apps/flask_app/templates/index.html", b"<p>x</p>\n")[0], [])
        self.assertEqual(check("python/apps/flask_app/static/app.js", b"let x;\n")[0], [])
        self.assertEqual(check("python/apps/flask_app/app.js", b"let x;\n")[0], [])
        # A single snippet directly in a topic folder is not a project.
        self.assertEqual(rules(check("python/apps/app.js", b"let x;\n")[0]), ["wrong-folder"])

    def test_web_files_in_project_folder_without_topics(self):
        self.assertEqual(check("python/flask_app/app.js", b"let x;\n", ctx=CTX_NO_TOPICS)[0], [])
        self.assertEqual(rules(check("python/app.js", b"let x;\n", ctx=CTX_NO_TOPICS)[0]), ["wrong-folder"])

    def test_modified_file_in_wrong_folder_is_fine(self):
        findings, _ = check("python/basics/Main.java", b"class Main {}\n", status="M")
        self.assertEqual(findings, [])

    def test_other_top_level_folders_have_no_extension_rule(self):
        self.assertEqual(check(".github/workflows/x.yml", b"on: push\n")[0], [])


class TopicFolders(unittest.TestCase):
    def test_file_in_a_topic_folder_is_fine(self):
        self.assertEqual(check("python/sorting/bubble_sort.py")[0], [])
        self.assertEqual(check("javascript/games/snake/img/bg.png", PNG)[0], [])

    def test_file_at_language_root(self):
        findings, compile_ok = check("python/bubble_sort.py")
        self.assertEqual(rules(findings), ["topic-folder"])
        finding = findings[0]
        self.assertEqual((finding.level, finding.title), ("error", "File not in a topic folder"))
        self.assertIn("git mv python/bubble_sort.py python/sorting/bubble_sort.py", finding.fix)
        self.assertTrue(compile_ok)

    def test_message_lists_every_topic_with_its_description(self):
        [finding] = check("python/hello.py")[0]
        for slug, topic in TOPICS.items():
            self.assertIn("- `%s`: %s" % (slug, topic.description), finding.fix)

    def test_no_suggestion_when_nothing_fits(self):
        [finding] = check("python/zzqx.py")[0]
        self.assertIn("git mv python/zzqx.py python/<topic>/zzqx.py", finding.fix)

    def test_unknown_topic_folder(self):
        findings, _ = check("python/algorithms/quick_sort.py")
        self.assertEqual(rules(findings), ["topic-folder"])
        self.assertEqual(findings[0].title, "Unknown topic folder")
        self.assertIn("`python/algorithms/` is not a topic folder", findings[0].message)
        self.assertIn("`sorting` looks like the closest topic", findings[0].fix)

    def test_topic_folder_in_the_wrong_case(self):
        [finding] = check("python/Sorting/quick_sort.py")[0]
        self.assertIn("Use `python/sorting/`, not `python/Sorting/`.", finding.fix)
        [finding] = check("java/ObjectOrientedProgramming/Dog.java", b"class Dog {}\n")[0]
        self.assertIn("Use `java/oop/`", finding.fix)

    def test_project_outside_a_topic(self):
        [finding] = check("javascript/snake_game/index.js", b"let x;\n")[0]
        self.assertEqual(finding.title, "Unknown topic folder")
        self.assertIn("git mv javascript/snake_game javascript/games/snake_game", finding.fix)

    def test_maintainer_gets_a_warning(self):
        ctx = c.PolicyContext(CTX.base_top_dirs, CTX.base_dirs, maintainer=True, topics=TOPICS)
        findings, _ = check("python/hello.py", ctx=ctx)
        self.assertEqual([(f.rule, f.level) for f in findings], [("topic-folder", "warning")])

    def test_only_new_files_are_checked(self):
        self.assertEqual(check("python/hello.py", status="M")[0], [])
        self.assertEqual(rules(check("python/hello.py", status="R")[0]), ["topic-folder"])

    def test_other_top_level_folders_have_no_topics(self):
        self.assertEqual(check(".github/workflows/x.yml", b"on: push\n")[0], [])

    def test_rule_is_off_without_a_topic_list(self):
        self.assertEqual(check("python/bubble_sort.py", ctx=CTX_NO_TOPICS)[0], [])

    def test_one_finding_per_unknown_folder(self):
        findings = []
        for name in ("index.html", "style.css", "game.js"):
            findings += check("javascript/my_game/" + name, b"x\n")[0]
        self.assertEqual(len(c.dedupe(findings)), 1)

    def test_suggest_topic(self):
        cases = {
            "bubble_sort.py": "sorting", "BinarySearch.java": "searching", "dijkstra.cpp": "graphs",
            "binary_search_tree.cpp": "data-structures", "QuickSortLinkedList.java": "sorting",
            "star_pyramid.c": "patterns", "tic_tac_toe.py": "games", "caesar_cipher.cpp": "cryptography",
            "hello_world.rs": "basics", "port_scanner.py": "security", "todo_app.js": "apps",
            "knapsack.cpp": "dynamic-programming", "n_queens.py": "backtracking", "prime_check.py": "math",
            "anagram.py": "strings", "tcp_server.py": "networking", "Data Structures": "data-structures",
            "data_structures": "data-structures", "Sorting": "sorting", "ObjectOrientedProgramming": "oop",
        }
        for name, expected in cases.items():
            self.assertEqual(c.suggest_topic([name], TOPICS), expected, name)
        self.assertIsNone(c.suggest_topic(["zzqx.py"], TOPICS))

    def test_project_root(self):
        self.assertIsNone(c.project_root("go/sorting/bubble.go", TOPICS))
        self.assertEqual(c.project_root("go/apps/server/main.go", TOPICS), "go/apps/server")
        self.assertEqual(c.project_root("go/apps/server/cmd/main.go", TOPICS), "go/apps/server")
        self.assertEqual(c.project_root("go/server/main.go", TOPICS), "go/server")
        self.assertEqual(c.project_root("go/sorting/bubble.go", {}), "go/sorting")
        self.assertIsNone(c.project_root("go/bubble.go", TOPICS))
        self.assertIsNone(c.project_root(".github/scripts/x.py", TOPICS))

    def test_parse_topics(self):
        topics = c.parse_topics('[{"slug": "a", "name": " A ", "description": "First."}]')
        self.assertEqual(list(topics), ["a"])
        self.assertEqual(topics["a"].name, "A")
        for bad in ("{}", '[{"slug": "a"}]', "not json"):
            with self.assertRaises(ValueError):
                c.parse_topics(bad)


class Reporting(unittest.TestCase):
    def test_annotation_escaping(self):
        finding = c.Finding("error", "compile", "c/a,b:c.c", "Title: x", "line1\nline2 100%", "", 3)
        line = c.annotation(finding)
        self.assertTrue(line.startswith("::error file=c/a%2Cb%3Ac.c,line=3,title=Title%3A x::"))
        self.assertTrue(line.endswith("line1%0Aline2 100%25"))

    def test_inline_code_with_backticks(self):
        self.assertEqual(c._code("a`b"), "``a`b``")

    def test_dedupe_new_top_level_dir(self):
        findings = [c.Finding("error", "new-top-level-dir", p, "t", "`x/` would be new") for p in ("x/a", "x/b")]
        self.assertEqual(len(c.dedupe(findings)), 1)

    def test_summary(self):
        ok = c.markdown_summary([], 2, "origin/main", "abc", "https://example.com")
        self.assertIn("All checks passed", ok)
        bad = c.markdown_summary(
            [c.Finding("error", "empty-file", "java/A.java", "Empty file", "This file is empty.", "Add code.")],
            1, "origin/main", "abc", "https://example.com")
        self.assertIn("1 problem to fix", bad)
        self.assertIn("**How to fix:** Add code.", bad)

    def test_rustfmt_parse_errors(self):
        sb = c.Sandbox.__new__(c.Sandbox)
        sb.src = Path("/sandbox/src")
        sb.run_dir = Path("/sandbox/run")
        output = ("error: expected expression, found `;`\n --> /sandbox/src/rust/game/src/main.rs:3:13\n"
                  "  |\n3 |     let x = ;\n  |             ^ expected expression\n")
        [finding] = c._rustfmt_findings(sb, "rust/game/src/main.rs", output, "rust/game")
        self.assertEqual((finding.path, finding.line, finding.message),
                         ("rust/game/src/main.rs", 3, "expected expression, found `;`"))
        self.assertIn("cargo check --manifest-path rust/game/Cargo.toml", finding.fix)


GIT_ENV = dict(os.environ, GIT_CONFIG_GLOBAL=os.devnull, GIT_CONFIG_NOSYSTEM="1",
               GIT_AUTHOR_NAME="t", GIT_AUTHOR_EMAIL="t@example.com",
               GIT_COMMITTER_NAME="t", GIT_COMMITTER_EMAIL="t@example.com")


@unittest.skipUnless(shutil.which("git"), "needs git")
class EndToEnd(unittest.TestCase):
    """Build a small repository with a base branch and a pull request branch."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.repo = Path(self.tmp) / "repo"
        self.repo.mkdir()
        self.git("init", "-q")
        self.git("checkout", "-q", "-b", "main")
        for folder in ("c", "cpp", "java", "javascript", "python"):
            self.write(folder + "/basics/README.md", "# %s\n" % folder)
        self.write(".github/topics.json", TOPICS_JSON)
        self.write(".github/labeler.yml", "{}\n")
        self.write("python/basics/hello.py", "print('hi')\n")
        self.write("python/basics/broken_old.py", "def f(:\n")  # an existing broken file
        self.write("README.md", "# test\n")
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "base")
        self.git("checkout", "-q", "-b", "pr")

    def tearDown(self):
        shutil.rmtree(self.tmp, ignore_errors=True)

    def git(self, *args):
        subprocess.run(["git", "-C", str(self.repo), *args], check=True, env=GIT_ENV,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)

    def write(self, path, content):
        target = self.repo / path
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content if isinstance(content, bytes) else content.encode())

    def run_check(self, *extra):
        out = Path(self.tmp) / "out.json"
        with redirect_stdout(io.StringIO()):
            code = c.main(["--repo", str(self.repo), "--base", "main", "--head", "pr", "--json", str(out),
                           "--summary", str(Path(self.tmp) / "summary.md"), *extra])
        return code, json.loads(out.read_text())

    def commit(self):
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "pr")

    def test_clean_pull_request_passes(self):
        self.write("python/searching/binary_search.py", "def search(xs, x):\n    return x in xs\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 0, report)
        self.assertEqual(report["checked"], ["python/searching/binary_search.py"])

    def test_problem_pull_request_fails(self):
        self.write("cpp/basics/a.out", MACHO)
        self.write("solution.java", "class Solution {}\n")
        self.write("program-cpp/cash.cpp", "int main() {}\n")
        self.write("program-cpp/util.cpp", "int util() { return 1; }\n")
        self.write("python/apps/agent/.env", "KEY=1\n")
        self.write("java/basics/Empty.java", "")
        self.write("python/apps/flash_app", "import json\n")
        self.write("python/basics/my file.py", "x = 1\n")
        self.write("python/quick_sort.py", "x = 1\n")
        self.write("python/algorithms/heap.py", "x = 1\n")
        self.write("python/algorithms/trie.py", "x = 1\n")
        self.commit()
        code, report = self.run_check("--no-compile")
        self.assertEqual(code, 1)
        found = {(f["path"], f["rule"]) for f in report["findings"]}
        self.assertEqual(found, {
            ("cpp/basics/a.out", "compiled-binary"),
            ("solution.java", "root-file"),
            ("program-cpp/cash.cpp", "new-top-level-dir"),
            ("python/apps/agent/.env", "secret-file"),
            ("java/basics/Empty.java", "empty-file"),
            ("python/apps/flash_app", "no-extension"),
            ("python/basics/my file.py", "space-in-path"),
            ("python/quick_sort.py", "topic-folder"),
            ("python/algorithms/heap.py", "topic-folder"),  # one finding for the whole folder
        })
        summary = (Path(self.tmp) / "summary.md").read_text()
        self.assertIn("- `sorting`: ", summary)

    def test_topic_list_comes_from_the_base_branch(self):
        # Adding a topic in the same pull request doesn't let files into it.
        topics = json.loads(TOPICS_JSON) + [{"slug": "misc", "name": "Misc", "description": "Anything."}]
        self.write(".github/topics.json", json.dumps(topics))
        self.write("python/misc/thing.py", "x = 1\n")
        self.commit()
        code, report = self.run_check("--no-compile")
        self.assertEqual(code, 1)
        self.assertEqual({(f["path"], f["rule"]) for f in report["findings"]}, {("python/misc/thing.py", "topic-folder")})

    def test_topic_list_falls_back_to_the_pull_request(self):
        # The pull request that introduces topics.json is checked against its own copy.
        self.git("checkout", "-q", "main")
        self.git("rm", "-q", ".github/topics.json")
        self.git("commit", "-q", "-m", "no topics yet")
        self.git("checkout", "-q", "-B", "pr")
        self.write(".github/topics.json", TOPICS_JSON)
        self.write("python/sorting/bubble.py", "x = 1\n")
        self.write("python/bubble.py", "x = 1\n")
        self.commit()
        code, report = self.run_check("--no-compile")
        self.assertEqual(code, 1)
        self.assertEqual({(f["path"], f["rule"]) for f in report["findings"]}, {("python/bubble.py", "topic-folder")})

    def test_invalid_topic_list_stops_the_check(self):
        self.git("checkout", "-q", "main")
        self.write(".github/topics.json", "{not json")
        self.commit()
        self.git("checkout", "-q", "-B", "pr")
        with redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()) as err:
            code = c.main(["--repo", str(self.repo), "--base", "main", "--head", "pr", "--no-compile"])
        self.assertEqual(code, 2)
        self.assertIn(".github/topics.json", err.getvalue())

    def test_site_files_skip_the_syntax_checks_but_not_the_policy_checks(self):
        self.git("checkout", "-q", "main")
        self.write("site/package.json", "{}\n")
        self.commit()
        self.git("checkout", "-q", "-B", "pr")
        self.write("site/src/lib/page.ts", 'import { defineConfig } from "astro/config"\nexport const = 1\n')
        self.write("site/astro.config.mjs", "export default {\n")
        self.write("site/.env", "KEY=1\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 1)
        self.assertEqual({(f["path"], f["rule"]) for f in report["findings"]}, {("site/.env", "secret-file")})

    def test_only_changed_files_are_checked(self):
        self.write("python/basics/new.py", "x = 1\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 0, report)  # python/basics/broken_old.py is broken but untouched

    def test_python_syntax_error(self):
        self.write("python/basics/py2.py", "print 'hello'\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 1)
        [finding] = report["findings"]
        self.assertEqual((finding["path"], finding["rule"], finding["line"]), ("python/basics/py2.py", "compile", 1))
        self.assertIn("Python 2", finding["fix"])

    def test_moving_a_broken_file_into_a_topic_is_fine(self):
        (self.repo / "python" / "problems").mkdir()
        self.git("mv", "python/basics/broken_old.py", "python/problems/broken_old.py")
        self.commit()
        code, report = self.run_check()
        self.assertEqual((code, report["findings"]), (0, []))

    def test_moving_and_editing_a_file_checks_it_again(self):
        (self.repo / "python" / "problems").mkdir()
        self.git("mv", "python/basics/hello.py", "python/problems/hello.py")
        self.write("python/problems/hello.py", "print('hi')\nprint 'there'\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 1)
        self.assertEqual({(f["path"], f["rule"]) for f in report["findings"]}, {("python/problems/hello.py", "compile")})

    def test_rename_with_reordered_lines_is_compiled(self):
        # Reordering lines keeps every line, so git can still score the rename as (nearly)
        # identical. Only an unchanged blob counts as a pure move.
        lines = [line for i in range(60) for line in ("def f%d():\n" % i, "    return %d\n" % i)]
        self.write("python/basics/many.py", "".join(lines))
        self.git("add", "-A")
        self.git("commit", "-q", "-m", "add many")
        self.git("checkout", "-q", "main")
        self.git("merge", "-q", "--ff-only", "pr")
        self.git("checkout", "-q", "pr")
        (self.repo / "python" / "problems").mkdir()
        self.git("mv", "python/basics/many.py", "python/problems/many.py")
        broken = lines[1:] + lines[:1]  # the same lines, but the file now starts with an indented line
        self.write("python/problems/many.py", "".join(broken))
        self.commit()
        changes = c.Git(str(self.repo)).changes("main", "pr")
        self.assertEqual([(ch.status, ch.path, ch.is_pure_move) for ch in changes],
                         [("R", "python/problems/many.py", False)])
        code, report = self.run_check()
        self.assertEqual(code, 1)
        self.assertEqual({(f["path"], f["rule"]) for f in report["findings"]}, {("python/problems/many.py", "compile")})

    def test_deleting_a_file_is_fine(self):
        self.git("rm", "-q", "python/basics/broken_old.py")
        self.commit()
        code, report = self.run_check()
        self.assertEqual((code, report["checked"]), (0, []))

    def test_merge_base_ignores_newer_base_commits(self):
        self.write("python/basics/mine.py", "x = 1\n")
        self.commit()
        self.git("checkout", "-q", "main")
        self.write("python/basics/theirs.py", "def broken(:\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual((code, report["checked"]), (0, ["python/basics/mine.py"]))

    def test_hyphen_file_is_not_compiled(self):
        self.write("cpp/basics/-fplugin=evil.cpp", "int main() { return 0 }\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 1)
        self.assertEqual([(f["path"], f["rule"]) for f in report["findings"]],
                         [("cpp/basics/-fplugin=evil.cpp", "dash-in-path")])

    @unittest.skipIf(os.name == "nt", "symlinks need extra rights on Windows")
    def test_symlink_and_submodule_are_rejected(self):
        os.symlink("/etc/passwd", str(self.repo / "python" / "basics" / "passwd.py"))
        head = subprocess.run(["git", "-C", str(self.repo), "rev-parse", "HEAD"], check=True, env=GIT_ENV,
                              stdout=subprocess.PIPE).stdout.decode().strip()
        self.git("add", "-A")
        self.git("update-index", "--add", "--cacheinfo", "160000,%s,python/apps/vendored" % head)
        self.git("commit", "-q", "-m", "pr")  # not self.commit(): `git add -A` would drop the gitlink
        code, report = self.run_check()
        self.assertEqual(code, 1)
        self.assertEqual({(f["path"], f["rule"]) for f in report["findings"]},
                         {("python/basics/passwd.py", "symlink"), ("python/apps/vendored", "submodule")})

    @unittest.skipUnless(c.Tools().rustfmt, "needs rustfmt")
    def test_rust_crate_is_parsed_not_built(self):
        marker = Path(self.tmp) / "build-script-ran"
        self.write("rust/games/game/Cargo.toml", '[package]\nname = "game"\nversion = "0.1.0"\nedition = "2021"\n')
        self.write("rust/games/game/build.rs", 'fn main() { std::fs::write(%r, "ran").unwrap(); }\n' % str(marker))
        self.write("rust/games/game/src/main.rs", "fn main() {\n    let x = ;\n}\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 1)
        self.assertIn(("rust/games/game/src/main.rs", "compile", 2),
                      {(f["path"], f["rule"], f.get("line")) for f in report["findings"]})
        self.assertFalse(marker.exists(), "the build script must never run")

    @unittest.skipUnless(shutil.which("gcc") or shutil.which("cc"), "needs a C compiler")
    def test_c_compile_error(self):
        self.write("c/basics/bad.c", "int main(void) { return x; }\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 1)
        self.assertEqual({(f["path"], f["rule"]) for f in report["findings"]}, {("c/basics/bad.c", "compile")})

    @unittest.skipUnless(c.Tools().javac, "needs javac")
    def test_java_missing_import(self):
        self.write("java/strings/WordPattern.java",
                   "class WordPattern {\n  HashMap<String, String> m = new HashMap<>();\n}\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 1)
        self.assertIn("import java.util.HashMap;", report["findings"][0]["fix"])

    @unittest.skipUnless(shutil.which("node"), "needs node")
    def test_javascript(self):
        self.write("javascript/basics/esm.js", "import fs from 'fs';\nexport const a = 1;\n")
        self.write("javascript/basics/bad.js", "function f( {\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 1)
        self.assertEqual({f["path"] for f in report["findings"]}, {"javascript/basics/bad.js"})

    @unittest.skipUnless(shutil.which("go") and shutil.which("gofmt"), "needs go")
    def test_go_snippets_in_a_topic_are_vetted_one_by_one(self):
        # Two single-file programs in one topic folder each have their own main().
        program = "package main\n\nimport \"fmt\"\n\nfunc main() {\n\tfmt.Println(%s)\n}\n"
        self.write("go/basics/one.go", program % "1")
        self.write("go/basics/two.go", program % "2")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 0, report)


if __name__ == "__main__":
    unittest.main()
