import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const OUT_CSV = path.join(ROOT, 'docs/seo/title-audit.csv');

function walkHtml(dir, list = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkHtml(full, list);
    else if (entry.name.endsWith('.html') && entry.name !== '404.html') list.push(full);
  }
  return list;
}

function csvEsc(val) {
  return `"${String(val || '').replace(/"/g, '""')}"`;
}

const files = walkHtml(DIST).sort();
const rows = [];
const seenTitles = new Map();
let errors = 0;

for (const file of files) {
  const html = fs.readFileSync(file, 'utf8');
  const rel = path.relative(DIST, file).replace(/\\/g, '/');
  const urlPath = rel === 'index.html' ? '/' : '/' + rel.replace(/index\.html$/, '');

  const title = (html.match(/<title>(.*?)<\/title>/s)?.[1] || '').trim();
  const h1Matches = [...html.matchAll(/<h1[^>]*>(.*?)<\/h1>/gs)];
  const h1 = (h1Matches[0]?.[1] || '').replace(/<[^>]+>/g, '').trim();
  const desc = (html.match(/<meta name="description" content="([^"]*)"/)?.[1] || '').trim();
  const canonical = (html.match(/<link rel="canonical" href="([^"]*)"/)?.[1] || '').trim();
  const ogTitle = (html.match(/<meta property="og:title" content="([^"]*)"/)?.[1] || '').trim();
  const ogImage = (html.match(/<meta property="og:image" content="([^"]*)"/)?.[1] || '').trim();
  const favicon = (html.match(/<link rel="icon"[^>]+href="([^"]*)"/)?.[1] || '').trim();
  const keywords = (html.match(/<meta name="keywords" content="([^"]*)"/)?.[1] || '').split(',')[0] || '';

  const issues = [];
  if (!title) issues.push('missing_title');
  if (seenTitles.has(title)) issues.push(`duplicate_title_with_${seenTitles.get(title)}`);
  else seenTitles.set(title, urlPath);
  if (h1Matches.length !== 1) issues.push(`h1_count=${h1Matches.length}`);
  if (!desc) issues.push('missing_description');
  if (!canonical) issues.push('missing_canonical');
  if (ogTitle !== title) issues.push('og_title_mismatch');
  if (!ogImage) issues.push('missing_og_image');
  if (!favicon) issues.push('missing_favicon');

  const status = issues.length === 0 ? 'PASS' : `FAIL(${issues.join(';')})`;
  if (issues.length > 0) errors++;

  rows.push([
    `https://tizihot.club${urlPath}`,
    title,
    h1,
    desc,
    canonical,
    urlPath === '/' ? '机场推荐' : keywords,
    status
  ]);
}

fs.mkdirSync(path.dirname(OUT_CSV), { recursive: true });
const header = ['URL', 'HTML Title', 'H1', 'Meta Description', 'Canonical', 'Primary Keyword', 'Status'];
const csv = [header.map(csvEsc).join(','), ...rows.map((r) => r.map(csvEsc).join(','))].join('\n');
fs.writeFileSync(OUT_CSV, '\uFEFF' + csv, 'utf8');

console.log(`✅ Audited ${rows.length} pages -> docs/seo/title-audit.csv (Errors: ${errors})`);
if (errors > 0) {
  rows.filter((r) => r[6] !== 'PASS').forEach((r) => console.error('❌', r[0], r[6]));
  process.exit(1);
}
