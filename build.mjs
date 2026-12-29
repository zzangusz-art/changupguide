// 정적 빌더: src/data/*.json + content/posts → dist/
// env: SITE_URL (canonical 기준), SITE_BASE (하위 경로, 예 /changupguide), NOINDEX=1 (미리보기), API_URL (관리자·통화알림 API)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { SITE, CATEGORIES, THEMES, BUDGETS, SIDO_ORDER, KEYWORD_PAGES, FAQ, PRICE_NOTICE } from './src/data.mjs';
import { indexEntry, canon, BRAND_LIST, isoDate, makeDesc, mixOrder } from './src/lib/text.mjs';
import { abs, u, FLAGS } from './src/lib/html.mjs';
import { homePage } from './src/pages/home.mjs';
import { photoFirst, themeItems } from './src/lib/picks.mjs';
import { listingPage } from './src/pages/listing.mjs';
import { hubPages } from './src/pages/hubs.mjs';
import { costPages } from './src/pages/costs.mjs';
import { guidePages } from './src/pages/guide.mjs';
import { BRAND_COSTS } from './src/data/brand-costs.mjs';
import { miscPages } from './src/pages/misc.mjs';
import { blogPages, loadPosts } from './src/pages/blog.mjs';

const t0 = Date.now();
// 새 사이트는 dist.building 에 만든 뒤 완성되면 dist 와 한 번에 교체 — 만드는 동안에도 운영 사이트가 비지 않음(빈 dist 로 서버가 꺼지던 문제)
const FINAL_DIST = path.resolve('dist');
const DIST = path.resolve('dist.building');
const read = p => JSON.parse(fs.readFileSync(p, 'utf-8'));
// 운영 서버는 DB 내용을 CU_DATA_DIR(볼륨 안)로 내보낸 뒤 빌드 — 저장소의 src/data 는 초기값·예시용
const DATA = process.env.CU_DATA_DIR || 'src/data'; const dp = f => path.join(DATA, f);
// 관리자 "설정 → 사이트 정보"에서 바꾼 대표번호·이메일·상담시간 (src/data/site.json)
if (fs.existsSync(dp('site.json'))) { const o = read(dp('site.json')); for (const k of ['phone', 'email', 'hours', 'gaId', 'gtmId', 'naverWa', 'clarityId', 'googleVerification', 'naverVerification', 'bingVerification']) if (typeof o[k] === 'string') SITE[k] = o[k].trim() || (k === 'hours' ? SITE.hours : ''); const d = SITE.phone.replace(/[^0-9]/g, ''); SITE.phoneTel = d ? '+82' + d.replace(/^0/, '') : ''; }
const listingsAll = read(dp('listings.json'));
// 직원이 일부 칸을 비워 저장해도 빌드가 멈추지 않도록 기본값 보정
for (const l of listingsAll) { if (!Array.isArray(l.tags)) l.tags = []; if (!Array.isArray(l.images)) l.images = []; if (!l.expenseBreakdown || typeof l.expenseBreakdown !== 'object') l.expenseBreakdown = {}; }
// 외부(창업미디어) 수집 데이터 분리: 담당자 계정은 공개하지 않고, 매장은 SHOW_LEGACY=0 이면 검증(verified) 완료분만 공개
const LEGACY_SRC = 'changupmedia.com';
const isLegacy = l => l.source === LEGACY_SRC;
const SHOW_LEGACY = process.env.SHOW_LEGACY !== '0';
const agents = read(dp('agents.json')).filter(a => a.active && !a.legacy && a.showPublic !== false);
const agentIds = new Set(agents.map(a => a.id));
const listingsActive = listingsAll.filter(l => l.status === 'active' && (!isLegacy(l) || SHOW_LEGACY || l.verified));
for (const l of listingsActive) if (!agentIds.has(l.agentId)) Object.assign(l, { agentId: '', agentName: SITE.name + ' 상담센터', agentPhone: SITE.phone, agentRole: SITE.phone ? '대표번호' : '온라인 상담', agentPhoto: 'img/brand/mark.png' });
FLAGS.agents = agents.length > 0;
for (const l of listingsActive) if (l.duplicateOf) l.canonicalId = l.duplicateOf;
// 광고·로고·증명사진 이미지는 뒤로 보내고, 실사가 있는 매장을 먼저 노출
const GRAPHICS = new Set(JSON.parse(fs.readFileSync(new URL('./src/data/photo-graphics.json', import.meta.url), 'utf-8')));
for (const l of listingsActive) { const im = l.images || []; const real = im.filter(x => !GRAPHICS.has(x)); l.images = [...real, ...im.filter(x => GRAPHICS.has(x))]; l.noPhoto = !real.length; }
const listings = photoFirst(mixOrder(listingsActive.filter(l => !l.canonicalId))); // 목록·허브·검색은 대표 매장만, 빌드마다 무작위로 골고루(등록 순서대로 몰리지 않게)
const duplicates = listingsActive.length - listings.length;
const posts = loadPosts();

// ---- 파생 데이터 ----
const by = (arr, key) => arr.reduce((m, x) => { const k = key(x); if (!k) return m; (m[k] ||= []).push(x); return m; }, {});
const ctx = {
  listings, agents, posts,
  byBrand: by(listings, l => l.brandSlug),
  bySido: by(listings, l => l.sido),
  byGugun: by(listings, l => l.sido && l.gugun ? `${l.sido}/${l.gugun}` : ''),
  byCode: by(listings, l => l.code),
  byKind: by(listings, l => l.kindCode),
  byTheme: by(listings, l => l.theme),
  byBudget: by(listings, l => { const b = BUDGETS.find(b => l.premium != null && l.premium >= b.min && l.premium < b.max); return b ? b.slug : ''; }),
  byAgent: by(listings, l => l.agentId),
  brandInfo: fs.existsSync(dp('brands.json')) ? Object.fromEntries(read(dp('brands.json')).map(b => [b.slug, b])) : {},
  brandNames: Object.fromEntries(listings.filter(l => l.brandSlug).map(l => [l.brandSlug, l.brand])),
  stats: {
    total: listingsActive.length, unique: listings.length,
    brands: new Set(listings.filter(l => l.brandSlug).map(l => l.brandSlug)).size,
    regions: new Set(listings.map(l => l.sido + l.gugun)).size,
    agents: agents.filter(a => a.active).length,
    avgSales: Math.round(listings.filter(l => l.sales).reduce((s, l) => s + l.sales, 0) / Math.max(1, listings.filter(l => l.sales).length)),
    withSales: listings.filter(l => l.sales).length,
  },
  today: isoDate(),
};
// 테마 소속(담당자 분류 + 조건 계산)을 매장마다 적어 두어 검색 페이지 테마 필터가 테마 페이지와 같은 매장을 보여 주게 한다.
for (const t of THEMES) for (const l of themeItems(t, ctx)) (l.themes ||= []).push(t.name);
FLAGS.brands = new Set(Object.keys(ctx.byBrand)); // 하단 '많이 찾는 창업'은 페이지가 있는 브랜드만
ctx.brandsSorted = Object.entries(ctx.byBrand).map(([slug, arr]) => ({ slug, name: ctx.brandNames[slug], n: arr.length })).sort((a, b) => b.n - a.n);

// ---- 출력 ----
fs.rmSync(DIST, { recursive: true, force: true }); fs.mkdirSync(DIST, { recursive: true });
const pages = []; // {path, html, lastmod, priority, changefreq}
function emit(p, html, meta = {}) { pages.push({ path: p, html, ...meta }); }

emit('/', homePage(ctx), { priority: 1.0, changefreq: 'daily' });
for (const l of listingsActive) emit(`/listing/${l.id}/`, listingPage(l, ctx), { priority: 0.8, changefreq: 'weekly', lastmod: l.updatedAt, noindex: !!l.canonicalId || !!l.sample });
for (const p of hubPages(ctx)) emit(p.path, p.html, p);
for (const p of costPages(ctx)) emit(p.path, p.html, p);
for (const p of guidePages(ctx)) emit(p.path, p.html, p);
for (const p of miscPages(ctx)) emit(p.path, p.html, p);
for (const p of blogPages(ctx)) emit(p.path, p.html, p);

// ---- 허브 주소의 하이픈(-) 없애기 (2026-12-03 요청: 네이버 파워링크 연결 URL에 하이픈이 들어가면 링크를 걸 수 없음) ----
// 데이터의 slug(DB 키)는 그대로 두고 공개 주소만 바꾼다. 옛 주소는 서버가 redirects.json 을 보고 301로 넘긴다.
const URL_RENAME = {};
{
  const nohy = (seg, kind) => (kind === 'budget' ? seg.replace(/^(\d+)-(\d+)$/, '$1to$2') : seg).replace(/-/g, '');
  const taken = new Set(pages.map(p => p.path));
  for (const p of pages) {
    const m = p.path.match(/^\/(brand|theme|budget|pick|category)\/([^/]*-[^/]*)\/$/); if (!m) continue;
    const to = `/${m[1]}/${nohy(m[2], m[1])}/`;
    if (taken.has(to)) { console.log('[url] 바꿀 주소가 이미 있어 그대로 둠', p.path, '→', to); continue; }
    URL_RENAME[p.path] = to;
  }
}
const RENAME_RE = Object.keys(URL_RENAME).length ? new RegExp(Object.keys(URL_RENAME).sort((a, b) => b.length - a.length).map(s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g') : null;
const renameUrls = s => RENAME_RE ? s.replace(RENAME_RE, m => URL_RENAME[m]) : s;
// 거래가 끝나 사라진 매장을 가리키는 글 속 링크는 글자만 남긴다(404 링크 방지)
{
  const live = new Set(pages.map(p => p.path)); let cut = 0;
  for (const p of pages) p.html = p.html.replace(/<a [^>]*href="[^"]*?(\/listing\/[^/"]+\/)"[^>]*>([^<]*)<\/a>/g, (m, path, text) => live.has(path) ? m : (cut++, text));
  if (cut) console.log(`[link] 종료된 매장 링크 ${cut}개를 글자로 바꿈`);
}
if (RENAME_RE) for (const p of pages) { p.path = renameUrls(p.path); p.html = renameUrls(p.html); }

for (const p of pages) {
  const fsPath = decodeURIComponent(p.path);
  const file = fsPath.endsWith('/') ? path.join(DIST, fsPath, 'index.html') : path.join(DIST, fsPath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, p.html);
}

// ---- 정적 자산 ----
function copyDir(src, dst) { if (!fs.existsSync(src)) return; fs.mkdirSync(dst, { recursive: true }); for (const e of fs.readdirSync(src, { withFileTypes: true })) { const s = path.join(src, e.name), d = path.join(dst, e.name); e.isDirectory() ? copyDir(s, d) : fs.copyFileSync(s, d); } }
copyDir('public', DIST);
copyDir('admin', path.join(DIST, 'admin'));
// 관리자 스크립트 모듈도 배포마다 새로 받도록 import 경로에 버전 부여
{ const v = Date.now().toString(36); const f = path.join(DIST, 'admin/admin.js'); fs.writeFileSync(f, fs.readFileSync(f, 'utf-8').replace("from './api.js'", `from './api.js?v=${v}'`).replace("from '../js/data.mjs'", `from '../js/data.mjs?v=${v}'`).replace("from '../js/lib/text.mjs'", `from '../js/lib/text.mjs?v=${v}'`)); const ih = path.join(DIST, 'admin/index.html'); fs.writeFileSync(ih, fs.readFileSync(ih, 'utf-8').replace('src="admin.js"', `src="admin.js?v=${v}"`).replace('href="admin.css"', `href="admin.css?v=${v}"`)); }
// 직원용 짧은 주소: /login/ → /admin/
fs.mkdirSync(path.join(DIST, 'login'), { recursive: true });
fs.writeFileSync(path.join(DIST, 'login/index.html'), `<!doctype html><meta charset="utf-8"><meta name="robots" content="noindex"><title>창업가이드 관리자</title><meta http-equiv="refresh" content="0;url=${u('/admin/')}"><link rel="canonical" href="${u('/admin/')}"><a href="${u('/admin/')}">관리자 로그인으로 이동</a>`);
{ const f = path.join(DIST, 'admin/index.html'); fs.writeFileSync(f, fs.readFileSync(f, 'utf-8').replace('__API_URL__', process.env.API_URL || '').replace('__SITE_BASE__', SITE.base).replace('href="admin.css"', `href="admin.css?v=${Date.now().toString(36)}"`).replace('src="admin.js"', `src="admin.js?v=${Date.now().toString(36)}"`)); }
fs.mkdirSync(path.join(DIST, 'js/lib'), { recursive: true });
fs.copyFileSync('src/lib/text.mjs', path.join(DIST, 'js/lib/text.mjs'));
fs.copyFileSync('src/data.mjs', path.join(DIST, 'js/data.mjs'));
// 검색 스크립트가 불러오는 모듈도 배포마다 새로 받도록 버전 부여
{ const v = Date.now().toString(36); const f = path.join(DIST, 'js/search.js'); if (fs.existsSync(f)) fs.writeFileSync(f, fs.readFileSync(f, 'utf-8').replace("from './lib/text.mjs'", `from './lib/text.mjs?v=${v}'`).replace("from './data.mjs'", `from './data.mjs?v=${v}'`)); }
// 관리자 데모 시드 (서버 없이 미리보기)
fs.mkdirSync(path.join(DIST, 'admin/seed'), { recursive: true });
fs.writeFileSync(path.join(DIST, 'admin/seed/listings.json'), JSON.stringify(listingsAll));
fs.writeFileSync(path.join(DIST, 'admin/seed/agents.json'), JSON.stringify(agents));
if (fs.existsSync(dp('brands.json'))) fs.copyFileSync(dp('brands.json'), path.join(DIST, 'admin/seed/brands.json'));
fs.writeFileSync(path.join(DIST, 'admin/seed/posts.json'), JSON.stringify(posts.map(p => ({ slug: p.slug, title: p.title, date: p.date, listingId: p.listingId, agentId: p.agentId, status: 'published' }))));

// ---- 검색 인덱스·추천어 ----
const thumbOf = l => { const p = l.images && l.images[0]; if (!p) return ''; return p.startsWith('photos/') ? p.replace('photos/', 'photos/thumb/') : (/^https?:/.test(p) ? p : 'https://www.changupmedia.com/' + p); };
fs.writeFileSync(path.join(DIST, 'search-index.json'), JSON.stringify(listings.map(l => ({ ...indexEntry(l), img: thumbOf(l) }))));
const suggest = [];
for (const b of ctx.brandsSorted) suggest.push({ t: b.name, q: b.name, n: b.n, k: canon(b.name) });
for (const [k, arr] of Object.entries(ctx.byGugun)) { const [s, g] = k.split('/'); suggest.push({ t: `${s} ${g}`, q: `${s} ${g}`, n: arr.length, k: canon(s + g) }); }
for (const [s, arr] of Object.entries(ctx.bySido)) suggest.push({ t: s, q: s, n: arr.length, k: canon(s) });
// 지역+브랜드 조합 (3건 이상)
const combo = {}; for (const l of listings) if (l.brand && l.sido) { const k = `${l.sido} ${l.brand}`; combo[k] = (combo[k] || 0) + 1; }
for (const [k, n] of Object.entries(combo)) if (n >= 2) suggest.push({ t: k, q: k, n, k: canon(k) });
for (const th of THEMES) suggest.push({ t: th.name, q: th.name, n: (ctx.byTheme[th.name] || []).length, k: canon(th.name) });
fs.writeFileSync(path.join(DIST, 'suggest.json'), JSON.stringify(suggest.sort((a, b) => b.n - a.n)));

// ---- sitemap / robots / llms.txt / rss ----
const lastmodDefault = ctx.today;
// 수정일(lastmod)이 없는 페이지(허브·키워드·회사 소개 등)는 내용이 실제로 바뀐 날만 갱신 — 매일 오늘 날짜를 찍으면 구글이 사이트맵 수정일을 무시함
{ const LM_FILE = process.env.CU_DATA_DIR ? path.join(process.env.CU_DATA_DIR, 'lastmod.json') : path.resolve('.cache/lastmod.json'); let LM = {}; try { LM = JSON.parse(fs.readFileSync(LM_FILE, 'utf-8')); } catch {}
  for (const p of pages) if (!p.lastmod) { const h = crypto.createHash('sha1').update(p.html.replace(/\?v=[\w.-]+/g, '')).digest('hex').slice(0, 16); const prev = LM[p.path]; if (prev && prev.h === h) p.lastmod = prev.d; else { p.lastmod = ctx.today; LM[p.path] = { h, d: ctx.today }; } }
  try { fs.mkdirSync(path.dirname(LM_FILE), { recursive: true }); fs.writeFileSync(LM_FILE, JSON.stringify(LM)); } catch (e) { console.log('[lastmod] 저장 실패', e.message); } }
const sm = pages.filter(p => !p.noindex && !p.path.startsWith('/admin') && p.path !== '/404.html').map(p => `<url><loc>${abs(p.path)}</loc><lastmod>${(p.lastmod || lastmodDefault).slice(0, 10)}</lastmod><changefreq>${p.changefreq || 'weekly'}</changefreq><priority>${p.priority ?? 0.6}</priority></url>`);
// 사이트맵 분할 (5만 제한 대비 + 검색엔진 친화)
const chunks = []; for (let i = 0; i < sm.length; i += 5000) chunks.push(sm.slice(i, i + 5000));
chunks.forEach((c, i) => fs.writeFileSync(path.join(DIST, `sitemap-${i + 1}.xml`), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${c.join('\n')}\n</urlset>`));
fs.writeFileSync(path.join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${chunks.map((_, i) => `<sitemap><loc>${abs(`/sitemap-${i + 1}.xml`)}</loc><lastmod>${lastmodDefault}</lastmod></sitemap>`).join('\n')}\n</sitemapindex>`);
fs.writeFileSync(path.join(DIST, 'robots.txt'), SITE.noindex
  ? `User-agent: *\nDisallow: /\n# 미리보기 빌드 — 정식 도메인 배포 시 NOINDEX 해제\n`
  : `User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /login/\n\n# AI 검색·답변 엔진 인용 허용\nUser-agent: GPTBot\nAllow: /\nUser-agent: OAI-SearchBot\nAllow: /\nUser-agent: ChatGPT-User\nAllow: /\nUser-agent: ClaudeBot\nAllow: /\nUser-agent: Claude-User\nAllow: /\nUser-agent: Claude-SearchBot\nAllow: /\nUser-agent: PerplexityBot\nAllow: /\nUser-agent: Google-Extended\nAllow: /\nUser-agent: Yeti\nAllow: /\nUser-agent: Bingbot\nAllow: /\nUser-agent: Daumoa\nAllow: /\nUser-agent: Applebot\nAllow: /\nUser-agent: Applebot-Extended\nAllow: /\nUser-agent: Google-CloudVertexBot\nAllow: /\nUser-agent: Amazonbot\nAllow: /\nUser-agent: DuckAssistBot\nAllow: /\nUser-agent: meta-externalagent\nAllow: /\nUser-agent: MistralAI-User\nAllow: /\n\nSitemap: ${abs('/sitemap.xml')}\n`);

// ---- llms.txt (AI 답변 엔진용 요약) — 예시 매장은 제외 ----
const real = listings.filter(l => !l.sample);
const realBrands = Object.entries(real.reduce((m, l) => { if (l.brandSlug) (m[l.brandSlug] ||= { name: l.brand, n: 0 }).n++; return m; }, {})).sort((a, b) => b[1].n - a[1].n);
const costList = Object.entries(BRAND_COSTS).filter(([slug]) => ctx.byBrand[slug]);
const contact = [SITE.phone ? `창업상담 ${SITE.phone}` : '', `온라인 문의 ${abs('/inquiry/')}`].filter(Boolean).join(' · ');
const llms = [`# ${SITE.name}`, '',
  `> ${SITE.name}는 2014년부터 서울·경기·인천에서 운영 중인 매장의 양도양수를 전문으로 해 온 창업 컨설팅 회사입니다. 운영 중인 매장을 창업비용으로 인수하려는 예비 창업자에게 지역·브랜드·예산에 맞는 매장을 월매출·월수익·창업비용 숫자로 안내하고, 현장 답사부터 계약·본사 승인까지 담당자가 함께합니다. 부동산 중개대상물은 취급하지 않습니다.`, '',
  '## 회사 정보', `- 상호: ${SITE.company} (대표 ${SITE.ceo})`, `- 사업자등록번호: ${SITE.bizNo}`, `- 업태/종목: ${SITE.bizType}`, `- 주소: ${SITE.address}`, `- 개업: 2014년`, `- 문의: ${contact}`, `- 웹사이트: ${abs('/')}`, '',
  '## 서비스', '- 창업 의뢰(매수): 지역·업종·예산을 남기면 조건에 맞는 운영 중 매장을 추려 제안', '- 양도 의뢰(매도): 운영 중인 매장의 창업비용 평가, 매장 등록·광고, 양수인 연결', '- 진행: 상담 → 매장 제안 → 현장 답사 동행 → 조건 협의 → 계약 → 프랜차이즈 본사 승인·인수인계', '- 서울·경기·인천 중심, 카페·음식점·치킨/주점·스크린골프·판매업 등 업종 전반', '',
  '## 매장 정보 기준', `- ${PRICE_NOTICE}`, '- 월수익은 세전 기준이며 점주 인건비는 월지출에 포함하지 않음', '- 정확한 위치·상호는 양도인 보안을 위해 상담 후 안내',
  ...(real.length ? [`- 현재 공개 매장 ${real.length}건 (브랜드 ${realBrands.length}개)`] : ['- 매장은 담당자가 확인 후 순차 등록 중']), '',
  '## 주요 페이지', `- [전체 매장 검색](${abs('/listings/')})`, `- [창업 의뢰](${abs('/inquiry/')})`, `- [양도 의뢰](${abs('/sell/')})`, `- [자주 묻는 질문](${abs('/faq/')})`, `- [회사 소개](${abs('/about/')})`, `- [창업 절차 8단계와 서류·신고 체크리스트](${abs('/guide/')})`,
  ...CATEGORIES.map(c => `- [${c.name} 창업 매장](${abs(`/category/${c.slug}/`)})`), ...THEMES.map(t => `- [${t.name}](${abs(`/theme/${t.slug}/`)})`), ...BUDGETS.map(b => `- [창업비용 ${b.name} 매장](${abs(`/budget/${b.slug}/`)})`), ...KEYWORD_PAGES.map(k => `- [${k.kw}](${abs(`/${k.slug}/`)})`), '',
  ...(realBrands.length ? ['## 브랜드별', ...realBrands.slice(0, 40).map(([slug, b]) => `- [${b.name} 창업 매장 ${b.n}건](${abs(`/brand/${slug}/`)})`), ''] : []),
  ...(costList.length ? ['## 브랜드별 창업비용(본사 안내·정보공개서·인수 비용 비교)', `- [프랜차이즈 창업비용 비교표](${abs('/cost/')})`, `- [카페 창업비용 비교](${abs('/cost/cafe/')})`, `- [햄버거 창업비용 비교](${abs('/cost/burger/')})`, ...costList.map(([slug, c]) => `- [${ctx.brandNames[slug]} 창업비용](${abs(`/brand/${slug}/cost/`)}): ${c.short}`), ''] : []),
  '## 자주 묻는 질문', ...FAQ.map(f => `### ${f.q}\n${f.a}`), '',
  ...(posts.length ? ['## 창업 인사이트', ...posts.slice(0, 10).map(p => `- [${p.title}](${abs(`/blog/${p.slug}/`)})`)] : []),
].join('\n');
fs.writeFileSync(path.join(DIST, 'llms.txt'), llms);
fs.writeFileSync(path.join(DIST, 'llms-full.txt'), llms + (real.length ? '\n\n## 매장 목록\n' + real.map(l => `- [${l.title}](${abs(`/listing/${l.id}/`)}) — ${l.kind1}${l.kind2 ? ` (${l.kind2})` : ''}${l.sales ? `, 월매출 ${l.sales.toLocaleString()}만원` : ''}${l.profit ? `, 월수익 ${l.profit.toLocaleString()}만원` : ''}${l.premium ? `, 창업비용 ${l.premium.toLocaleString()}만원` : ''}`).join('\n') : ''));

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// RSS (네이버 서치어드바이저 RSS 제출용): 실제 공개 매장 + 인사이트 글을 최신순으로. 비어 있으면 네이버가 거부하므로 주요 페이지로 채움
{
  const xd = d => { const t = new Date(d || Date.now()); return (isNaN(t) ? new Date() : t).toUTCString(); };
  const cdata = s => `<![CDATA[${String(s ?? '').replace(/]]>/g, ']]&gt;')}]]>`;
  const rssItems = [
    ...listingsActive.filter(l => !l.sample && !l.canonicalId).map(l => ({ title: l.title || `${[l.sido, l.gugun, l.dong].filter(Boolean).join(' ')} ${l.brand || l.kind2 || ''} 창업 매장`, link: abs(`/listing/${l.id}/`), date: l.updatedAt || l.createdAt, desc: makeDesc(l), cat: l.brand || l.kind2 || l.kind1 || '창업 매장' })),
    ...posts.map(p => ({ title: p.title, link: abs(`/blog/${p.slug}/`), date: p.updated || p.date, desc: p.desc, cat: '창업 인사이트' })),
  ].sort((x, y) => String(y.date || '').localeCompare(String(x.date || ''))).slice(0, 50);
  if (!rssItems.length) rssItems.push(
    { title: `${SITE.name} — 양도양수 창업 매장 검색`, link: abs('/listings/'), date: null, desc: '지역·브랜드·예산별로 운영 중인 매장을 월매출·월수익·창업비용으로 비교합니다.', cat: '창업 매장' },
    { title: `${SITE.name} 자주 묻는 질문`, link: abs('/faq/'), date: null, desc: '양도양수 창업 비용·절차 안내', cat: '안내' },
    { title: `${SITE.name} 회사 소개`, link: abs('/about/'), date: null, desc: '2014년부터 양도양수 창업 컨설팅', cat: '안내' });
  fs.writeFileSync(path.join(DIST, 'rss.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">\n<channel>\n<title>${esc(SITE.name)} — 양도양수 창업 매장·창업 인사이트</title>\n<link>${abs('/')}</link>\n<description>지역·브랜드·예산별 양도양수 창업 매장과 창업 인사이트</description>\n<language>ko</language>\n<lastBuildDate>${xd()}</lastBuildDate>\n<atom:link href="${abs('/rss.xml')}" rel="self" type="application/rss+xml"/>\n${rssItems.map(it => `<item>\n<title>${cdata(it.title)}</title>\n<link>${esc(it.link)}</link>\n<guid isPermaLink="true">${esc(it.link)}</guid>\n<pubDate>${xd(it.date)}</pubDate>\n<category>${cdata(it.cat)}</category>\n<description>${cdata(it.desc)}</description>\n</item>`).join('\n')}\n</channel>\n</rss>\n`);
}
fs.writeFileSync(path.join(DIST, 'feed.json'), JSON.stringify({ version: 'https://jsonfeed.org/version/1.1', title: `${SITE.name} 창업 인사이트`, home_page_url: abs('/'), feed_url: abs('/feed.json'), items: posts.slice(0, 30).map(p => ({ id: abs(`/blog/${p.slug}/`), url: abs(`/blog/${p.slug}/`), title: p.title, summary: p.desc, date_published: p.date })) }));
fs.writeFileSync(path.join(DIST, '.nojekyll'), '');
// IndexNow(네이버·빙) 소유 확인 키 파일 — 서버가 재생성 후 바뀐 주소를 알림
if (SITE.indexNowKey) fs.writeFileSync(path.join(DIST, `${SITE.indexNowKey}.txt`), SITE.indexNowKey);
if (process.env.CNAME) fs.writeFileSync(path.join(DIST, 'CNAME'), process.env.CNAME);

console.log(`built ${pages.length} pages (${listingsActive.length} listings, ${duplicates} duplicate→canonical, ${posts.length} posts) → dist/ in ${((Date.now() - t0) / 1000).toFixed(1)}s  base=${SITE.base || '/'} url=${SITE.url} noindex=${SITE.noindex}`);

// 사이트맵·llms.txt·RSS 등 나머지 텍스트 파일도 새 주소로 (관리자 화면·스크립트는 제외), 옛 주소 → 새 주소 표는 서버 301용으로 저장
if (RENAME_RE) {
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { if (!['admin', 'js', 'css', 'img', 'photos'].includes(e.name) || d !== DIST) walk(f); continue; } if (/\.(xml|txt|json)$/.test(e.name)) { const s = fs.readFileSync(f, 'utf-8'); const t = renameUrls(s); if (t !== s) fs.writeFileSync(f, t); } } };
  walk(DIST);
}
fs.writeFileSync(path.join(DIST, 'redirects.json'), JSON.stringify(URL_RENAME));
console.log(`[url] 하이픈 없는 주소로 바꾼 허브 ${Object.keys(URL_RENAME).length}개`);

// 완성본으로 교체: dist → dist.old, dist.building → dist (교체 순간만 아주 짧게 비어 있음)
{
  const OLD = path.resolve('dist.old'); fs.rmSync(OLD, { recursive: true, force: true });
  try {
    if (fs.existsSync(FINAL_DIST)) fs.renameSync(FINAL_DIST, OLD);
    fs.renameSync(DIST, FINAL_DIST);
  } catch (e) { // 폴더를 다른 프로그램이 잡고 있으면(Windows 등) 덮어쓰기로 대신
    if (!fs.existsSync(FINAL_DIST)) fs.mkdirSync(FINAL_DIST, { recursive: true });
    fs.cpSync(DIST, FINAL_DIST, { recursive: true, force: true }); fs.rmSync(DIST, { recursive: true, force: true });
  }
  fs.rmSync(OLD, { recursive: true, force: true });
}
