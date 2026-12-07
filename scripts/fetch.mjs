// Robot FilGood : lit Google Actualités pour chaque thème, filtre le négatif,
// et écrit docs/news.json (lu par l'appli). Lancé toutes les heures par GitHub.
import { readFile, writeFile } from 'node:fs/promises';

const ROOT = new URL('..', import.meta.url);
const OUT = new URL('docs/news.json', ROOT);
const cfg = JSON.parse(await readFile(new URL('sources.json', ROOT), 'utf8'));

let prev = { themes: {} };
try { prev = JSON.parse(await readFile(OUT, 'utf8')); } catch { /* premier lancement */ }

const decode = (s) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
  .replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
  .replace(/&amp;/g, '&');
const strip = (s) => decode(decode(s)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const tag = (x, t) => { const m = x.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`)); return m ? m[1] : ''; };
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const BAD = cfg.blacklist.map((w) => new RegExp('(^|[^a-z])' + esc(norm(w))));
const isBad = (text) => { const t = norm(text); return BAD.some((re) => re.test(t)); };
const hash = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36); };

async function fetchTheme(theme) {
  const url = 'https://news.google.com/rss/search?q=' + encodeURIComponent(theme.query + ' when:7d') + '&hl=fr&gl=FR&ceid=FR:fr';
  const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 FilGood' }, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const xml = await res.text();
  const items = xml.match(/<item>[\s\S]*?<\/item>/g) || [];
  const out = [];
  for (const it of items) {
    const source = strip(tag(it, 'source'));
    let title = strip(tag(it, 'title'));
    if (source && title.endsWith(' - ' + source)) title = title.slice(0, -(source.length + 3));
    let summary = strip(tag(it, 'description')).replace(title, '').replace(source, '').trim();
    if (summary.length < 40) summary = '';
    const link = decode(tag(it, 'link')).trim();
    const date = new Date(tag(it, 'pubDate') || Date.now()).toISOString();
    if (!title || !link || isBad(title + ' ' + summary)) continue;
    out.push({ id: hash(link), title, summary, source, link, date });
  }
  return out;
}

const maxAge = Date.now() - cfg.maxAgeDays * 86400000;
const result = { updated: new Date().toISOString(), themes: {} };
for (const theme of cfg.themes) {
  const old = (prev.themes && prev.themes[theme.id]) || [];
  let fresh = [];
  try { fresh = await fetchTheme(theme); console.log(`✔ ${theme.id} : ${fresh.length} news`); }
  catch (e) { console.log(`✘ ${theme.id} : ${e.message}`); }
  const seen = new Set();
  const merged = [...fresh, ...old].filter((n) => {
    const key = norm(n.title);
    if (seen.has(n.id) || seen.has(key) || Date.parse(n.date) < maxAge || isBad(n.title + ' ' + n.summary)) return false;
    seen.add(n.id); seen.add(key); return true;
  });
  merged.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  result.themes[theme.id] = merged.slice(0, cfg.keepPerTheme);
}
await writeFile(OUT, JSON.stringify(result, null, 1));
console.log('news.json écrit.');
