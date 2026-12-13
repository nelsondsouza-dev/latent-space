"""Policy tests run in a disposable local repository with dummy data."""

import os
import runpy
import sys
import tempfile
import unittest
from contextlib import chdir
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
from check_public import PRIVATE_TEXT, check, git, safe_path


class PublicContent(unittest.TestCase):
    def test_paths(self):
        for path in (
            "web/.env.dev",
            "a/.AWS/config",
            "SKILL" + ".md",
            "a/Chats/run.md",
            "docs/prompts/a",
            "nested/id_rsa",
            "web/public/data/a",
            ".gitmodules",
            "test.pEm",
            "a\nb",
            "foo.npz",
        ):
            with self.subTest(path=path):
                self.assertFalse(safe_path(path))
        for path in (
            "SECURITY.md",
            "web/src/trace-guide.md",
            "pipeline/colab/core.py",
            "web/src/data.ts",
        ):
            self.assertTrue(safe_path(path))

    def test_text(self):
        self.assertTrue(PRIVATE_TEXT.search(b"assistant" + b": draft response"))
        self.assertTrue(PRIVATE_TEXT.search(b"export SERVICE_" + b"API_KEY=example"))
        self.assertFalse(PRIVATE_TEXT.search(b"The word is cat"))

    def setUp(self):
        clean = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
        self.enterContext(patch.dict(os.environ, clean, clear=True))
        self.enterContext(chdir(self.enterContext(tempfile.TemporaryDirectory())))
        git("init", "-q")
        git("config", "user.name", "Test")
        git("config", "user.email", "test@users.noreply.github.com")
        git("config", "commit.gpgsign", "false")
        git("commit", "-qm", "Base", "--allow-empty")
        self.base = git("rev-parse", "HEAD").strip().decode()

    def add(self, name, body, message="Example"):
        Path(name).write_bytes(body)
        git("add", "-f", name)
        git("commit", "-qm", message)

    def test_removed_file_still_blocks(self):
        self.add(".env", b"example")
        git("rm", "-q", ".env")
        git("commit", "-qm", "Remove file")
        with self.assertRaisesRegex(ValueError, "prohibited path"):
            check(self.base, "HEAD")

    def test_binary_rename(self):
        self.add("hidden.dat", bytes(32))
        git("mv", "hidden.dat", "map.png")
        git("commit", "-qm", "Rename")
        with self.assertRaisesRegex(ValueError, "binary"):
            check(self.base, "HEAD")

    def test_ignored(self):
        self.add(".gitignore", b"local.txt")
        self.add("local.txt", b"example")
        with self.assertRaisesRegex(ValueError, "ignored"):
            check(self.base, "HEAD")

    def test_large(self):
        self.add("large", bytes(1048577))
        with self.assertRaisesRegex(ValueError, "1 MiB"):
            check(self.base, "HEAD")

    def test_message(self):
        self.add("note", b"example", "assistant" + ": example")
        with self.assertRaisesRegex(ValueError, "commit message"):
            check(self.base, "HEAD")

    def test_cli(self):
        script = str(Path(__file__).resolve().with_name("check_public.py"))
        with patch.object(sys, "argv", [script, self.base, "HEAD"]):
            runpy.run_path(script, run_name="__main__")
            self.add(".gitignore", b"local.txt")
            self.add("ok", b"contents")
            git("commit", "-qm", "Unchanged", "--allow-empty")
            runpy.run_path(script, run_name="__main__")
            self.add("note", b"assistant" + b": sensitive text")
            with self.assertRaisesRegex(SystemExit, "redacted") as error:
                runpy.run_path(script, run_name="__main__")
            self.assertNotIn("sensitive text", str(error.exception))

    def test_bad_batch_response(self):
        from check_public import inspect_tree

        replies = [b"100644 blob abc 2\tf\0", b"def blob 2\nab\n"]
        with (
            patch("check_public.git", side_effect=replies),
            self.assertRaisesRegex(ValueError, "Unexpected object"),
        ):
            inspect_tree("HEAD", set())


if __name__ == "__main__":
    unittest.main()
