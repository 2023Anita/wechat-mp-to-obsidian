# Security Policy

## Secret Handling

This project intentionally reads credentials only from environment variables:

- `WECHAT_EXPORTER_AUTH_KEY`
- `WECHAT_MP_COMMENT_UIN`
- `WECHAT_MP_COMMENT_KEY`
- `WECHAT_MP_COMMENT_PASS_TICKET`

Do not commit these values. Do not paste them into issues, screenshots, Markdown notes, examples, or
logs.

## Supported Use

The intended use is personal knowledge archiving into a local Obsidian vault. The tool does not try
to bypass platform limits, login requirements, rate limits, copyright, paywalls, or access controls.

If an API returns frequency control, expired login, empty body, or `429`, the sync should stop or
skip safely instead of retrying aggressively.

## Reporting

If you find a secret leak path or unsafe behavior, please open a private security advisory when the
repository is hosted on GitHub, or contact the maintainer directly.
