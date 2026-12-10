# Cleanup Tools

Helper scripts used to keep the repository history compliant.

## `normalize_history.py`

Rebuilds every commit on a branch so that it carries a single author and
committer identity and a human-readable commit message.

```bash
# Normalise the identity only, keeping the existing messages
python3 documents/cleanup-tools/normalize_history.py --repo . --branch master --identity-only

# Normalise the identity and apply a new set of messages
python3 documents/cleanup-tools/normalize_history.py \
    --repo . \
    --branch master \
    --messages documents/cleanup-tools/messages.json
```

The message mapping file is a JSON object where each key is the current commit
subject and each value is the replacement message:

```json
{
  "Old subject": "type(scope): new description\n\n- first detail\n- second detail"
}
```

A backup ref is written before the branch moves, so the original history stays
recoverable with `git update-ref refs/heads/master <backup-sha>`.

## Commit message convention

Every commit follows the human-readable format:

```
<type>(<scope>): <description>

- detail of the change
- additional context when needed
```

Common types are `feat`, `fix`, `docs`, `refactor`, `chore`, `build`, `test`
and `ci`. The scope names the area of the codebase the change applies to.
