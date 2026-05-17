#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const DEFAULT_BASE_URL = 'http://127.0.0.1:3000';
const DEFAULT_VAULT = path.join(process.env.HOME || process.cwd(), 'Obsidian');
const DEFAULT_TARGET = 'raw/threads';
const DEFAULT_LIMIT = 20;
const HARD_LIMIT = 100;
const PAGE_SIZE = 20;
const STATE_FILE = '.wechat-mp-sync-state.json';

main().catch(error => {
  console.error(`同步失败：${error.message}`);
  process.exitCode = 1;
});

async function main() {
  const options = parseArgs(process.argv.slice(2));

  if (options.help) {
    printHelp();
    return;
  }

  const accountKeywords = collectAccountKeywords(options);

  const baseUrl = trimSlash(options.baseUrl || process.env.WECHAT_EXPORTER_BASE_URL || DEFAULT_BASE_URL);
  const authKey = process.env.WECHAT_EXPORTER_AUTH_KEY;
  const vault = options.vault || process.env.OBSIDIAN_VAULT || DEFAULT_VAULT;
  const target = options.target || process.env.OBSIDIAN_TARGET || DEFAULT_TARGET;
  const targetDir = path.resolve(vault, target);
  const limit = normalizeLimit(options.limit);
  const since = normalizeSince(options.since);
  const commentCredential = getCommentCredential();

  if (options.includeComments && !commentCredential) {
    throw new Error('抓取评论区需要设置 WECHAT_MP_COMMENT_UIN、WECHAT_MP_COMMENT_KEY、WECHAT_MP_COMMENT_PASS_TICKET。');
  }

  if (!authKey) {
    throw new Error('缺少环境变量 WECHAT_EXPORTER_AUTH_KEY。请先在当前 shell 中设置，不要写入文件。');
  }

  await ensureAuthKey(baseUrl, authKey);

  if (options.dryRun) {
    console.log(`dry-run：将检查 ${accountKeywords.length} 个公众号，不写入 Obsidian。`);
  } else {
    await fs.mkdir(targetDir, { recursive: true });
  }

  const statePath = path.join(targetDir, STATE_FILE);
  const state = await loadState(statePath);
  const existingSourceMap = await loadExistingSourceMap(targetDir);
  const totalSummary = createSummary();

  for (const accountKeyword of accountKeywords) {
    const summary = await syncAccount({
      baseUrl,
      authKey,
      targetDir,
      state,
      existingSourceMap,
      accountKeyword,
      limit,
      since,
      commentCredential,
      options,
    });
    mergeSummary(totalSummary, summary);
  }

  if (!options.dryRun) {
    await saveState(statePath, state);
  }

  printSummary(totalSummary);
}

async function syncAccount({
  baseUrl,
  authKey,
  targetDir,
  state,
  existingSourceMap,
  accountKeyword,
  limit,
  since,
  commentCredential,
  options,
}) {
  const account = await findBestAccount(baseUrl, authKey, accountKeyword);
  console.log('');
  console.log(`公众号：${account.name}`);
  console.log(`fakeid：${maskMiddle(account.fakeid)}`);

  const articles = await fetchArticles(baseUrl, authKey, account.fakeid, limit);
  const filtered = articles.filter(article => {
    if (!since) return true;
    const published = article.published || '';
    return published >= since;
  });

  const accountKey = account.fakeid || account.name;
  const accountState = state.accounts[accountKey] || {
    accountName: account.name,
    fakeid: account.fakeid,
    seenUrls: [],
  };
  const seenUrls = new Set([...(accountState.seenUrls || []), ...existingSourceMap.keys()]);

  const summary = createSummary();
  summary.checked = filtered.length;

  for (const article of filtered) {
    if (!article.url) {
      summary.failed += 1;
      summary.failures.push(`${article.title || '(无标题)'}：缺少文章 URL`);
      continue;
    }

    if (seenUrls.has(article.url)) {
      if ((options.includeMetrics || options.includeComments) && options.updateExisting) {
        const existingPath = existingSourceMap.get(article.url);
        if (!existingPath) {
          summary.skipped += 1;
          continue;
        }
        try {
          const enriched = await buildEnrichmentSections({
            baseUrl,
            authKey,
            article,
            account,
            includeMetrics: options.includeMetrics,
            includeComments: options.includeComments,
            commentCredential,
          });
          if (options.dryRun) {
            console.log(`[dry-run][补写] ${existingPath}`);
          } else {
            await updateManagedSections(existingPath, enriched);
            summary.enriched += 1;
            console.log(`[补写] ${existingPath}`);
          }
        } catch (error) {
          summary.failed += 1;
          summary.failures.push(`${article.title || article.url}：补写互动/评论失败：${error.message}`);
          if (isStopError(error)) break;
        }
      } else {
        summary.skipped += 1;
      }
      continue;
    }

    try {
      const markdown = await downloadMarkdown(baseUrl, authKey, article.url);
      if (!markdown.trim()) {
        throw new Error('正文为空');
      }

      const fileName = buildFileName(account.name, article);
      const filePath = path.join(targetDir, fileName);
      const enrichment = await buildEnrichmentSections({
        baseUrl,
        authKey,
        article,
        account,
        includeMetrics: options.includeMetrics,
        includeComments: options.includeComments,
        commentCredential,
      });
      const output = buildObsidianNote({
        article,
        accountName: account.name,
        markdown,
        syncedAt: formatShanghaiDateTime(new Date()),
        enrichment,
      });

      if (options.dryRun) {
        console.log(`[dry-run] ${fileName}`);
      } else {
        await writeFileNoOverwrite(filePath, output);
        seenUrls.add(article.url);
        existingSourceMap.set(article.url, filePath);
        accountState.seenUrls = [...new Set([...(accountState.seenUrls || []), article.url])];
        accountState.lastPublishedAt = maxString(accountState.lastPublishedAt, article.published);
        summary.written += 1;
        console.log(`[写入] ${filePath}`);
      }
    } catch (error) {
      summary.failed += 1;
      summary.failures.push(`${article.title || article.url}：${error.message}`);
      if (isStopError(error)) {
        break;
      }
    }
  }

  if (!options.dryRun) {
    accountState.accountName = account.name;
    accountState.fakeid = account.fakeid;
    accountState.lastSyncedAt = formatShanghaiDateTime(new Date());
    state.accounts[accountKey] = accountState;
  }

  return summary;
}

function parseArgs(args) {
  const options = {};

  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    switch (arg) {
      case '--account':
      case '-a':
        options.account = args[++i];
        break;
      case '--accounts':
        options.accounts = args[++i];
        break;
      case '--limit':
      case '-n':
        options.limit = args[++i];
        break;
      case '--since':
        options.since = args[++i];
        break;
      case '--base-url':
        options.baseUrl = args[++i];
        break;
      case '--vault':
        options.vault = args[++i];
        break;
      case '--target':
        options.target = args[++i];
        break;
      case '--dry-run':
        options.dryRun = true;
        break;
      case '--include-metrics':
        options.includeMetrics = true;
        break;
      case '--include-comments':
        options.includeComments = true;
        options.includeMetrics = true;
        break;
      case '--update-existing':
        options.updateExisting = true;
        break;
      case '--help':
      case '-h':
        options.help = true;
        break;
      default:
        throw new Error(`未知参数：${arg}`);
    }
  }

  return options;
}

function printHelp() {
  console.log(`
用法：
  node sync-wechat-mp.mjs --account "公众号名称" [--limit 20] [--since YYYY-MM-DD] [--include-metrics] [--include-comments] [--update-existing] [--dry-run]
  node sync-wechat-mp.mjs --accounts "公众号A,公众号B" [--limit 20]

环境变量：
  WECHAT_EXPORTER_BASE_URL  默认 http://127.0.0.1:3000
  WECHAT_EXPORTER_AUTH_KEY  必填，只从环境变量读取
  OBSIDIAN_VAULT            默认 ~/Obsidian
  OBSIDIAN_TARGET           默认 raw/threads

评论区额外环境变量：
  WECHAT_MP_COMMENT_UIN
  WECHAT_MP_COMMENT_KEY
  WECHAT_MP_COMMENT_PASS_TICKET
`);
}

function collectAccountKeywords(options) {
  const values = [];
  if (options.account) values.push(options.account);
  if (options.accounts) {
    values.push(...String(options.accounts).split(','));
  }

  const keywords = [...new Set(values.map(item => item.trim()).filter(Boolean))];
  if (keywords.length === 0) {
    throw new Error('缺少必填参数：--account "公众号名称" 或 --accounts "公众号A,公众号B"');
  }
  return keywords;
}

function createSummary() {
  return {
    checked: 0,
    written: 0,
    enriched: 0,
    skipped: 0,
    failed: 0,
    failures: [],
  };
}

function mergeSummary(total, next) {
  total.checked += next.checked;
  total.written += next.written;
  total.enriched += next.enriched;
  total.skipped += next.skipped;
  total.failed += next.failed;
  total.failures.push(...next.failures);
}

function printSummary(summary) {
  console.log('');
  console.log('同步摘要');
  console.log(`checked: ${summary.checked}`);
  console.log(`written: ${summary.written}`);
  console.log(`enriched: ${summary.enriched}`);
  console.log(`skipped: ${summary.skipped}`);
  console.log(`failed: ${summary.failed}`);

  if (summary.failures.length > 0) {
    console.log('');
    console.log('失败列表');
    for (const failure of summary.failures) {
      console.log(`- ${failure}`);
    }
  }
}

function normalizeLimit(value) {
  if (value === undefined) return DEFAULT_LIMIT;
  const limit = Number.parseInt(value, 10);
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error('--limit 必须是正整数');
  }
  if (limit > HARD_LIMIT) {
    throw new Error(`--limit 上限是 ${HARD_LIMIT}，避免触发微信频控`);
  }
  return limit;
}

function normalizeSince(value) {
  if (!value) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error('--since 格式必须是 YYYY-MM-DD');
  }
  return value;
}

async function ensureAuthKey(baseUrl, authKey) {
  const data = await requestJson(`${baseUrl}/api/public/v1/authkey`, authKey);
  const code = data?.code ?? data?.base_resp?.ret ?? data?.baseResp?.ret;

  if (code === -1 || data?.valid === false) {
    throw new Error('auth key 已失效，请重新扫码登录 wechat-article-exporter');
  }
}

async function findBestAccount(baseUrl, authKey, keyword) {
  const url = new URL(`${baseUrl}/api/public/v1/account`);
  url.searchParams.set('keyword', keyword);
  url.searchParams.set('size', '5');

  const data = await requestJson(url, authKey);
  stopOnApiError(data, '搜索公众号失败');

  const accounts = normalizeAccounts(data);
  if (accounts.length === 0) {
    throw new Error(`没有搜索到公众号：${keyword}`);
  }

  return accounts.find(item => item.name === keyword)
    || accounts.find(item => item.name.includes(keyword) || keyword.includes(item.name))
    || accounts[0];
}

async function fetchArticles(baseUrl, authKey, fakeid, limit) {
  const articles = [];

  for (let begin = 0; begin < limit; begin += PAGE_SIZE) {
    const size = Math.min(PAGE_SIZE, limit - begin);
    const url = new URL(`${baseUrl}/api/public/v1/article`);
    url.searchParams.set('fakeid', fakeid);
    url.searchParams.set('begin', String(begin));
    url.searchParams.set('size', String(size));

    const data = await requestJson(url, authKey);
    stopOnApiError(data, '获取文章列表失败');

    const pageArticles = normalizeArticles(data);
    if (pageArticles.length === 0) break;
    articles.push(...pageArticles);
    if (pageArticles.length < size) break;
  }

  return articles.slice(0, limit);
}

async function downloadMarkdown(baseUrl, authKey, articleUrl) {
  const url = new URL(`${baseUrl}/api/public/v1/download`);
  url.searchParams.set('url', articleUrl);
  url.searchParams.set('format', 'markdown');

  const response = await fetch(url, {
    headers: {
      'X-Auth-Key': authKey,
    },
  });

  if (response.status === 429) {
    throw new StopSyncError('下载正文触发 429 频控，已停止当前同步');
  }

  if (!response.ok) {
    throw new Error(`下载正文失败：HTTP ${response.status}`);
  }

  const text = await response.text();
  if (looksLikeJsonError(text)) {
    const data = JSON.parse(text);
    stopOnApiError(data, '下载正文失败');
  }
  return text;
}

async function downloadArticleJson(baseUrl, authKey, articleUrl) {
  const url = new URL(`${baseUrl}/api/public/v1/download`);
  url.searchParams.set('url', articleUrl);
  url.searchParams.set('format', 'json');

  const data = await requestJson(url, authKey);
  stopOnApiError(data, '获取文章 JSON 失败');
  return data;
}

async function fetchComments(baseUrl, articleInfo, commentCredential) {
  const url = new URL(`${baseUrl}/api/web/misc/comment`);
  url.searchParams.set('__biz', articleInfo.biz);
  url.searchParams.set('comment_id', articleInfo.commentId);
  url.searchParams.set('uin', commentCredential.uin);
  url.searchParams.set('key', commentCredential.key);
  url.searchParams.set('pass_ticket', commentCredential.passTicket);

  const response = await fetch(url);
  if (response.status === 429) {
    throw new StopSyncError('评论区接口返回 429，可能触发频控，已停止当前同步');
  }
  if (!response.ok) {
    throw new Error(`评论区请求失败：HTTP ${response.status}`);
  }

  const data = await response.json();
  stopOnApiError(data, '获取评论区失败');
  return data;
}

async function buildEnrichmentSections({
  baseUrl,
  authKey,
  article,
  account,
  includeMetrics,
  includeComments,
  commentCredential,
}) {
  if (!includeMetrics && !includeComments) {
    return '';
  }

  let articleJson = null;
  try {
    articleJson = await downloadArticleJson(baseUrl, authKey, article.url);
  } catch (error) {
    if (isStopError(error)) throw error;
    const sections = [];
    if (includeMetrics) {
      sections.push(renderUnavailableSection('wechat-mp-metrics', '互动数据', `获取文章 JSON 失败，未能解析互动量：${error.message}`));
    }
    if (includeComments) {
      sections.push(renderUnavailableSection('wechat-mp-comments', '评论区精选', `获取文章 JSON 失败，未能解析 comment_id：${error.message}`));
    }
    return sections.join('\n\n');
  }

  const articleInfo = extractArticleInfo(articleJson, article, account);
  const sections = [];

  if (includeMetrics) {
    sections.push(renderMetricsSection(articleInfo.metrics));
  }

  if (includeComments) {
    if (!articleInfo.commentId) {
      sections.push(renderUnavailableSection('wechat-mp-comments', '评论区', '文章 JSON 中没有 comment_id，可能是文章未开放留言或导出端未解析到评论 ID。'));
    } else {
      try {
        const comments = await fetchComments(baseUrl, articleInfo, commentCredential);
        sections.push(renderCommentsSection(comments));
      } catch (error) {
        if (isStopError(error)) throw error;
        sections.push(renderUnavailableSection('wechat-mp-comments', '评论区精选', `评论区抓取失败：${error.message}`));
      }
    }
  }

  return sections.filter(Boolean).join('\n\n');
}

async function requestJson(url, authKey) {
  const response = await fetch(url, {
    headers: {
      'X-Auth-Key': authKey,
      Accept: 'application/json',
    },
  });

  if (response.status === 429) {
    throw new StopSyncError('接口返回 429，可能触发频控，已停止当前同步');
  }

  if (!response.ok) {
    throw new Error(`接口请求失败：HTTP ${response.status}`);
  }

  return response.json();
}

function stopOnApiError(data, fallbackMessage) {
  const ret = data?.base_resp?.ret ?? data?.baseResp?.ret ?? data?.code;
  const message = data?.base_resp?.err_msg ?? data?.baseResp?.errMsg ?? data?.message ?? fallbackMessage;

  if (ret === 0 || ret === undefined) return;
  if (ret === 200013 || String(message).includes('freq control')) {
    throw new StopSyncError(`${fallbackMessage}：微信频控 ${ret} ${message}`);
  }
  if (ret === -1 && String(message).includes('认证')) {
    throw new StopSyncError(`${fallbackMessage}：${message}`);
  }
  throw new Error(`${fallbackMessage}：${ret} ${message}`);
}

function normalizeAccounts(data) {
  const raw = data?.list || data?.accounts || data?.data?.list || data?.data || data?.items || [];
  return asArray(raw)
    .map(item => ({
      fakeid: item.fakeid || item.fakeId || item.fake_id,
      name: item.nickname || item.nick_name || item.name || item.alias || item.username || '',
    }))
    .filter(item => item.fakeid && item.name);
}

function normalizeArticles(data) {
  const raw = data?.articles || data?.list || data?.data?.articles || data?.data?.list || [];
  return asArray(raw)
    .map(item => {
      const title = cleanText(decodeHtmlEntities(item.title || item.appmsg_title || item.name || ''));
      const url = decodeHtmlEntities(item.link || item.content_url || item.url || item.appmsg_url || '');
      const timestamp = item.create_time || item.update_time || item.publish_time || item.publishTime;
      return {
        title: title || '未命名文章',
        url,
        author: cleanText(item.author || item.author_name || ''),
        digest: cleanText(item.digest || item.summary || ''),
        published: normalizePublishedDate(timestamp),
      };
    })
    .filter(item => item.url);
}

function buildObsidianNote({ article, accountName, markdown, syncedAt, enrichment = '' }) {
  const title = article.title || '未命名文章';
  const published = article.published || '';

  return `---
source_url: "${yamlEscape(article.url)}"
source_platform: wechat_mp
author: "${yamlEscape(accountName)}"
published: "${yamlEscape(published)}"
type: threads
topics: []
tags:
  - wechat
  - 公众号
sync_source: wechat-article-exporter
synced_at: "${yamlEscape(syncedAt)}"
---

# ${title}

> 来源：${accountName}
> 原文：${article.url}
> 发布时间：${published || '未知'}

${markdown.trim()}
${enrichment ? `\n\n${enrichment}` : ''}
`;
}

function extractArticleInfo(articleJson, article, account) {
  const cgiData = articleJson?.cgiData || articleJson?.data || articleJson || {};
  const barData = cgiData?.user_info?.appmsg_bar_data || cgiData?.appmsg_bar_data || cgiData?.user_info || {};

  return {
    biz: cgiData.__biz || cgiData.biz || cgiData.bizuin || account.fakeid,
    commentId: String(cgiData.comment_id || cgiData.commentId || cgiData.commentid || '').trim(),
    appmsgid: cgiData.appmsgid || cgiData.appmsg_id || article.appmsgid || '',
    itemidx: cgiData.itemidx || cgiData.idx || article.itemidx || '',
    metrics: {
      readNum: numberOrNull(barData.read_num ?? barData.readNum),
      oldLikeNum: numberOrNull(barData.old_like_count ?? barData.oldLikeNum),
      shareNum: numberOrNull(barData.share_count ?? barData.shareNum),
      likeNum: numberOrNull(barData.like_count ?? barData.likeNum),
      commentNum: numberOrNull(barData.comment_count ?? barData.commentNum),
    },
  };
}

function renderMetricsSection(metrics) {
  const labels = [
    ['阅读量', metrics.readNum],
    ['点赞', metrics.oldLikeNum],
    ['分享', metrics.shareNum],
    ['喜欢/在看', metrics.likeNum],
    ['留言数', metrics.commentNum],
  ];
  const hasAny = labels.some(([, value]) => value !== null);
  const lines = hasAny
    ? labels.map(([label, value]) => `| ${label} | ${value ?? '未获取'} |`)
    : ['| 状态 | 未从文章 JSON 中解析到互动量。 |'];

  return wrapManagedSection(
    'wechat-mp-metrics',
    [
      '## 互动数据',
      '',
      '| 指标 | 数值 |',
      '| --- | ---: |',
      ...lines,
      '',
      `> 抓取时间：${formatShanghaiDateTime(new Date())}`,
    ].join('\n')
  );
}

function renderCommentsSection(commentResponse) {
  const comments = asArray(commentResponse?.elected_comment);
  const total = commentResponse?.elected_comment_total_cnt ?? comments.length;
  const body = [
    '## 评论区精选',
    '',
    `> 已获取精选留言 ${comments.length} 条；接口返回精选留言总数 ${total ?? '未知'}。`,
    '',
  ];

  if (comments.length === 0) {
    body.push('暂无可导出的精选留言，可能是文章未开放留言、没有精选留言，或当前 credential 无法访问。');
  } else {
    comments.forEach((comment, index) => {
      body.push(`### ${index + 1}. ${cleanText(comment.nick_name || '匿名用户')}`);
      body.push('');
      body.push(`- 时间：${normalizePublishedDate(comment.create_time) || '未知'}`);
      body.push(`- 点赞：${comment.like_num ?? 0}`);
      body.push(`- IP 属地：${comment.ip_wording?.province_name || comment.ip_wording?.country_name || '未知'}`);
      body.push('');
      body.push(cleanText(comment.content || ''));
      const replies = asArray(comment.reply_new?.reply_list);
      if (replies.length > 0) {
        body.push('');
        body.push('回复：');
        replies.forEach(reply => {
          body.push(`- ${cleanText(reply.nick_name || '匿名用户')}：${cleanText(reply.content || '')}`);
        });
      }
      body.push('');
    });
  }

  body.push(`> 抓取时间：${formatShanghaiDateTime(new Date())}`);
  return wrapManagedSection('wechat-mp-comments', body.join('\n'));
}

function renderUnavailableSection(marker, title, reason) {
  return wrapManagedSection(
    marker,
    [`## ${title}`, '', reason, '', `> 抓取时间：${formatShanghaiDateTime(new Date())}`].join('\n')
  );
}

function wrapManagedSection(name, content) {
  return `<!-- BEGIN ${name} -->\n${content.trim()}\n<!-- END ${name} -->`;
}

async function updateManagedSections(filePath, enrichment) {
  if (!enrichment.trim()) return;
  let content = await fs.readFile(filePath, 'utf8');
  for (const section of splitManagedSections(enrichment)) {
    const pattern = new RegExp(`\\n?<!-- BEGIN ${escapeRegExp(section.name)} -->[\\s\\S]*?<!-- END ${escapeRegExp(section.name)} -->`, 'm');
    if (pattern.test(content)) {
      content = content.replace(pattern, `\n\n${section.content}`);
    } else {
      content = `${content.trim()}\n\n${section.content}\n`;
    }
  }
  await fs.writeFile(filePath, content, 'utf8');
}

function splitManagedSections(enrichment) {
  const pattern = /<!-- BEGIN ([a-z0-9-]+) -->[\s\S]*?<!-- END \1 -->/g;
  const sections = [];
  for (const match of enrichment.matchAll(pattern)) {
    sections.push({ name: match[1], content: match[0] });
  }
  return sections;
}

function buildFileName(accountName, article) {
  const published = article.published || 'unknown-date';
  const name = slugify(accountName).slice(0, 40) || 'unknown-account';
  const title = slugify(article.title).slice(0, 80) || 'untitled';
  return uniqueSafeName(`wechat-${name}-${published}-${title}.md`);
}

async function writeFileNoOverwrite(filePath, content) {
  try {
    await fs.writeFile(filePath, content, { flag: 'wx', mode: 0o644 });
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const parsed = path.parse(filePath);
    for (let index = 2; index < 100; index += 1) {
      const candidate = path.join(parsed.dir, `${parsed.name}-${index}${parsed.ext}`);
      try {
        await fs.writeFile(candidate, content, { flag: 'wx', mode: 0o644 });
        return;
      } catch (candidateError) {
        if (candidateError.code !== 'EEXIST') throw candidateError;
      }
    }
    throw new Error(`文件名重复过多：${filePath}`);
  }
}

async function loadExistingSourceMap(targetDir) {
  const urls = new Map();
  let entries = [];
  try {
    entries = await fs.readdir(targetDir, { withFileTypes: true });
  } catch (error) {
    if (error.code === 'ENOENT') return urls;
    throw error;
  }

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    const filePath = path.join(targetDir, entry.name);
    const content = await fs.readFile(filePath, 'utf8');
    const match = content.match(/^source_url:\s*["']?(.+?)["']?\s*$/m);
    if (match?.[1]) urls.set(match[1], filePath);
  }

  return urls;
}

async function loadState(statePath) {
  try {
    const content = await fs.readFile(statePath, 'utf8');
    const parsed = JSON.parse(content);
    return {
      version: 1,
      accounts: parsed.accounts || {},
    };
  } catch (error) {
    if (error.code === 'ENOENT') {
      return { version: 1, accounts: {} };
    }
    throw error;
  }
}

async function saveState(statePath, state) {
  const safeState = JSON.stringify(state, null, 2);
  await fs.writeFile(statePath, `${safeState}\n`, { mode: 0o600 });
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function numberOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function cleanText(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function decodeHtmlEntities(value) {
  return String(value || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function normalizePublishedDate(value) {
  if (!value) return '';
  const numeric = Number(value);
  const date = Number.isFinite(numeric)
    ? new Date(numeric > 10_000_000_000 ? numeric : numeric * 1000)
    : new Date(value);

  if (Number.isNaN(date.getTime())) return '';
  return formatShanghaiDate(date);
}

function formatShanghaiDate(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  return `${part(parts, 'year')}-${part(parts, 'month')}-${part(parts, 'day')}`;
}

function formatShanghaiDateTime(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    hourCycle: 'h23',
  }).formatToParts(date);
  return `${part(parts, 'year')}-${part(parts, 'month')}-${part(parts, 'day')}T${part(parts, 'hour')}:${part(parts, 'minute')}:${part(parts, 'second')}+08:00`;
}

function part(parts, type) {
  return parts.find(item => item.type === type)?.value || '00';
}

function yamlEscape(value) {
  return String(value || '').replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function slugify(value) {
  return String(value || '')
    .normalize('NFKC')
    .replace(/[\\/:*?"<>|#\[\]\n\r\t]/g, ' ')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
}

function uniqueSafeName(value) {
  return value.replace(/[. ]+$/g, '') || 'wechat-article.md';
}

function trimSlash(value) {
  return String(value).replace(/\/+$/g, '');
}

function maxString(left, right) {
  if (!left) return right || '';
  if (!right) return left;
  return left > right ? left : right;
}

function getCommentCredential() {
  const uin = process.env.WECHAT_MP_COMMENT_UIN;
  const key = process.env.WECHAT_MP_COMMENT_KEY;
  const passTicket = process.env.WECHAT_MP_COMMENT_PASS_TICKET;
  if (!uin && !key && !passTicket) return null;
  if (!uin || !key || !passTicket) {
    throw new Error('评论区 credential 不完整：需要同时设置 WECHAT_MP_COMMENT_UIN、WECHAT_MP_COMMENT_KEY、WECHAT_MP_COMMENT_PASS_TICKET。');
  }
  return { uin, key, passTicket };
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function looksLikeJsonError(text) {
  const trimmed = text.trim();
  return trimmed.startsWith('{') && trimmed.endsWith('}') && /base_resp|baseResp|err_msg|message/.test(trimmed);
}

function maskMiddle(value) {
  const text = String(value || '');
  if (text.length <= 8) return '****';
  return `${text.slice(0, 4)}...${text.slice(-4)}`;
}

function isStopError(error) {
  return error instanceof StopSyncError;
}

class StopSyncError extends Error {}
