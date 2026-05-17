# GitHub Release Checklist

Use this before publishing a public repository.

- [ ] `npm run check` passes.
- [ ] `node scripts/sync-wechat-mp.mjs --help` works.
- [ ] README images render locally.
- [ ] No real auth key, cookie, `pass_ticket`, or token appears in the repo.
- [ ] README thanks `wechat-article-exporter` and links to the upstream repository.
- [ ] Docs clearly say this is an independent wrapper, not a fork or redistribution.
- [ ] The repository is published as a draft or initial `v0.1.0` release only after review.

Suggested repo settings:

- Visibility: public, if the user explicitly confirms.
- License: MIT.
- Topics: `obsidian`, `wechat`, `markdown`, `knowledge-management`, `codex-skill`.

Suggested first commit:

```text
Prepare GitHub-ready WeChat MP Obsidian sync skill
```
