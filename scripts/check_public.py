"""Inspect Git objects, including files added and removed within a pull request."""

import re
import subprocess
import sys
from pathlib import PurePosixPath

LIMIT = 1_048_576
PRIVATE = re.compile(
    r"(?:^|/)(?:\.env[^/]*|\.aws|\.ssh|\.gnupg|\.netrc|\.npmrc|\.pypirc|\.mcp\.json|"
    r"\.gitleaks(?:ignore|\.toml)|\.gitattributes|\.gitmodules|\.cloudflare|\.wrangler|"
    r"\.?(?:agents?|claude|codex|cursor|skills?|prompts?|chats?|transcripts?|handoffs?)(?:\.[^/]*)?|"
    r"(?:id_(?:rsa|ed25519|ecdsa|dsa)|credentials?|secrets?|token)(?:\.[^/]*)?|"
    r"[^/]+\.(?:env|pem|key|p12|pfx|jks|token|safetensors|gguf|npy|npz|pt|ipynb|bundle|zip|tar|gz))"
    r"(?:/|$)|^(?:web/(?:public/(?:data|research)|dist)|pipeline/cache[^/]*|research)(?:/|$)"
)
PRIVATE_TEXT = re.compile(
    rb"(?im)^\s*(?:<\|(?:im_start|system|assistant|user)\|>|(?:system|assistant|developer|user)\s*:\s+\S|"
    rb"(?:export\s+)?[A-Z0-9_]*(?:API_KEY|PASSWORD|PRIVATE_KEY|SECRET|ACCESS_TOKEN)\s*=\s*\S|"
    rb"#{1,4}\s+(?:system prompt|developer instructions|session transcript)\b)|"
    rb"(?:\bSKILL\.md\b|(?:^|/)\.(?:codex|claude|agents)/|<codex_delegation\s*>|\b[a-z0-9-]+-design-eng\b)"
)


def git(*args, data=None):
    return subprocess.run(
        ["git", *args], input=data, stdout=subprocess.PIPE, check=True
    ).stdout


def safe_path(path):
    return (
        path.isprintable() and "\\" not in path and not PRIVATE.search(path.casefold())
    )


def inspect_tree(commit, checked):
    paths = []
    pending = {}
    for entry in git("ls-tree", "-rlz", commit).split(b"\0")[:-1]:
        meta, name = entry.split(b"\t", 1)
        mode, _, oid, size = meta.split()
        if mode not in (b"100644", b"100755") or not safe_path(
            name.decode(errors="surrogateescape")
        ):
            raise ValueError(
                f"{commit[:10]} prohibited path or file type (object {oid[:10].decode()})"
            )
        if int(size) > LIMIT:
            raise ValueError(f"{commit[:10]} file exceeds 1 MiB")
        paths.append(name)
        if (oid, name) not in checked:
            pending.setdefault(oid, []).append(name)
    if not paths:
        return
    ignored = subprocess.run(
        ["git", "check-ignore", "--no-index", "-z", "--stdin"],
        check=False,
        input=b"\0".join(paths) + b"\0",
        stdout=subprocess.PIPE,
    )
    if ignored.returncode != 1:
        raise ValueError(f"{commit[:10]} tracked ignored files or ignore check failed")
    if not pending:
        return
    blobs = git("cat-file", "--batch", data=b"\n".join(pending) + b"\n")
    offset = 0
    for oid, names in pending.items():
        end = blobs.index(b"\n", offset)
        actual, kind, size = blobs[offset:end].split()
        if actual != oid or kind != b"blob":
            raise ValueError("Unexpected object from Git")
        offset = end + 1
        body = blobs[offset : offset + int(size)]
        offset += len(body) + 1
        if names == [b".gitignore"]:
            rules = {b"." + name + b"/" for name in (b"agents", b"claude", b"codex")}
            rules.add(b"SKILL" + b".md")
            body = b"\n".join(line for line in body.splitlines() if line not in rules)
        if PRIVATE_TEXT.search(body):
            raise ValueError(
                f"{commit[:10]} private material in object {oid[:10].decode()} (redacted)"
            )
        if b"\0" in body and any(
            PurePosixPath(name.decode()).suffix.lower()
            not in {".png", ".webp", ".jpg", ".woff2"}
            for name in names
        ):
            raise ValueError(
                f"{commit[:10]} unexpected binary object {oid[:10].decode()}"
            )
        checked.update((oid, name) for name in names)


def check(base, head):
    commits = git("rev-list", f"{base}..{head}").decode().splitlines()
    checked = set()
    for commit in commits or [head]:
        if PRIVATE_TEXT.search(git("show", "-s", "--format=%B", commit)):
            raise ValueError(
                f"{commit[:10]} private material in commit message (redacted)"
            )
        inspect_tree(commit, checked)
    print(
        f"Public content checked across {len(commits)} new commits and {len(checked)} distinct files"
    )


if __name__ == "__main__":
    try:
        check(*sys.argv[1:])
    except ValueError as exc:
        sys.exit(str(exc))
