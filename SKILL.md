---
name: wechat-mp-to-obsidian
description: Use when syncing WeChat Official Account articles into an Obsidian vault through a compatible wechat-article-exporter API.
---

# WeChat MP to Obsidian

Use this skill when the user wants to batch or incrementally archive WeChat Official Account articles
into a local Obsidian vault.

## Core Behavior

- Use a compatible `wechat-article-exporter` API endpoint.
- Read `WECHAT_EXPORTER_AUTH_KEY` from the current environment only.
- Search the official account, resolve the best matching `fakeid`, fetch recent articles, download
  Markdown body content, and write one Obsidian note per article.
- Keep a local `.wechat-mp-sync-state.json` file for deduplication.
- Default to recent incremental sync, not full historical scraping.

## Safety Boundaries

- Do not print or persist auth keys, cookies, `pass_ticket`, or WeChat credentials.
- Stop on frequency control, expired login, empty body, or `429`.
- Default article limit is 20; explicit `--limit` is required for larger syncs, capped at 100.
- Metrics require `--include-metrics`.
- Comments require `--include-comments` and the extra temporary credential environment variables:
  `WECHAT_MP_COMMENT_UIN`, `WECHAT_MP_COMMENT_KEY`, `WECHAT_MP_COMMENT_PASS_TICKET`.

## Commands

```bash
export WECHAT_EXPORTER_BASE_URL="http://127.0.0.1:3000"
export WECHAT_EXPORTER_AUTH_KEY="your-api-key"
export OBSIDIAN_VAULT="/path/to/ObsidianVault"
export OBSIDIAN_TARGET="raw/threads"
```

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

## Output

Files are written as:

```text
<vault>/<target>/wechat-<account>-<published-date>-<title>.md
```

Each note keeps the original source URL in frontmatter and in the article header.
