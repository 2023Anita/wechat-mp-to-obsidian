# Public Site vs Private Deployment

This wrapper can point at either a public `wechat-article-exporter` instance or your own private
deployment, as long as the compatible public API is available.

## Public site

Good for quick tests and small personal sync jobs.

Tradeoffs:

- You depend on a third-party hosted service.
- Availability, pricing, limits, and login behavior may change.
- You should avoid large batch jobs.

## Private deployment

Recommended for repeat use.

Tradeoffs:

- Requires local or server setup.
- You control runtime, logs, data locality, and upgrade timing.
- Better for predictable Obsidian workflows and lower privacy risk.

## Default recommendation

Use the public site only to validate the workflow. For ongoing use, deploy
`wechat-article-exporter` privately and point `WECHAT_EXPORTER_BASE_URL` to your own endpoint.
