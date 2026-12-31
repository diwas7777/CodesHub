"""Regression test: a JavaScript snippet must parse with `node --check`.

Run with:

    python -m unittest discover -s .github/scripts -p "test_js_snippet_parse.py" -v
"""

from __future__ import annotations

import subprocess
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
SNIPPET = REPO_ROOT / "javascript" / "data-structures" / "merge_two_bst.js"


class MergeTwoBstParses(unittest.TestCase):
    def test_parses_as_javascript(self):
        result = subprocess.run(
            ["node", "--check", str(SNIPPET)],
            capture_output=True,
            text=True,
        )
        self.assertEqual(
            result.returncode,
            0,
            msg=f"node --check failed for {SNIPPET.name}:\n{result.stderr}",
        )


if __name__ == "__main__":
    unittest.main()
