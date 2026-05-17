<p align="center">
  <img src="assets/images/hero.png" alt="wechat-mp-to-obsidian hero" width="100%">
</p>

<h1 align="center">wechat-mp-to-obsidian</h1>

<p align="center">
  A focused Codex skill and Node.js CLI for syncing WeChat Official Account articles into an Obsidian vault.
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#privacy-and-compliance">Privacy</a> ·
  <a href="#acknowledgements">Acknowledgements</a>
</p>

<p align="center">
  <img alt="Node.js >=20" src="https://img.shields.io/badge/Node.js-%3E%3D20-34d399?style=flat-square">
  <img alt="GitHub Actions check" src="https://img.shields.io/badge/CI-node%20check-22d3ee?style=flat-square">
  <img alt="Obsidian Markdown" src="https://img.shields.io/badge/Output-Obsidian%20Markdown-8b5cf6?style=flat-square">
  <img alt="License MIT" src="https://img.shields.io/badge/License-MIT-60a5fa?style=flat-square">
</p>

## Why

WeChat Official Account articles often contain durable research notes, technical essays, and creator
threads that deserve a searchable personal archive. This project turns a compatible
`wechat-article-exporter` API into clean Obsidian Markdown notes with stable frontmatter, deduped
sync state, and conservative safety limits.

It is intentionally small:

- No browser extension.
- No database.
- No credential files.
- No full historical scraping by default.
- No redistribution workflow.

## Preview

| Sync pipeline | Obsidian output |
| --- | --- |
| ![Sync pipeline](assets/screenshots/sync-pipeline.png) | ![Obsidian output](assets/screenshots/obsidian-output.png) |

| CLI run | Privacy boundary |
| --- | --- |
| ![CLI run](assets/screenshots/cli-run.png) | ![Privacy boundary](assets/screenshots/privacy-boundary.png) |

## Quick Start

Install or clone this repository, then point it at a compatible
[`wechat-article-exporter`](https://github.com/wechat-article/wechat-article-exporter) instance.

```bash
export WECHAT_EXPORTER_BASE_URL="http://127.0.0.1:3000"
export WECHAT_EXPORTER_AUTH_KEY="your-api-key"
export OBSIDIAN_VAULT="/path/to/your/ObsidianVault"
export OBSIDIAN_TARGET="raw/threads"
```

Sync one official account:

```bash
node scripts/sync-wechat-mp.mjs --account "宝玉AI" --limit 10
```

Sync several accounts in one run:

```bash
node scripts/sync-wechat-mp.mjs --accounts "宝玉AI,数字生命卡兹克" --limit 10
```

Preview without writing files:

```bash
node scripts/sync-wechat-mp.mjs --account "宝玉AI" --limit 3 --dry-run
```

## Output Format

Each article becomes one Markdown file:

```text
<vault>/<target>/wechat-<account>-<published-date>-<title>.md
```

Frontmatter:

```yaml
---
source_url: "https://mp.weixin.qq.com/s/example"
source_platform: wechat_mp
author: "Example Account"
published: "2026-05-17"
type: threads
topics: []
tags:
  - wechat
  - 公众号
sync_source: wechat-article-exporter
synced_at: "2026-05-17T16:35:38+08:00"
---
```

## How It Works

```mermaid
flowchart LR
  user["User"] --> cli["wechat-mp-to-obsidian CLI"]
  cli --> exporter["wechat-article-exporter API"]
  exporter --> account["Search account"]
  exporter --> articles["Fetch recent articles"]
  exporter --> markdown["Download Markdown"]
  cli --> dedupe["Local dedupe state"]
  cli --> vault["Obsidian vault"]
```

The wrapper calls the API exposed by `wechat-article-exporter`, then writes local Markdown notes.
It does not include or modify the upstream project.

## Metrics and Comments

Body sync is the default. Interaction metrics and comments are opt-in.

```bash
node scripts/sync-wechat-mp.mjs --account "公众号名称" --limit 10 --include-metrics --update-existing
```

Comments require extra temporary credentials:

```bash
export WECHAT_MP_COMMENT_UIN="..."
export WECHAT_MP_COMMENT_KEY="..."
export WECHAT_MP_COMMENT_PASS_TICKET="..."
node scripts/sync-wechat-mp.mjs --account "公众号名称" --limit 10 --include-comments --update-existing
```

These values are never written to Markdown, state files, examples, or logs.

## Privacy and Compliance

This project is for personal knowledge archiving. It does not bypass access controls, remove
copyright, or encourage reposting articles. Keep original URLs, respect platform terms, and avoid
high-volume scraping.

See [Privacy, Copyright, and Platform Boundaries](docs/privacy-and-compliance.md).

## Public Site or Private Deployment

Use a public hosted exporter only for small tests. For repeated workflows, private deployment is
recommended so you control runtime, logs, and data locality.

See [Public Site vs Private Deployment](docs/public-vs-private-exporter.md).

## Validation

```bash
npm run check
node scripts/sync-wechat-mp.mjs --help
```

After a real sync, scan your vault for accidental secret leakage:

```bash
rg "WECHAT_EXPORTER_AUTH_KEY|auth-key|X-Auth-Key|pass_ticket|cookie|Credential|WECHAT_MP_COMMENT" "/path/to/your/ObsidianVault"
```

## Acknowledgements

This project depends on the API surface provided by
[wechat-article/wechat-article-exporter](https://github.com/wechat-article/wechat-article-exporter).

Thank you to the upstream maintainers. This repository is an independent wrapper and does not copy,
vendor, or redistribute the upstream project.

## License

MIT. See [LICENSE](LICENSE).
