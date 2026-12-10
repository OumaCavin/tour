#!/usr/bin/env python3
"""Normalise the author identity and commit messages of a git repository.

The script rebuilds every commit on a branch with:

* a single configured author and committer identity
* a human-readable ``<type>(<scope>): <description>`` message

Commit messages are read from a mapping file that maps an existing commit
subject to its replacement. Commits that are not listed keep their original
message, so the script can be run repeatedly while the history is cleaned up
incrementally.

Usage::

    python3 normalize_history.py --branch master --messages messages.json
    python3 normalize_history.py --branch master --identity-only

A backup ref is created before anything is rewritten, so the original history
stays recoverable.
"""

import argparse
import json
import os
import subprocess
import sys

DEFAULT_IDENTITY = {
    "name": "OumaCavin",
    "email": "cavin.otieno012@gmail.com",
}


def git(repo, *args, input_text=None, env=None, check=True):
    proc = subprocess.run(
        ["git", *args], cwd=repo, input=input_text, capture_output=True, text=True, env=env
    )
    if check and proc.returncode != 0:
        sys.stderr.write(f"git {' '.join(args)} failed:\n{proc.stderr}\n")
        raise SystemExit(1)
    return proc.stdout.strip()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--repo", default=os.getcwd())
    parser.add_argument("--branch", default="master")
    parser.add_argument("--messages", help="JSON file mapping commit subject to new message")
    parser.add_argument(
        "--identity-only",
        action="store_true",
        help="Only normalise the author and committer identity",
    )
    args = parser.parse_args()

    repo = os.path.abspath(args.repo)
    messages = {}
    if args.messages and not args.identity_only:
        with open(args.messages, encoding="utf-8") as handle:
            messages = json.load(handle)

    identity = DEFAULT_IDENTITY
    old_tip = git(repo, "rev-parse", args.branch)
    order = git(repo, "rev-list", "--reverse", args.branch).split()
    print(f"normalising {len(order)} commits on {args.branch}")

    rewritten = {}
    for old_sha in order:
        tree = git(repo, "rev-parse", f"{old_sha}^{{tree}}")
        parents = git(repo, "log", "-1", "--format=%P", old_sha).split()
        new_parents = [rewritten.get(p, p) for p in parents]

        subject = git(repo, "log", "-1", "--format=%s", old_sha)
        body = git(repo, "log", "-1", "--format=%b", old_sha)
        message = messages.get(subject)
        if message is None:
            message = subject + ("\n\n" + body if body else "")

        env = dict(
            os.environ,
            GIT_AUTHOR_NAME=identity["name"],
            GIT_AUTHOR_EMAIL=identity["email"],
            GIT_AUTHOR_DATE=git(repo, "log", "-1", "--format=%aI", old_sha),
            GIT_COMMITTER_NAME=identity["name"],
            GIT_COMMITTER_EMAIL=identity["email"],
            GIT_COMMITTER_DATE=git(repo, "log", "-1", "--format=%cI", old_sha),
        )
        cmd = ["commit-tree", tree]
        for parent in new_parents:
            cmd += ["-p", parent]
        proc = subprocess.run(
            ["git", *cmd], cwd=repo, input=message, capture_output=True, text=True, env=env
        )
        if proc.returncode != 0:
            sys.stderr.write(proc.stderr)
            raise SystemExit(1)
        rewritten[old_sha] = proc.stdout.strip()

    new_tip = rewritten[old_tip]
    backup = f"refs/backup/pre-normalise-{git(repo, 'rev-parse', '--short', old_tip)}"
    git(repo, "update-ref", backup, old_tip)
    git(repo, "update-ref", f"refs/heads/{args.branch}", new_tip, old_tip)
    print(f"backup ref: {backup}")
    print(f"new tip:    {new_tip}")


if __name__ == "__main__":
    main()
