# Contributing

Thanks for helping improve `wechat-mp-to-obsidian`.

## Principles

- Keep the wrapper small and focused.
- Prefer incremental sync and explicit limits.
- Never add code paths that persist secrets.
- Do not vendor or copy upstream `wechat-article-exporter` code.
- Respect copyright, access controls, and platform limits.

## Local Checks

```bash
npm run check
node scripts/sync-wechat-mp.mjs --help
```

Before submitting screenshots or examples, scan for secrets:

```bash
rg "WECHAT_EXPORTER_AUTH_KEY|auth-key|X-Auth-Key|pass_ticket|cookie|Credential|WECHAT_MP_COMMENT" .
```

Placeholders are fine. Real credentials are not.
