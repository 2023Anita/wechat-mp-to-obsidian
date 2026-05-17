# Privacy, Copyright, and Platform Boundaries

`wechat-mp-to-obsidian` is a local archiving helper for personal knowledge management. It is not a
content redistribution system.

## What the tool does

- Calls a user-provided `wechat-article-exporter` API endpoint.
- Downloads article content in Markdown format.
- Writes local Markdown files into an Obsidian vault.
- Keeps a local sync state file for deduplication.

## What the tool does not do

- It does not include, fork, or redistribute `wechat-article-exporter`.
- It does not store auth keys, cookies, or comment credentials in notes.
- It does not scrape private content without user login.
- It does not remove copyright notices or claim ownership of source articles.
- It does not encourage reposting or commercial redistribution of fetched articles.

## Recommended usage

- Use it for personal reading, annotation, citation, and research workflows.
- Keep original source URLs in frontmatter.
- Respect the original author's rights and platform terms.
- Avoid high-volume historical scraping; start with recent incremental syncs.

## Comment and metrics mode

Metrics and comments can be more sensitive than public article body content. They are disabled by
default and require explicit flags. Comment export also requires additional WeChat article
credentials, which should be treated as highly sensitive temporary secrets.
