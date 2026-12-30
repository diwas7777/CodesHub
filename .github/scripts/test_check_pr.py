"""Tests for check_pr.py. Run with:

    python3 -m unittest discover -s .github/scripts -p "test_*.py" -v
"""

from __future__ import annotations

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

LANG_DIRS = {"C", "Cpp", "Java", "Javascript", "Python", "Rust", "typescript", "Html", ".github"}
CTX = c.PolicyContext(
    base_top_dirs=LANG_DIRS,
    base_dirs=LANG_DIRS | {"Javascript/Funny Car project", "Python/LMS"},
)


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
        for name in (".env", "app/.env.local", "Python/x/.env.production", "prod.env", "id_rsa", "id_ed25519.pub",
                     "server.pem", "cert.p12", ".npmrc"):
            self.assertIsNotNone(c.secret_file_reason(name), name)
        for name in (".env.example", "Python/x/.env.sample", "environment.py", "README.md", "envelope.txt"):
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
        self.assertEqual(c.java_source_root("Java/Foo.java", "class Foo {}"), "Java")
        self.assertEqual(c.java_source_root("Java/app/src/com/x/Foo.java", "package com.x;\nclass Foo {}"),
                         "Java/app/src")
        self.assertEqual(c.java_source_root("Java/app/Foo.java", "package com.x;\nclass Foo {}"), "Java/app")

    def test_compile_language(self):
        self.assertEqual(c.compile_language("C/list.h"), "c")
        self.assertEqual(c.compile_language("Cpp/graph.h"), "cpp")
        self.assertEqual(c.compile_language("Cpp/Radix_sort.c++"), "cpp")
        self.assertEqual(c.compile_language("typescript/a.ts"), "ts")
        self.assertIsNone(c.compile_language("Python/README.md"))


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
        findings, compile_ok = check("Cpp/Add_binary_num", MACHO)
        self.assertEqual(rules(findings), ["compiled-binary"])
        self.assertFalse(compile_ok)

    def test_build_output_by_extension(self):
        findings, _ = check("Java/Main.class", b"\0\0junk")
        self.assertEqual(rules(findings), ["compiled-binary"])

    def test_git_marked_binary(self):
        change = c.Change("A", "Python/data.bin")
        findings, _ = c.check_file(change, c.FileInfo(10, b"no nul here", git_says_binary=True), CTX)
        self.assertEqual(rules(findings), ["binary-file"])

    def test_archive(self):
        findings, _ = check("Javascript/game/game.zip", b"PK\x03\x04\0\0")
        self.assertEqual(rules(findings), ["archive"])

    def test_image_in_project_is_fine(self):
        findings, compile_ok = check("Javascript/Funny Car project/car.png", PNG)
        self.assertEqual(findings, [])
        self.assertFalse(compile_ok)

    def test_image_at_root_is_a_root_file(self):
        findings, _ = check("logo.png", PNG)
        self.assertEqual(rules(findings), ["root-file"])

    def test_image_in_other_folders_is_fine(self):
        self.assertEqual(check(".github/screenshot.png", PNG)[0], [])

    def test_image_with_space_in_new_name(self):
        findings, _ = check("Javascript/game/my car.png", PNG)
        self.assertEqual(rules(findings), ["space-in-path"])

    def test_unknown_binary(self):
        findings, _ = check("Python/data.bin", b"\0\1\2")
        self.assertEqual(rules(findings), ["binary-file"])

    def test_too_large(self):
        findings, compile_ok = check("Python/big.py", b"x = 1\n", size=c.MAX_FILE_BYTES + 1)
        self.assertEqual(rules(findings), ["too-large"])
        self.assertFalse(compile_ok)

    def test_utf16(self):
        findings, _ = check("Python/req/requirements.txt", "flask\n".encode("utf-16"))
        self.assertEqual(rules(findings), ["utf16"])

    def test_empty_and_whitespace_only(self):
        for data in (b"", b"\n  \n"):
            findings, compile_ok = check("Java/SmartHomeDeviceSimulation.java", data)
            self.assertEqual(rules(findings), ["empty-file"])
            self.assertFalse(compile_ok)

    def test_empty_init_is_fine(self):
        findings, _ = check("Python/LMS/__init__.py", b"")
        self.assertEqual(findings, [])

    def test_env_file(self):
        findings, compile_ok = check("Python/agentic_ai/.env", b"GEMINI_API_KEY=abc\n")
        self.assertEqual(rules(findings), ["secret-file"])
        self.assertFalse(compile_ok)

    def test_env_example_is_fine(self):
        findings, _ = check("Python/agentic_ai/.env.example", b"GEMINI_API_KEY=your-key-here\n")
        self.assertEqual(findings, [])

    def test_secret_in_code(self):
        findings, _ = check("Python/aws.py", ("KEY = '%s'\n" % FAKE_AWS_KEY).encode())
        self.assertEqual(rules(findings), ["secret-content"])
        self.assertEqual(findings[0].line, 1)
        self.assertNotIn(FAKE_AWS_KEY, findings[0].message)

    def test_bad_requirements(self):
        findings, _ = check("Python/GMC/requirements.txt", b'streamlit==1.42.2\n\nRun : command "streamlit run app.py"')
        self.assertEqual(rules(findings), ["requirements"])
        self.assertEqual(findings[0].line, 3)

    def test_symlink_and_submodule(self):
        for mode, rule in (("120000", "symlink"), ("160000", "submodule")):
            for status in ("A", "M", "T"):
                findings, compile_ok = check("Python/thing.py", b"x", status=status, mode=mode)
                self.assertEqual(rules(findings), [rule], (mode, status))
                self.assertIn("regular files", findings[0].message)
                self.assertFalse(compile_ok)


class Location(unittest.TestCase):
    def test_name_starting_with_hyphen(self):
        for path in ("Go/-toolexec=evil.go", "Cpp/-fplugin=x.cpp", "Python/-pkg/main.py", "-rf.py"):
            findings, compile_ok = check(path, b"x = 1\n")
            self.assertEqual(rules(findings), ["dash-in-path"], path)
            self.assertFalse(compile_ok, path)

    def test_hyphen_inside_a_name_is_fine(self):
        self.assertEqual(check("Python/two-sum.py")[0], [])

    def test_modified_file_starting_with_hyphen_is_rejected_too(self):
        self.assertEqual(rules(check("Python/-x.py", status="M")[0]), ["dash-in-path"])

    def test_root_file(self):
        findings, compile_ok = check("solution.java", b"class Solution {}\n")
        self.assertEqual(rules(findings), ["root-file"])
        self.assertEqual(findings[0].level, "error")
        self.assertIn("Java/solution.java", findings[0].fix)
        self.assertTrue(compile_ok)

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
        self.assertIn("Cpp/program-cpp/", findings[0].fix)

    def test_new_top_level_dir_wrong_case(self):
        findings, _ = check("python/hello.py")
        self.assertEqual(rules(findings), ["new-top-level-dir"])
        self.assertIn("`Python/`", findings[0].fix)

    def test_space_in_new_name(self):
        findings, _ = check("Python/my script.py")
        self.assertEqual(rules(findings), ["space-in-path"])
        self.assertIn("Python/my_script.py", findings[0].fix)

    def test_space_in_new_folder(self):
        findings, _ = check("Python/My Project/main.py")
        self.assertEqual(rules(findings), ["space-in-path"])

    def test_space_in_existing_folder_is_fine(self):
        findings, _ = check("Javascript/Funny Car project/wheels.js", b"let x = 1;\n")
        self.assertEqual(findings, [])

    def test_modified_file_with_space_is_fine(self):
        findings, _ = check("Python/1's complement.py", status="M")
        self.assertEqual(findings, [])

    def test_renamed_file_is_checked_as_new(self):
        findings, _ = check("Python/new name.py", status="R")
        self.assertEqual(rules(findings), ["space-in-path"])

    def test_no_extension(self):
        findings, _ = check("Python/flash_app", b"import json\n")
        self.assertEqual(rules(findings), ["no-extension"])
        self.assertIn("Python/flash_app.py", findings[0].fix)

    def test_no_extension_allowlist(self):
        for path in ("Cpp/project/Makefile", "Python/app/Dockerfile", "Javascript/fastify/.gitignore",
                     "Rust/crate/LICENSE", ".github/CODEOWNERS"):
            self.assertEqual(check(path, b"x\n")[0], [], path)

    def test_wrong_folder(self):
        findings, _ = check("Python/Main.java", b"class Main {}\n")
        self.assertEqual(rules(findings), ["wrong-folder"])
        self.assertIn("Java/Main.java", findings[0].fix)

    def test_unknown_extension_in_language_folder(self):
        findings, _ = check("C/notes.docx", b"text\n")
        self.assertEqual(rules(findings), ["wrong-folder"])

    def test_extension_case(self):
        findings, _ = check("Java/HelpdeskApplicationTest.Java", b"class A {}\n")
        self.assertEqual(rules(findings), ["extension-case"])

    def test_support_files_anywhere(self):
        for path in ("Python/GMC/requirements.txt", "Rust/game/Cargo.toml", "Javascript/app/package.json",
                     "Java/README.md", "Python/data.csv", "Cpp/graph/CMakeLists.txt"):
            self.assertEqual(check(path, b"x\n")[0], [], path)

    def test_web_files_in_project_folder(self):
        self.assertEqual(check("Python/flask_app/templates/index.html", b"<p>x</p>\n")[0], [])
        self.assertEqual(check("Python/flask_app/static/app.js", b"let x;\n")[0], [])
        self.assertEqual(rules(check("Python/app.js", b"let x;\n")[0]), ["wrong-folder"])

    def test_modified_file_in_wrong_folder_is_fine(self):
        findings, _ = check("Python/Main.java", b"class Main {}\n", status="M")
        self.assertEqual(findings, [])

    def test_other_top_level_folders_have_no_extension_rule(self):
        self.assertEqual(check(".github/workflows/x.yml", b"on: push\n")[0], [])


class Reporting(unittest.TestCase):
    def test_annotation_escaping(self):
        finding = c.Finding("error", "compile", "C/a,b:c.c", "Title: x", "line1\nline2 100%", "", 3)
        line = c.annotation(finding)
        self.assertTrue(line.startswith("::error file=C/a%2Cb%3Ac.c,line=3,title=Title%3A x::"))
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
            [c.Finding("error", "empty-file", "Java/A.java", "Empty file", "This file is empty.", "Add code.")],
            1, "origin/main", "abc", "https://example.com")
        self.assertIn("1 problem to fix", bad)
        self.assertIn("**How to fix:** Add code.", bad)

    def test_rustfmt_parse_errors(self):
        sb = c.Sandbox.__new__(c.Sandbox)
        sb.src = Path("/sandbox/src")
        sb.run_dir = Path("/sandbox/run")
        output = ("error: expected expression, found `;`\n --> /sandbox/src/Rust/game/src/main.rs:3:13\n"
                  "  |\n3 |     let x = ;\n  |             ^ expected expression\n")
        [finding] = c._rustfmt_findings(sb, "Rust/game/src/main.rs", output, "Rust/game")
        self.assertEqual((finding.path, finding.line, finding.message),
                         ("Rust/game/src/main.rs", 3, "expected expression, found `;`"))
        self.assertIn("cargo check --manifest-path Rust/game/Cargo.toml", finding.fix)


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
        for folder in ("C", "Cpp", "Java", "Javascript", "Python"):
            self.write(folder + "/README.md", "# %s\n" % folder)
        self.write("Python/hello.py", "print('hi')\n")
        self.write("Python/broken_old.py", "def f(:\n")  # an existing broken file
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
        self.write("Python/binary_search.py", "def search(xs, x):\n    return x in xs\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 0, report)
        self.assertEqual(report["checked"], ["Python/binary_search.py"])

    def test_problem_pull_request_fails(self):
        self.write("Cpp/a.out", MACHO)
        self.write("solution.java", "class Solution {}\n")
        self.write("program-cpp/cash.cpp", "int main() {}\n")
        self.write("program-cpp/util.cpp", "int util() { return 1; }\n")
        self.write("Python/agent/.env", "KEY=1\n")
        self.write("Java/Empty.java", "")
        self.write("Python/flash_app", "import json\n")
        self.write("Python/my file.py", "x = 1\n")
        self.commit()
        code, report = self.run_check("--no-compile")
        self.assertEqual(code, 1)
        found = {(f["path"], f["rule"]) for f in report["findings"]}
        self.assertEqual(found, {
            ("Cpp/a.out", "compiled-binary"),
            ("solution.java", "root-file"),
            ("program-cpp/cash.cpp", "new-top-level-dir"),
            ("Python/agent/.env", "secret-file"),
            ("Java/Empty.java", "empty-file"),
            ("Python/flash_app", "no-extension"),
            ("Python/my file.py", "space-in-path"),
        })

    def test_only_changed_files_are_checked(self):
        self.write("Python/new.py", "x = 1\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 0, report)  # Python/broken_old.py is broken but untouched

    def test_python_syntax_error(self):
        self.write("Python/py2.py", "print 'hello'\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 1)
        [finding] = report["findings"]
        self.assertEqual((finding["path"], finding["rule"], finding["line"]), ("Python/py2.py", "compile", 1))
        self.assertIn("Python 2", finding["fix"])

    def test_deleting_a_file_is_fine(self):
        self.git("rm", "-q", "Python/broken_old.py")
        self.commit()
        code, report = self.run_check()
        self.assertEqual((code, report["checked"]), (0, []))

    def test_merge_base_ignores_newer_base_commits(self):
        self.write("Python/mine.py", "x = 1\n")
        self.commit()
        self.git("checkout", "-q", "main")
        self.write("Python/theirs.py", "def broken(:\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual((code, report["checked"]), (0, ["Python/mine.py"]))

    def test_hyphen_file_is_not_compiled(self):
        self.write("Cpp/-fplugin=evil.cpp", "int main() { return 0 }\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 1)
        self.assertEqual([(f["path"], f["rule"]) for f in report["findings"]],
                         [("Cpp/-fplugin=evil.cpp", "dash-in-path")])

    @unittest.skipIf(os.name == "nt", "symlinks need extra rights on Windows")
    def test_symlink_and_submodule_are_rejected(self):
        os.symlink("/etc/passwd", str(self.repo / "Python" / "passwd.py"))
        head = subprocess.run(["git", "-C", str(self.repo), "rev-parse", "HEAD"], check=True, env=GIT_ENV,
                              stdout=subprocess.PIPE).stdout.decode().strip()
        self.git("add", "-A")
        self.git("update-index", "--add", "--cacheinfo", "160000,%s,Python/vendored" % head)
        self.git("commit", "-q", "-m", "pr")  # not self.commit(): `git add -A` would drop the gitlink
        code, report = self.run_check()
        self.assertEqual(code, 1)
        self.assertEqual({(f["path"], f["rule"]) for f in report["findings"]},
                         {("Python/passwd.py", "symlink"), ("Python/vendored", "submodule")})

    @unittest.skipUnless(c.Tools().rustfmt, "needs rustfmt")
    def test_rust_crate_is_parsed_not_built(self):
        marker = Path(self.tmp) / "build-script-ran"
        self.write("Rust/game/Cargo.toml", '[package]\nname = "game"\nversion = "0.1.0"\nedition = "2021"\n')
        self.write("Rust/game/build.rs", 'fn main() { std::fs::write(%r, "ran").unwrap(); }\n' % str(marker))
        self.write("Rust/game/src/main.rs", "fn main() {\n    let x = ;\n}\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 1)
        self.assertIn(("Rust/game/src/main.rs", "compile", 2),
                      {(f["path"], f["rule"], f.get("line")) for f in report["findings"]})
        self.assertFalse(marker.exists(), "the build script must never run")

    @unittest.skipUnless(shutil.which("gcc") or shutil.which("cc"), "needs a C compiler")
    def test_c_compile_error(self):
        self.write("C/bad.c", "int main(void) { return x; }\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 1)
        self.assertEqual({(f["path"], f["rule"]) for f in report["findings"]}, {("C/bad.c", "compile")})

    @unittest.skipUnless(c.Tools().javac, "needs javac")
    def test_java_missing_import(self):
        self.write("Java/WordPattern.java",
                   "class WordPattern {\n  HashMap<String, String> m = new HashMap<>();\n}\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 1)
        self.assertIn("import java.util.HashMap;", report["findings"][0]["fix"])

    @unittest.skipUnless(shutil.which("node"), "needs node")
    def test_javascript(self):
        self.write("Javascript/esm.js", "import fs from 'fs';\nexport const a = 1;\n")
        self.write("Javascript/bad.js", "function f( {\n")
        self.commit()
        code, report = self.run_check()
        self.assertEqual(code, 1)
        self.assertEqual({f["path"] for f in report["findings"]}, {"Javascript/bad.js"})


if __name__ == "__main__":
    unittest.main()
