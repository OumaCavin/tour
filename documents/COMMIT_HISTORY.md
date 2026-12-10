# Commit History

This document records how the repository history was normalised, the rules that
apply to every commit, and how to verify the result.

## Rules applied to every commit

| Rule | Value |
| --- | --- |
| Author | `OumaCavin <cavin.otieno012@gmail.com>` |
| Committer | `OumaCavin <cavin.otieno012@gmail.com>` |
| Message format | `<type>(<scope>): <description>` followed by bullet details |
| Language | English only, in code, comments, documentation and user-facing text |
| Attribution in files | Cavin Otieno |
| Vendor references | None anywhere in the repository |

The author and committer identity is stored in the repository configuration:

```bash
git config user.name  # OumaCavin
git config user.email # cavin.otieno012@gmail.com
```

## What the history looked like before

The history was assembled by an automated publishing workflow. It contained 44
commits on `master` in three distinct shapes:

1. **13 commits with a readable subject** — these described the work, but used
   an emoji prefix and a free-form title rather than the conventional format.
2. **18 commits with a generated subject** — a placeholder followed by a
   numeric identifier, for example `Message 381088887623828 - 1774592887`.
   The body described nothing.
3. **13 commits with a synchronisation subject** — a placeholder naming the
   publishing session, for example `Sync with matrix message 331524642189450`.
   The body described nothing.

A handful of local refs (`refs/original/*` and `refs/tags/msg-*`) still held
the original commits, and the workspace repository pointed at one of them
through a submodule reference.

## What was changed

Every commit on `master` was rebuilt with:

- the author and committer identity listed in the table above, keeping the
  original author and commit dates so the timeline is preserved
- a human-readable message in the `<type>(<scope>): <description>` format with
  bullet details describing what the commit actually changed
- file content scrubbed of legacy vendor attribution strings, with every
  non-English comment and string translated into English

The workspace repository was normalised the same way, and its submodule
reference now points at the rewritten tip of this repository.

Local backup refs were kept for the original tips, so the previous history
stays recoverable:

```bash
git for-each-ref refs/backup
```

## Verification

```bash
# Every commit uses the configured identity
git log --format='%an <%ae>' | sort -u

# Every subject follows the conventional format
git log --format='%s' | grep -vE '^[a-z]+\([a-z-]+\): .+'

# No legacy attribution strings remain anywhere in the tree
grep -r -i -E 'mini.?max' . --exclude-dir=.git

# No non-English characters remain anywhere in the tree
grep -r -P '[\x{4e00}-\x{9fff}\x{3000}-\x{303f}\x{ff00}-\x{ffef}]' . --exclude-dir=.git
```

## Writing future commits

Use the same format every time:

```bash
git add -A
git commit -m "feat(payments): add the booking deposit flow" -m "
- Add the deposit endpoint to the booking API
- Validate the minimum booking value
- Record the deposit against the booking row"
```

The helper in `documents/cleanup-tools/` can re-normalise the identity and the
messages of a branch at any time.
