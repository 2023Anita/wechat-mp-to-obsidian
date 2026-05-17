# Script Reference

## Environment

```bash
export WECHAT_EXPORTER_BASE_URL="http://127.0.0.1:3000"
export WECHAT_EXPORTER_AUTH_KEY="your-api-key"
export OBSIDIAN_VAULT="/path/to/your/ObsidianVault"
export OBSIDIAN_TARGET="raw/threads"
```

`WECHAT_EXPORTER_AUTH_KEY` must stay in the current shell environment. Do not write it to Markdown,
logs, screenshots, examples, or git-tracked files.

## Commands

Single account:

```bash
node scripts/sync-wechat-mp.mjs --account "公众号名称" --limit 10
```

Multiple accounts:

```bash
node scripts/sync-wechat-mp.mjs --accounts "公众号A,公众号B" --limit 10
```

Dry run:

```bash
node scripts/sync-wechat-mp.mjs --account "公众号名称" --limit 3 --dry-run
```

Metrics:

```bash
node scripts/sync-wechat-mp.mjs --account "公众号名称" --limit 10 --include-metrics --update-existing
```

Comments:

```bash
export WECHAT_MP_COMMENT_UIN="..."
export WECHAT_MP_COMMENT_KEY="..."
export WECHAT_MP_COMMENT_PASS_TICKET="..."
node scripts/sync-wechat-mp.mjs --account "公众号名称" --limit 10 --include-comments --update-existing
```

## Options

- `--account`, `-a`: one official account keyword.
- `--accounts`: comma-separated account keywords for small batch syncs.
- `--limit`, `-n`: maximum articles per account. Default is 20, hard cap is 100.
- `--since`: only process articles published on or after `YYYY-MM-DD`.
- `--base-url`: override `WECHAT_EXPORTER_BASE_URL`.
- `--vault`: override `OBSIDIAN_VAULT`.
- `--target`: override `OBSIDIAN_TARGET`.
- `--dry-run`: preview without writing notes or state.
- `--include-metrics`: append or update a managed metrics section.
- `--include-comments`: append or update a managed selected-comments section. Implies metrics.
- `--update-existing`: enrich already synced notes.

## State

The state file is written under the target directory:

```text
<vault>/<target>/.wechat-mp-sync-state.json
```

It stores source URLs, account names, masked sync metadata, and timestamps. It does not store auth
keys, cookies, or comment credentials.
