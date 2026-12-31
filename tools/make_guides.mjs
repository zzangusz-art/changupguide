// 창업 인사이트 자동 발행 — 브랜드별 창업 가이드 · 프랜차이즈/양도양수 키워드 가이드 · 지역별 창업 가이드
// 숫자는 모두 창업가이드에 실제 등록된 공개 매장(예시 매장 제외)에서 계산합니다. 외부 출처 숫자·추정치는 쓰지 않습니다.
// usage: node tools/make_guides.mjs [--count 1] [--slot 0|1|2] [--date 2026-11-16]
//   지금(guide-brands.json mode=deep): 심화 글을 주 2편(월·목) — tools/deep_topics.mjs 의 주제를 순서대로 한 번씩. 다 쓰면 멈춘다(얇은 글로 채우지 않음)
//   mode=local: 집중 브랜드(메가커피·써브웨이·롯데리아)를 구·시 지역별로 발행 — slot 0/1/2 = 첫째/둘째/셋째 브랜드
//   mode=mix: slot 0 = 브랜드 가이드, 1 = 키워드 가이드, 2 = 지역 가이드 (없으면 다음 순서로 대체)
//   데이터: CU_DATA_DIR(listings.json, brands.json) · 글 저장: CU_POSTS_DIR
import fs from 'node:fs';
import path from 'node:path';
import { SITE, CATEGORIES, BUDGETS } from '../src/data.mjs';
import { fmtWon, fmtMan, fmtNum } from '../src/lib/text.mjs';
import { deepTopics } from './deep_topics.mjs';

const args = process.argv.slice(2); const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const COUNT = Number(opt('--count', 1)); const SLOT = opt('--slot', null);
const DATA = process.env.CU_DATA_DIR || 'src/data'; const DIR = path.resolve(process.env.CU_POSTS_DIR || 'content/posts'); fs.mkdirSync(DIR, { recursive: true });
const read = f => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf-8')); } catch { return []; } };
const kstNow = () => new Date(Date.now() + 9 * 3600e3);
const DATE = opt('--date', kstNow().toISOString().slice(0, 10));
const YEAR = DATE.slice(0, 4);

// ---------- 데이터 ----------
const all = read('listings.json');
const L = all.filter(l => l.status === 'active' && !l.sample && !l.duplicateOf && (l.source !== 'changupmedia.com' || l.verified));
// 썸네일: Unsplash 무료 라이선스 사진(상업 이용·출처 표기 불필요) — src/data/blog-covers.json
const COVERS = (() => { try { return JSON.parse(fs.readFileSync(new URL('../src/data/blog-covers.json', import.meta.url), 'utf-8')); } catch { return {}; } })();
const coverFor = (k, fb) => COVERS[k]?.file || fb;
const BRANDS = read('brands.json'); const brandBy = Object.fromEntries(BRANDS.map(b => [b.slug, b]));
const existing = fs.readdirSync(DIR).filter(f => f.endsWith('.json')).map(f => { try { return JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf-8')); } catch { return null; } }).filter(Boolean);
const usedKeys = new Set(existing.map(p => p.guideKey).filter(Boolean));
const enc = s => encodeURIComponent(s);
const avg = (arr, k) => { const v = arr.map(x => x[k]).filter(n => typeof n === 'number' && n > 0); return v.length ? Math.round(v.reduce((s, n) => s + n, 0) / v.length) : null; };
const med = (arr, k) => { const v = arr.map(x => x[k]).filter(n => typeof n === 'number' && n > 0).sort((a, b) => a - b); const i = v.length >> 1; return v.length ? (v.length % 2 ? v[i] : Math.round((v[i - 1] + v[i]) / 2)) : null; };
const rng = (arr, k) => { const v = arr.map(x => x[k]).filter(n => typeof n === 'number' && n > 0); return v.length ? [Math.min(...v), Math.max(...v)] : null; };
// 받침에 맞는 조사: josa('메가커피', '은/는') → '메가커피는'
const josa = (w, pair) => { const t = String(w); const c = t.charCodeAt(t.length - 1); const has = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 !== 0 : /[0-9lmnr]$/i.test(t); const [a, b] = pair.split('/'); return t + (has ? a : b); };
const won = n => n == null ? '문의' : fmtWon(n); const man = n => n == null ? '문의' : fmtMan(n);
const top = (arr, f, n = 5) => Object.entries(arr.reduce((m, x) => { const k = f(x); if (k) m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]).slice(0, n);
const region = l => [l.sido, l.gugun].filter(Boolean).join(' ');
const regionLink = (s, g) => g ? `/region/${enc(s)}/${enc(g)}/` : `/region/${enc(s)}/`;
const pickList = (arr, n = 5) => [...arr].filter(l => l.images?.length).sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''))).concat(arr.filter(l => !l.images?.length)).slice(0, n);
const listingLines = (arr, n = 5) => pickList(arr, n).map(l => `- [No.${l.id} ${[l.sido, l.gugun, l.dong].filter(Boolean).join(' ')} ${l.brand || l.kind2 || ''}](/listing/${l.id}/) — 월매출 ${man(l.sales)} · 월수익 ${man(l.profit)} · 창업비용 ${won(l.premium)}`);
const statTable = arr => ['| 항목 | 내용 |', '|---|---|', `| 공개 매장 수 | ${fmtNum(arr.length)}곳 |`, `| 평균 월매출 | ${man(avg(arr, 'sales'))} |`, `| 평균 월수익 (세전) | ${man(avg(arr, 'profit'))} |`, `| 창업비용 중간값 | ${won(med(arr, 'premium'))} |`, ...(rng(arr, 'premium') ? [`| 창업비용 범위 | ${won(rng(arr, 'premium')[0])} ~ ${won(rng(arr, 'premium')[1])} |`] : [])];
const budgetSpread = arr => BUDGETS.map(b => [b, arr.filter(l => l.premium >= b.min && l.premium < b.max).length]).filter(([, n]) => n);
const coverOf = (arr, fallback) => (pickList(arr, 1)[0]?.images?.[0]) || fallback;
const asOf = `${DATE.replace(/-/g, '.')} 기준`;
const CTA = `## 원하는 조건으로 찾아보기\n지역·브랜드·예산을 남겨 주시면 담당 창업전문가가 조건에 맞는 운영 중 매장을 추려 연락드립니다. [창업 의뢰 남기기](/inquiry/) · [전체 매장 검색](/listings/)`;
const NOTE = `> 이 글의 숫자는 ${asOf} 창업가이드에 공개된 매장 기준이며, 매장이 새로 등록되거나 거래되면 달라질 수 있습니다. 창업비용은 임대보증금을 제외한 금액이고, 월수익은 세금 공제 전 금액입니다.`;

// ---------- 1) 브랜드별 창업 가이드 ----------
// 집중 브랜드: src/data/guide-brands.json 순서대로 돌아가며, 브랜드마다 4가지 주제(비용·수익 / 양도양수 / 지역 비교 / 예산별)로 발행
const GCFG = (() => { try { return JSON.parse(fs.readFileSync(new URL('../src/data/guide-brands.json', import.meta.url), 'utf-8')); } catch { return {}; } })();
const LOCAL_MODE = GCFG.mode === 'local' && GCFG.brands?.length;
const FOCUS = LOCAL_MODE ? GCFG.brands : [...(GCFG.brands || []), ...(GCFG.paused || [])];
const ALIAS = Object.fromEntries(FOCUS.map(f => [f.slug, f.alias || []]));
const ANGLES = ['cost', 'transfer', 'region', 'budget'];
const angleOk = (a, arr) => a === 'region' ? arr.length >= 8 && top(arr, region, 99).filter(([, n]) => n >= 2).length >= 3 : a === 'budget' ? arr.length >= 8 && budgetSpread(arr).length >= 2 : arr.length >= 1;
const angleKey = (slug, a, m) => (a === 'cost' ? `brand:${slug}` : `brand:${slug}:${a}`) + (m ? `:${m}` : '');
function brandGuide() {
  const by = L.reduce((m, l) => { if (l.brandSlug && l.brand) (m[l.brandSlug] ||= []).push(l); return m; }, {});
  const month = DATE.slice(0, 7);
  // 1) 집중 브랜드의 아직 안 쓴 주제 → 2) 이번 달 숫자로 다시 쓰기 → 3) 그래도 없으면 매장 많은 다른 브랜드
  // 같은 브랜드·주제를 다시 쓸 때는 마지막 글로부터 4주 뒤, 매장 3곳 이상일 때만, 제목에 'n월' 표기 (같은 제목 중복 방지)
  const lastOf = base => existing.filter(p => p.guideKey === base || String(p.guideKey || '').startsWith(base + ':20')).map(p => String(p.date || '').slice(0, 10)).sort().pop() || '';
  const daysSince = d => d ? (Date.parse(DATE) - Date.parse(d)) / 864e5 : 999;
  for (const m of [null, month]) for (const a of ANGLES) for (const f of FOCUS) {
    const arr = by[f.slug]; if (!arr || !angleOk(a, arr)) continue;
    const key = angleKey(f.slug, a, m); if (usedKeys.has(key)) continue;
    if (m && (arr.length < 3 || daysSince(lastOf(angleKey(f.slug, a))) < 28)) continue;
    const post = BRAND_POST[a](f.slug, arr, key);
    if (m) post.title = post.title.replace(` ${YEAR}`, ` ${YEAR}년 ${Number(month.slice(5))}월`);
    return post;
  }
  const groups = Object.entries(by).filter(([slug]) => !ALIAS[slug]).sort((a, b) => b[1].length - a[1].length);
  for (const m of [null, month]) for (const [slug, arr] of groups) {
    const key = angleKey(slug, 'cost', m); if (usedKeys.has(key) || arr.length < 3) continue;
    if (m && daysSince(lastOf(angleKey(slug, 'cost'))) < 28) continue;
    const post = BRAND_POST.cost(slug, arr, key); if (m) post.title = post.title.replace(` ${YEAR}`, ` ${YEAR}년 ${Number(month.slice(5))}월`); return post;
  }
  return null;
}
const brandName = (slug, arr) => arr[0].brand || brandBy[slug]?.name || slug;
const brandKws = (slug, name, extra) => [...new Set([...extra, ...(ALIAS[slug] || []).map(x => `${x} 창업`), '프랜차이즈 창업'])];
// 같은 브랜드 글끼리 썸네일이 겹치지 않도록 주제마다 다른 매장 사진
const coverN = (arr, n) => { const w = pickList(arr, 8).filter(l => l.images?.length); return w.length ? w[n % w.length].images[0] : coverFor('brand', 'img/og/brand.jpg'); };
const sameBrandLinks = (slug, name, me) => { const links = existing.filter(p => String(p.guideKey || '').split(':')[1] === slug && p.slug !== me).sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, 3); return links.length ? ['', `## 함께 보면 좋은 ${name} 글`, ...links.map(p => `- [${p.title}](/blog/${p.slug}/)`)] : []; };
const expenseTable = (name, b, s) => { const ep = Object.entries(b.expensePct || {}).filter(([, v]) => v != null); if (!ep.length) return null; const ex = s || 3000; return [`## ${name} 매장의 월지출 구조`, `창업가이드가 ${name} 매장을 등록할 때 기본값으로 쓰는 평균 지출 비율입니다. 월매출 ${man(ex)} 매장이라면 대략 이렇게 나뉩니다.`, '', `| 항목 | 비율 | 월매출 ${man(ex)} 기준 |`, '|---|---|---|', ...ep.map(([k, v]) => `| ${k} | ${v}% | 약 ${man(Math.round(ex * v / 100))} |`), '', '> 점주 본인의 인건비는 월지출에 포함하지 않습니다. 직접 근무하면 그만큼 수익이 늘고, 직원을 더 두면 줄어듭니다.', ''].join('\n'); };

// 1-a) 비용·수익 구조
function costPost(slug, arr, key) {
  const b = brandBy[slug] || {}; const name = arr[0].brand; const kind = [b.kind1 || arr[0].kind1, b.kind2 || arr[0].kind2].filter(Boolean).join(' · ');
  const s = avg(arr, 'sales'), p = avg(arr, 'profit'), pm = med(arr, 'premium'); const regs = top(arr, region, 6);
  const ep = b.expensePct || {}; const epRows = Object.entries(ep).filter(([, v]) => v != null);
  const exSales = s || 3000;
  const body = [
    `"${name} 창업 비용"을 찾는 분들이 가장 먼저 묻는 것은 세 가지입니다. 얼마가 드는지, 한 달에 얼마나 팔리는지, 그래서 손에 얼마가 남는지. 창업가이드에 지금 공개된 ${name} 매장 ${fmtNum(arr.length)}곳의 숫자로 답해 보겠습니다.`,
    '', `## ${name} 매장, 지금 숫자로 보면`, ...statTable(arr), '',
    s && p ? `공개 매장 평균으로 보면 월매출 ${man(s)}에서 월수익(세전) ${man(p)} 정도가 남는 구조입니다. 매출 대비 수익 비율은 약 ${Math.round(p / s * 1000) / 10}%입니다. 같은 ${josa(name, '이라도/라도')} 상권·면적·운영 방식에 따라 매장별 편차가 크므로 평균은 출발점으로만 보세요.` : null,
    '', `## 창업비용 구간별 분포`, ...budgetSpread(arr).map(([bd, n]) => `- [창업비용 ${bd.name}](/budget/${bd.slug}/): ${n}곳`), '',
    epRows.length ? [`## ${name} 매장의 월지출 구조`, `창업가이드가 ${name} 매장을 등록할 때 기본값으로 쓰는 평균 지출 비율입니다. 월매출 ${man(exSales)} 매장이라면 대략 이렇게 나뉩니다.`, '', '| 항목 | 비율 | 월매출 ' + man(exSales) + ' 기준 |', '|---|---|---|', ...epRows.map(([k, v]) => `| ${k === '월비용(세전)' ? '월세 등 월비용' : k} | ${v}% | 약 ${man(Math.round(exSales * v / 100))} |`), '', '> 점주 본인의 인건비는 월지출에 포함하지 않습니다. 직접 근무하면 그만큼 수익이 늘고, 직원을 더 두면 줄어듭니다.', ''].join('\n') : null,
    `## 매장이 많은 지역`, ...regs.map(([r, n]) => { const [sd, ...g] = r.split(' '); return `- [${r}](${regionLink(sd, g.join(' '))}): ${n}곳`; }), '',
    `## 신규 가맹 vs 양도양수, ${josa(name, '은/는')} 어떻게 시작할까`,
    `- **신규 가맹**: 상권을 새로 고르고 인테리어·장비를 새로 들여 문을 엽니다. 매출은 오픈 후에야 알 수 있습니다.`,
    `- **양도양수**: 이미 운영 중인 ${name} 매장을 인수합니다. 실제 매출 자료를 보고 판단할 수 있고, 인수 후 바로 영업을 이어갈 수 있습니다. 대신 본사의 양수 승인 절차(교육 이수 등)를 거쳐야 하며, 조건은 브랜드마다 다릅니다.`,
    '', `## ${name} 매장 인수 전 체크리스트`,
    '- 최근 6개월 이상의 POS·카드 매출 자료와 부가세 신고 내역이 일치하는지',
    '- 임대차 계약의 남은 기간, 보증금·월세, 재계약 조건',
    `- ${name} 본사의 양수 승인 절차와 비용, 가맹 계약 잔여 기간`,
    '- 시설·장비 상태와 인수 목록(재고·소모품 포함), 직원 승계 여부',
    '- 반경 안의 같은 브랜드·경쟁 카페 수, 시간대별 유동 인구',
    '', `## 지금 공개된 ${name} 매장`, ...listingLines(arr), `- [${name} 매장 전체 보기](/brand/${slug}/)`, '', NOTE, '', CTA,
  ].filter(x => x != null).join('\n');
  return { key, category: '브랜드 창업 가이드', title: `${name} 창업 비용과 수익 구조 — 운영 중 매장 ${fmtNum(arr.length)}곳으로 본 ${YEAR} 양도양수 가이드`,
    desc: `${name} 창업, 얼마가 들고 얼마가 남을까. 창업가이드 공개 매장 ${fmtNum(arr.length)}곳 기준 평균 월매출 ${man(s)}, 월수익 ${man(p)}, 창업비용 중간값 ${won(pm)}. 지출 구조와 인수 체크리스트.`,
    keywords: brandKws(slug, name, [`${name} 창업`, `${name} 창업비용`, `${name} 양도양수`, `${name} 창업 수익`, `${name} 매장 인수`, kind].filter(Boolean)),
    summary: [`${name} 공개 매장 ${fmtNum(arr.length)}곳 (${asOf})`, `평균 월매출 ${man(s)} · 평균 월수익(세전) ${man(p)}`, `창업비용 중간값 ${won(pm)} (임대보증금 별도)`, regs.length ? `매장이 많은 지역: ${regs.slice(0, 3).map(([r]) => r).join(', ')}` : null].filter(Boolean),
    faq: [
      { q: `${name} 창업 비용은 얼마인가요?`, a: `창업가이드에 공개된 ${name} 매장 기준 창업비용 중간값은 ${won(pm)}입니다(임대보증금 별도). 매장마다 면적·상권·매출이 달라 금액 차이가 크므로, 원하는 지역과 예산을 남겨 주시면 맞는 매장을 추려 드립니다.` },
      { q: `${name} 매장 월수익은 어느 정도인가요?`, a: `공개 매장 평균 월수익(세전)은 ${man(p)}입니다. 점주 본인의 인건비는 월지출에 포함되지 않은 금액이므로 직접 근무 여부에 따라 실제 수익이 달라집니다.` },
      { q: `${name} 매장을 양도양수로 인수하려면 무엇이 필요한가요?`, a: `양도인과의 조건 협의·계약, 임대차 승계, ${name} 본사의 양수 승인 절차가 필요합니다. 담당 창업전문가가 현장 답사부터 계약·본사 승인·인수인계까지 함께합니다.` },
    ],
    cover: coverN(arr, 0), body };
}

// 1-b) 양도양수(매장 인수) 가이드
function transferPost(slug, arr, key) {
  const b = brandBy[slug] || {}; const name = brandName(slug, arr); const s = avg(arr, 'sales'), p = avg(arr, 'profit'), pm = med(arr, 'premium');
  const me = `${DATE}-${key.replace(/[:/\s]+/g, '-')}`;
  const body = [
    `${josa(name, '은/는')} 새로 가맹점을 여는 방법 말고도, 이미 영업 중인 매장을 그대로 넘겨받는 양도양수로 시작할 수 있습니다. 실제 매출을 보고 고를 수 있다는 점이 가장 큰 차이입니다. 창업가이드에 공개된 ${name} 매장 ${fmtNum(arr.length)}곳을 기준으로, 인수 절차와 계약 전에 확인할 것을 정리했습니다.`,
    '', `## ${name} 양도양수, 지금 공개된 매장은`, ...statTable(arr), '',
    `## 신규 가맹과 무엇이 다를까`,
    '| 구분 | 신규 가맹 | 양도양수(매장 인수) |', '|---|---|---|',
    '| 매출 확인 | 오픈 후에야 알 수 있음 | 실제 매출 자료로 미리 확인 |', '| 준비 기간 | 상권 조사·공사로 수개월 | 계약·본사 승인·인수인계 후 바로 영업 |',
    '| 상권 | 검증 전 | 단골·유동 인구가 이미 형성 |', '| 확인할 점 | 정보공개서·예상 매출 | 매출 자료 진위·임대차 조건·시설 상태 |', '',
    `## ${name} 매장 인수 순서`,
    '1. 조건 정리: 원하는 지역과 예산(창업비용), 직접 운영할지 직원을 둘지',
    `2. 매장 비교: 공개된 ${name} 매장의 월매출·월수익·창업비용을 나란히 비교`,
    '3. 현장 답사: 점심·저녁·주말 시간대 손님과 배달 비중, 시설 상태 확인',
    '4. 조건 협의: 창업비용, 인수 범위(시설·장비·재고), 직원 승계 여부',
    '5. 계약: 양도양수 계약과 임대차 승계(건물주 동의)를 함께 진행',
    `6. 본사 승인: ${name} 본사의 양수 승인 절차(교육 이수 등)를 거쳐 가맹 계약 승계`,
    '7. 인수인계: 재고 실사, 레시피·운영 교육, 영업 개시', '',
    '## 계약 전에 꼭 받아 볼 서류',
    '- 최근 6개월 이상의 POS 매출과 카드 매출 내역, 부가세 신고서 — 세 가지 숫자가 서로 맞는지',
    '- 임대차 계약서 — 남은 기간, 보증금·월세, 재계약·권리 승계 조건',
    `- 가맹 계약서 — ${name} 가맹 계약 잔여 기간과 양수 시 본사 비용`,
    '- 시설·장비 목록과 상태, 재고 목록', '',
    expenseTable(name, b, s),
    `## 지금 인수할 수 있는 ${name} 매장`, ...listingLines(arr), `- [${name} 매장 전체 보기](/brand/${slug}/)`,
    ...sameBrandLinks(slug, name, me), '', NOTE, '', CTA,
  ].filter(x => x != null).join('\n');
  return { key, category: '브랜드 창업 가이드', title: `${name} 양도양수 가이드 ${YEAR} — 매장 인수 7단계와 계약 전 체크리스트`,
    desc: `${name} 매장을 양도양수로 인수하는 순서와 계약 전 확인할 서류. 창업가이드 공개 매장 ${fmtNum(arr.length)}곳 기준 평균 월매출 ${man(s)}, 월수익 ${man(p)}, 창업비용 중간값 ${won(pm)}.`,
    keywords: brandKws(slug, name, [`${name} 양도양수`, `${name} 매장 인수`, `${name} 매장 매매`, `${name} 창업`, `${name} 가맹점 인수`, '양도양수 창업']),
    summary: [`${name} 공개 매장 ${fmtNum(arr.length)}곳 (${asOf})`, '실제 매출 자료를 보고 고르는 양도양수 방식', '인수 순서 7단계 · 계약 전 서류 4가지'],
    faq: [
      { q: `${name} 매장을 인수하면 본사 승인이 필요한가요?`, a: `네. 가맹점을 넘겨받을 때는 ${name} 본사의 양수 승인 절차(교육 이수 등)를 거쳐 가맹 계약을 승계합니다. 구체적인 조건과 비용은 본사 기준에 따릅니다.` },
      { q: `${name} 양도양수에서 창업비용에는 무엇이 포함되나요?`, a: '창업가이드에 표시되는 창업비용은 임대보증금을 제외한 금액입니다. 시설·장비·재고 등 인수 범위는 매장마다 달라 담당자가 매장별로 안내합니다.' },
      { q: '매출 자료는 어떻게 확인하나요?', a: 'POS 매출, 카드 매출 내역, 부가세 신고서를 함께 받아 세 숫자가 서로 맞는지 확인합니다. 담당 창업전문가가 자료 확인과 현장 답사를 함께합니다.' },
    ],
    cover: coverN(arr, 1), body };
}

// 1-c) 지역별 비교
function regionPost(slug, arr, key) {
  const name = brandName(slug, arr); const me = `${DATE}-${key.replace(/[:/\s]+/g, '-')}`;
  const row = (label, a) => `| ${label} | ${fmtNum(a.length)}곳 | ${man(avg(a, 'sales'))} | ${man(avg(a, 'profit'))} | ${won(med(a, 'premium'))} |`;
  const sidos = top(arr, l => l.sido, 10); const gus = top(arr, region, 99).filter(([, n]) => n >= 2).slice(0, 10);
  const gStats = gus.map(([r]) => { const a = arr.filter(l => region(l) === r); return { r, a, p: avg(a, 'profit') || 0, c: med(a, 'premium') || 0 }; });
  const bestP = [...gStats].sort((x, y) => y.p - x.p)[0], lowC = [...gStats].filter(x => x.c).sort((x, y) => x.c - y.c)[0];
  const body = [
    `같은 ${josa(name, '이라도/라도')} 어느 지역 매장이냐에 따라 매출도, 창업비용도 달라집니다. 창업가이드에 공개된 ${name} 매장 ${fmtNum(arr.length)}곳을 지역별로 나눠 비교했습니다.`,
    '', `## 시도별 ${name} 매장`, '| 지역 | 매장 수 | 평균 월매출 | 평균 월수익(세전) | 창업비용 중간값 |', '|---|---|---|---|---|', ...sidos.map(([sd]) => row(`[${sd}](${regionLink(sd)})`, arr.filter(l => l.sido === sd))), '',
    '## 매장이 많은 시·군·구', '| 지역 | 매장 수 | 평균 월매출 | 평균 월수익(세전) | 창업비용 중간값 |', '|---|---|---|---|---|', ...gStats.map(x => { const [sd, ...g] = x.r.split(' '); return row(`[${x.r}](${regionLink(sd, g.join(' '))})`, x.a); }), '',
    '## 숫자로 보면',
    bestP ? `- 평균 월수익이 가장 높은 곳은 **${bestP.r}**(${fmtNum(bestP.a.length)}곳, 평균 ${man(bestP.p)})입니다.` : null,
    lowC && lowC !== bestP ? `- 창업비용 중간값이 가장 낮은 곳은 **${lowC.r}**(${won(lowC.c)})입니다. 예산이 빠듯하다면 먼저 살펴볼 만합니다.` : null,
    '- 매장 수가 적은 지역은 평균이 한두 매장에 크게 흔들리므로, 개별 매장의 숫자를 꼭 같이 보세요.', '',
    '## 지역을 고를 때 확인할 것',
    '- 주거 밀집지·오피스·대학가 등 상권 유형과 시간대별 손님',
    `- 반경 안의 다른 ${name} 매장과 경쟁 매장 수`, '- 배달 비중과 배달 가능 반경', '- 임대료 수준과 임대차 남은 기간', '',
    ...gStats.slice(0, 3).flatMap(x => [`## ${x.r} ${name} 매장`, ...listingLines(x.a), '']),
    `- [${name} 매장 전체 보기](/brand/${slug}/)`, ...sameBrandLinks(slug, name, me), '', NOTE, '', CTA,
  ].filter(x => x != null).join('\n');
  return { key, category: '브랜드 창업 가이드', title: `${name} 창업 지역별 비교 ${YEAR} — 어디 매장이 많고 수익은 어떻게 다를까`,
    desc: `${name} 공개 매장 ${fmtNum(arr.length)}곳을 시도·시군구별로 비교했습니다. 지역별 매장 수, 평균 월매출·월수익, 창업비용 중간값.`,
    keywords: brandKws(slug, name, [`${name} 창업`, ...gus.slice(0, 3).map(([r]) => `${r.split(' ').slice(1).join(' ')} ${name} 창업`), `${name} 양도양수`, `${name} 매장 매매`]),
    summary: [`${name} 공개 매장 ${fmtNum(arr.length)}곳 지역별 비교 (${asOf})`, gus.length ? `매장이 많은 곳: ${gus.slice(0, 3).map(([r, n]) => `${r} ${n}곳`).join(', ')}` : null, bestP ? `평균 월수익 최고: ${bestP.r} ${man(bestP.p)}` : null].filter(Boolean),
    faq: [
      { q: `${name} 매장은 어느 지역에 많나요?`, a: `창업가이드 공개 매장 기준으로 ${gus.slice(0, 3).map(([r, n]) => `${r}(${n}곳)`).join(', ')} 순으로 많습니다.` },
      { q: '지역 평균만 보고 매장을 골라도 되나요?', a: '평균은 출발점일 뿐입니다. 같은 지역에서도 상권·면적·운영 방식에 따라 매장별 편차가 크므로, 개별 매장의 매출 자료와 현장 답사로 확인해야 합니다.' },
    ],
    cover: coverN(arr, 2), body };
}

// 1-d) 예산(창업비용)별
function budgetPost(slug, arr, key) {
  const name = brandName(slug, arr); const me = `${DATE}-${key.replace(/[:/\s]+/g, '-')}`;
  const bands = budgetSpread(arr).map(([bd]) => ({ bd, a: arr.filter(l => l.premium >= bd.min && l.premium < bd.max) }));
  const main = [...bands].sort((x, y) => y.a.length - x.a.length)[0];
  const body = [
    `"${name} 창업, 내 예산으로 가능할까?" 창업가이드에 공개된 ${name} 매장 ${fmtNum(arr.length)}곳을 창업비용 구간별로 나눠, 예산에 따라 어떤 매장을 고를 수 있는지 정리했습니다.`,
    '', `## 창업비용 구간별 ${name} 매장`, '| 창업비용 | 매장 수 | 평균 월매출 | 평균 월수익(세전) |', '|---|---|---|---|',
    ...bands.map(x => `| [${x.bd.name}](/budget/${x.bd.slug}/) | ${fmtNum(x.a.length)}곳 | ${man(avg(x.a, 'sales'))} | ${man(avg(x.a, 'profit'))} |`), '',
    main ? `가장 많은 매장이 모인 구간은 **${main.bd.name}**(${fmtNum(main.a.length)}곳)입니다. 창업비용이 높을수록 대체로 매출 규모도 커지지만, 같은 구간 안에서도 매장마다 차이가 크니 개별 매장을 비교해 보세요.` : null, '',
    '## 같은 예산이라면 무엇을 비교할까',
    '- 월매출 대비 월수익 비율 — 재료비·인건비 구조가 드러납니다',
    '- 직원 수와 점주 근무 여부 — 점주 인건비는 월지출에 포함되지 않습니다',
    '- 임대보증금·월세 — 창업비용에는 임대보증금이 빠져 있습니다',
    '- 시설 연식과 남은 임대 기간', '',
    ...bands.flatMap(x => [`## 창업비용 ${x.bd.name} ${name} 매장`, ...listingLines(x.a, 3), '']),
    `- [${name} 매장 전체 보기](/brand/${slug}/)`, ...sameBrandLinks(slug, name, me), '', NOTE, '', CTA,
  ].filter(x => x != null).join('\n');
  return { key, category: '브랜드 창업 가이드', title: `${name} 창업 예산별 가이드 ${YEAR} — 창업비용 구간별 매장과 수익 비교`,
    desc: `${name} 공개 매장 ${fmtNum(arr.length)}곳을 창업비용 구간별로 나눴습니다. 구간별 매장 수와 평균 월매출·월수익, 같은 예산에서 비교할 점.`,
    keywords: brandKws(slug, name, [`${name} 창업비용`, `${name} 창업 비용`, ...bands.slice(0, 2).map(x => `${x.bd.name.split(' ')[0]} ${name} 창업`), `${name} 양도양수`, '소자본 창업']),
    summary: [`${name} 공개 매장 ${fmtNum(arr.length)}곳 창업비용 구간별 비교 (${asOf})`, main ? `가장 많은 구간: ${main.bd.name} ${main.a.length}곳` : null, '창업비용은 임대보증금 제외 금액'].filter(Boolean),
    faq: [
      { q: `${name} 창업은 최소 얼마부터 가능한가요?`, a: `창업가이드에 공개된 ${name} 매장 중 창업비용이 가장 낮은 매장은 ${won(rng(arr, 'premium')?.[0])}입니다(임대보증금 별도). 매장이 새로 등록되면 달라질 수 있습니다.` },
      { q: '창업비용에 임대보증금이 포함되나요?', a: '아니요. 창업가이드에 표시되는 창업비용은 임대보증금을 제외한 금액입니다. 보증금·월세는 매장마다 달라 담당자가 따로 안내합니다.' },
    ],
    cover: coverN(arr, 3), body };
}
const BRAND_POST = { cost: costPost, transfer: transferPost, region: regionPost, budget: budgetPost };

// ---------- 2) 키워드 가이드 (프랜차이즈·양도양수 창업 일반) ----------
const KW = [
  { key: 'kw:transfer', title: '양도양수 창업이란? 신규 창업과 비교한 장단점과 진행 순서', kws: ['양도양수 창업', '양도양수', '프랜차이즈 양도양수', '매장 인수 창업', '창업 방법'], cover: 'img/og/kw-transfer.jpg',
    lead: '양도양수 창업은 이미 운영 중인 매장을 시설·영업 그대로 인수해 시작하는 방식입니다. 새로 매장을 여는 것과 무엇이 다른지, 어떤 순서로 진행되는지 정리했습니다.',
    secs: [['신규 창업과 무엇이 다를까', ['| 구분 | 신규 창업 | 양도양수 창업 |', '|---|---|---|', '| 매출 확인 | 오픈 후에야 알 수 있음 | 실제 매출 자료로 미리 확인 |', '| 준비 기간 | 상권 조사·공사로 수개월 | 계약·인수인계 후 바로 영업 |', '| 초기 비용 | 인테리어·장비 신규 구입 | 운영 중 시설을 인수 |', '| 확인할 것 | 상권·본사 조건 | 매출 자료·계약 조건·시설 상태 |']],
      ['진행 순서', ['1. 조건 정리: 지역·업종·예산(창업비용)과 원하는 운영 방식', '2. 매장 제안: 조건에 맞는 운영 중 매장 목록과 숫자 비교', '3. 현장 답사: 시간대별 손님, 시설 상태, 주변 상권 확인', '4. 조건 협의: 창업비용, 인수 범위(시설·재고), 인수 시점', '5. 계약: 양도양수 계약과 임대차 승계', '6. 본사 승인: 프랜차이즈라면 양수 승인 절차와 교육', '7. 인수인계: 운영 노하우·거래처·직원 인계 후 영업 시작']],
      ['꼭 확인할 것', ['- 최근 6개월 이상 매출 자료(POS·카드 매출·부가세 신고)가 서로 맞는지', '- 임대차 남은 기간과 재계약 조건, 건물주 동의', '- 프랜차이즈 가맹 계약 잔여 기간과 본사 양수 조건', '- 인수 목록에 무엇이 포함되는지(시설·장비·재고·직원)']]],
    faq: [{ q: '양도양수 창업에서 창업비용은 무엇인가요?', a: '창업가이드에 표시되는 창업비용은 임대보증금을 제외한 금액입니다. 보증금·월세는 매장마다 달라 담당자가 따로 안내합니다.' }, { q: '양도양수 매장은 바로 영업할 수 있나요?', a: '계약과 임대차 승계, 프랜차이즈라면 본사 양수 승인을 마친 뒤 인수인계를 받으면 기존 시설 그대로 영업을 이어갈 수 있습니다.' }] },
  { key: 'kw:franchise-steps', title: `프랜차이즈 창업 절차 ${YEAR} — 정보공개서부터 오픈까지 7단계`, kws: ['프랜차이즈 창업', '프랜차이즈 창업 절차', '가맹점 창업', '정보공개서', '가맹계약'], cover: 'img/og/theme-franchise.jpg',
    lead: '프랜차이즈 창업은 브랜드를 고르는 것보다 순서를 지키는 것이 더 중요합니다. 가맹사업법이 정한 정보공개서 확인부터 오픈까지 단계별로 정리했습니다.',
    secs: [['7단계 한눈에', ['1. 업종·예산·운영 방식 정하기', '2. 브랜드 후보 비교: 가맹점 수, 평균 매출, 폐점률', '3. 정보공개서 받기: 가맹본부는 계약 전에 정보공개서를 제공해야 합니다', '4. 숙고 기간: 정보공개서를 받은 날부터 14일(변호사·가맹거래사 자문을 받으면 7일)이 지나야 가맹금 지급·계약이 가능합니다', '5. 상권·입지 확정, 또는 운영 중 매장 양수 검토', '6. 가맹계약·임대차 계약', '7. 교육 이수·인테리어(신규) 또는 인수인계(양수) 후 오픈']],
      ['신규 가맹 대신 운영 중 매장을 인수하면', ['이미 영업 중인 가맹점을 양도양수로 인수하면 실제 매출을 보고 판단할 수 있고, 공사 기간 없이 영업을 이어갈 수 있습니다. 이때도 본사의 양수 승인과 교육 절차는 거칩니다. 창업가이드에서는 브랜드별로 운영 중인 매장의 월매출·월수익·창업비용을 비교할 수 있습니다.']],
      ['계약 전 체크리스트', ['- 정보공개서의 가맹점 수 변화와 평균 매출', '- 가맹금·교육비·인테리어 비용 등 가맹점사업자 부담 항목', '- 영업지역 보호 범위와 계약 기간', '- 최근 법 위반·분쟁 사실 기재 여부']]],
    faq: [{ q: '정보공개서는 언제 받을 수 있나요?', a: '가맹본부는 가맹계약 전에 정보공개서를 제공해야 하며, 받은 날부터 14일(변호사·가맹거래사 자문 시 7일)이 지나야 계약하거나 가맹금을 낼 수 있습니다.' }, { q: '운영 중인 가맹점을 인수해도 본사 승인이 필요한가요?', a: '네. 대부분의 브랜드는 양수인에 대한 승인과 교육 절차가 있습니다. 조건은 브랜드마다 다르므로 담당자가 확인해 드립니다.' }] },
  { key: 'kw:disclosure', title: '프랜차이즈 정보공개서 보는 법 — 계약 전 꼭 확인할 6가지', kws: ['정보공개서', '프랜차이즈 정보공개서', '가맹사업 정보공개서 보는법', '프랜차이즈 창업 주의사항'], cover: 'img/og/theme-franchise.jpg',
    lead: '정보공개서는 가맹본부가 예비 가맹점주에게 반드시 제공해야 하는 문서입니다. 두꺼워 보이지만 핵심은 몇 가지입니다.',
    secs: [['꼭 볼 6가지', ['1. **가맹본부 일반 현황**: 설립 연도, 재무 상태, 임원 정보', '2. **가맹점 현황**: 연도별 가맹점 수와 신규·종료·해지 수 — 늘고 있는지, 빠지고 있는지', '3. **가맹점 평균 매출**: 지역별 평균과 면적당 매출', '4. **가맹점사업자 부담**: 가맹금, 교육비, 보증금, 인테리어·장비 비용, 로열티', '5. **영업 조건**: 영업지역 보호 범위, 계약 기간, 갱신 조건', '6. **법 위반·분쟁**: 최근 시정조치나 소송 기재 여부']],
      ['숫자를 실제 매장과 맞춰 보기', ['정보공개서의 평균 매출은 전체 가맹점 평균입니다. 관심 있는 지역의 실제 운영 매장 숫자와 비교하면 감이 훨씬 정확해집니다. 창업가이드에는 브랜드·지역별 운영 중 매장의 월매출·월수익이 공개되어 있습니다.']],
      ['숙고 기간을 지키세요', ['정보공개서를 받은 날부터 14일(변호사·가맹거래사 자문을 받으면 7일)이 지나기 전에는 가맹금을 내거나 계약하지 않도록 법으로 정해져 있습니다. 이 기간에 가맹점 몇 곳을 직접 방문해 점주 이야기를 들어 보세요.']]],
    faq: [{ q: '정보공개서는 어디서 볼 수 있나요?', a: '가맹본부에 요청해 받을 수 있고, 공정거래위원회 가맹사업거래 사이트에서 등록된 정보공개서를 조회할 수 있습니다.' }] },
  { key: 'kw:cost', title: '창업비용 구성 한눈에 — 창업비용·보증금·월세·운영자금 계산법', kws: ['창업비용', '창업 비용 계산', '매장 인수 비용', '양도양수 창업비용', '창업 자금'], cover: 'img/og/budget.jpg',
    lead: '매장 하나를 인수할 때 실제로 필요한 돈은 표시된 창업비용보다 많습니다. 무엇을 더해야 하는지 정리했습니다.',
    secs: [['필요 자금 = 창업비용 + 보증금 + 첫 달 비용 + 예비비', ['| 항목 | 설명 |', '|---|---|', '| 창업비용 | 창업가이드에 표시되는 금액. 임대보증금 제외 |', '| 임대보증금 | 건물주에게 맡기는 보증금. 매장마다 다름 |', '| 첫 달 월세·관리비 | 인수 첫 달 고정비 |', '| 본사 승인·교육 비용 | 프랜차이즈 양수 시 브랜드별로 발생할 수 있음 |', '| 운영 예비비 | 비수기·시설 보수 대비 2~3개월 고정비 권장 |']],
      ['예산별로 매장 찾기', BUDGETS.map(b => `- [창업비용 ${b.name}](/budget/${b.slug}/)`)],
      ['월수익을 볼 때 주의할 점', ['창업가이드의 월수익은 월매출에서 재료비·인건비·월세·관리비·기타경비를 뺀 세전 금액이며, 점주 본인의 인건비는 빠져 있습니다. 직접 근무한다면 그만큼 수익이 늘고, 관리만 한다면 추가 인건비를 빼고 계산해야 합니다.']]],
    faq: [{ q: '표시된 창업비용에 보증금이 포함되나요?', a: '아니요. 창업가이드에 표시되는 창업비용은 임대보증금을 제외한 금액입니다.' }] },
  { key: 'kw:cafe', title: `카페 창업 비용과 수익 ${YEAR} — 운영 중 카페 매장 숫자로 비교`, kws: ['카페 창업', '카페 창업 비용', '카페 창업 수익', '커피 프랜차이즈 창업', '카페 양도양수'], cover: 'img/og/kw-cafe.jpg', data: l => /카페|커피/.test(`${l.kind2} ${l.brand}`) },
  { key: 'kw:small', title: '소자본 창업, 창업비용 1억 미만으로 시작할 수 있는 매장', kws: ['소자본 창업', '소자본 창업 아이템', '1억 미만 창업', '소액 창업', '저비용 창업'], cover: 'img/og/theme-low-capital.jpg', data: l => l.premium > 0 && l.premium < 10000 },
  { key: 'kw:beginner', title: '초보 창업자가 매장 고르는 법 — 숫자·상권·운영 방식 체크리스트', kws: ['초보 창업', '초보창업 아이템', '첫 창업', '창업 준비', '창업 매장 고르는 법'], cover: 'img/og/theme-beginner.jpg',
    lead: '처음 창업할 때 가장 흔한 실수는 브랜드 이름만 보고 결정하는 것입니다. 숫자·상권·운영 방식 세 가지로 좁혀 보세요.',
    secs: [['1. 숫자: 월매출보다 월수익', ['같은 월매출이라도 월세·인건비 구조에 따라 남는 돈이 크게 다릅니다. 월수익(세전)과 창업비용을 함께 보고, 점주 인건비가 빠진 금액이라는 점을 기억하세요.']], ['2. 상권: 직접 세 번 가 보기', ['- 평일 점심, 평일 저녁, 주말 각각 방문', '- 손님 연령대와 테이크아웃 비율', '- 반경 안 경쟁 매장 수']], ['3. 운영 방식: 내가 할 수 있는 시간', ['직접 근무할 시간, 직원 관리 경험, 영업시간을 먼저 정하면 맞는 매장이 줄어듭니다. 운영 매뉴얼이 있는 프랜차이즈 매장은 초보자에게 부담이 덜합니다.']]],
    faq: [{ q: '초보자에게 맞는 업종은?', a: '운영 매뉴얼과 본사 교육이 갖춰진 테이크아웃 카페·베이커리·패스트푸드처럼 메뉴가 단순한 업종이 비교적 부담이 덜합니다.' }] },
  { key: 'kw:contract', title: '양도양수 계약 체크리스트 — 계약서에 꼭 넣을 7가지', kws: ['양도양수 계약', '양도양수 계약서', '매장 인수 계약', '양도양수 주의사항'], cover: 'img/og/kw-transfer.jpg',
    lead: '양도양수는 계약서에 무엇을 적느냐에 따라 인수 후 분쟁이 갈립니다. 꼭 넣어야 할 항목을 정리했습니다.',
    secs: [['계약서 필수 항목', ['1. 인수 대상: 시설·장비·집기·재고 목록(사진 첨부 권장)', '2. 창업비용과 지급 일정(계약금·중도금·잔금)', '3. 인수 시점과 인수인계 기간·범위(레시피·거래처·운영 노하우)', '4. 임대차 승계 조건과 건물주 동의', '5. 프랜차이즈 본사 양수 승인을 조건으로 하는 조항', '6. 인수 전 발생한 채무·세금·공과금 정산', '7. 같은 상권 경업 금지 조항']], ['잔금 전 확인', ['- 본사 승인 완료 여부', '- 임대차 계약서 명의 변경', '- 공과금·관리비 정산 영수증']]],
    faq: [{ q: '본사 승인이 안 나면 어떻게 되나요?', a: '계약서에 본사 양수 승인을 조건으로 넣어 두면, 승인이 나지 않을 경우 계약을 해제하고 계약금을 돌려받을 수 있도록 정할 수 있습니다.' }] },
  { key: 'kw:area', title: '상권 분석 체크리스트 — 매장 답사 때 직접 확인할 10가지', kws: ['상권 분석', '상권 분석 방법', '매장 답사', '창업 입지 선정'], cover: 'img/og/region.jpg',
    lead: '숫자 자료가 좋아 보여도 현장에서 확인할 것이 따로 있습니다. 답사 때 들고 가세요.',
    secs: [['답사 체크리스트', ['1. 평일 점심·저녁, 주말 시간대별 손님 수', '2. 손님 연령대와 테이크아웃·배달 비율', '3. 매장 앞 유동 인구 동선(횡단보도·지하철 출구 방향)', '4. 반경 300~500m 안 같은 업종·같은 브랜드 수', '5. 주변 대형 시설(오피스·학교·병원) 휴무일 영향', '6. 간판 가시성과 주차', '7. 시설·장비 노후 정도', '8. 건물 공실과 임대료 수준', '9. 배달 앱 리뷰 수와 평점 흐름', '10. 주변 개발·재건축 계획']]],
    faq: [{ q: '답사는 몇 번 가야 하나요?', a: '최소 평일 낮, 평일 저녁, 주말 세 번을 권합니다. 담당 창업전문가가 답사에 동행합니다.' }] },
  { key: 'kw:auto', title: '오토 운영 매장 창업 — 장점·주의점과 수익 계산법', kws: ['오토 창업', '풀오토 매장', '오토 운영 카페', '투잡 창업'], cover: 'img/og/pick-auto.jpg',
    lead: '점주가 매장에 상주하지 않고 직원 중심으로 운영하는 방식을 흔히 오토 운영이라고 부릅니다. 장점과 주의점을 정리했습니다.',
    secs: [['장점', ['- 본업과 병행 가능', '- 여러 매장 운영으로 확장 가능']], ['주의점', ['- 점주 인건비 대신 관리자·직원 인건비가 추가로 들어 월수익이 줄어듭니다', '- 직원 이탈 시 매장 운영이 흔들릴 수 있습니다', '- 정기 방문과 매출·재고 점검은 필수입니다']], ['수익 계산', ['창업가이드의 월수익은 점주 인건비를 뺀 금액이 아닙니다. 오토 운영이라면 표시 월수익에서 관리 인력 인건비를 추가로 빼고 계산하세요.']]],
    faq: [{ q: '오토 운영에 맞는 업종은?', a: '메뉴가 단순하고 운영 매뉴얼이 갖춰진 테이크아웃 카페·무인 매장 등이 비교적 적합합니다.' }] },
  { key: 'kw:sales-proof', title: '매출 자료 확인하는 법 — POS·카드 매출·부가세 신고 맞춰 보기', kws: ['매출 확인', '양도양수 매출 확인', '매장 매출 자료', '매장 매출 검증'], cover: 'img/og/listings.jpg',
    lead: '양도양수에서 가장 중요한 숫자는 매출입니다. 서로 다른 자료끼리 맞춰 보면 과장된 매출을 걸러낼 수 있습니다.',
    secs: [['맞춰 볼 자료 3가지', ['1. **POS 매출**: 일·월별 매출과 시간대별 판매', '2. **카드사 매출 내역**: 실제 입금 기준', '3. **부가세 신고 내역**: 세무서에 신고된 매출']], ['체크 포인트', ['- 세 자료의 월별 금액 흐름이 비슷한지', '- 최근 몇 달만 갑자기 오른 것은 아닌지', '- 배달 앱 매출과 수수료가 따로 정리되어 있는지', '- 계절에 따른 성수기·비수기 차이']]],
    faq: [{ q: '매출 자료는 언제 볼 수 있나요?', a: '현장 답사와 조건 협의 단계에서 양도인 동의를 받아 확인합니다. 담당 창업전문가가 자료 확인을 돕습니다.' }] },
  { key: 'kw:approval', title: '프랜차이즈 양수 승인 절차 — 운영 중 가맹점을 인수할 때', kws: ['프랜차이즈 양수', '가맹점 양도양수', '본사 양수 승인', '프랜차이즈 매장 인수'], cover: 'img/og/theme-franchise.jpg',
    lead: '운영 중인 가맹점을 인수하면 대부분 가맹본부의 양수 승인 절차를 거칩니다. 일반적인 흐름을 정리했습니다(세부 조건은 브랜드마다 다릅니다).',
    secs: [['일반적인 흐름', ['1. 양도인·양수인 조건 합의', '2. 가맹본부에 양수 신청(양수인 정보 제출)', '3. 본사 면담·교육', '4. 가맹계약 승계 또는 신규 체결', '5. 인수인계 후 영업']], ['미리 확인할 것', ['- 양수 승인 기간과 비용', '- 교육 일정과 이수 조건', '- 기존 가맹계약 잔여 기간과 갱신 조건', '- 리뉴얼(인테리어 교체) 요구 여부']]],
    faq: [{ q: '양수 승인에는 얼마나 걸리나요?', a: '브랜드마다 다르며 교육 일정에 따라 달라집니다. 담당 창업전문가가 해당 브랜드의 절차를 확인해 안내합니다.' }] },
];
function kwGuide() {
  const t = KW.find(k => !usedKeys.has(k.key)); if (!t) return null;
  let secs = t.secs, lead = t.lead, faq = t.faq || [], summary = [];
  if (t.data) { // 데이터형 키워드 글
    const arr = L.filter(t.data); if (!arr.length) { usedKeys.add(t.key); return kwGuide(); }
    const brands = top(arr, l => l.brand, 8), regs = top(arr, region, 6);
    lead = `"${t.kws[0]}"을 찾는 분들을 위해 창업가이드에 지금 공개된 매장 ${fmtNum(arr.length)}곳의 숫자를 정리했습니다.`;
    secs = [['지금 숫자로 보면', statTable(arr)], ['브랜드별 매장 수', brands.map(([b, n]) => { const sl = arr.find(l => l.brand === b)?.brandSlug; return `- ${sl ? `[${b}](/brand/${sl}/)` : b}: ${n}곳 · 평균 월수익 ${man(avg(arr.filter(l => l.brand === b), 'profit'))}`; })], ['창업비용 구간', budgetSpread(arr).map(([b, n]) => `- [창업비용 ${b.name}](/budget/${b.slug}/): ${n}곳`)], ['매장이 많은 지역', regs.map(([r, n]) => { const [sd, ...g] = r.split(' '); return `- [${r}](${regionLink(sd, g.join(' '))}): ${n}곳`; })], ['고를 때 볼 것', ['- 같은 브랜드라도 상권·면적에 따라 월수익 차이가 큽니다', '- 월수익은 세전이며 점주 인건비가 빠진 금액입니다', '- 최근 6개월 매출 자료와 임대차 조건을 함께 확인하세요']], ['최근 공개 매장', listingLines(arr)]];
    summary = [`공개 매장 ${fmtNum(arr.length)}곳 (${asOf})`, `평균 월매출 ${man(avg(arr, 'sales'))} · 평균 월수익 ${man(avg(arr, 'profit'))}`, `창업비용 중간값 ${won(med(arr, 'premium'))}`];
    faq = [{ q: `${t.kws[0]}에 드는 비용은?`, a: `창업가이드 공개 매장 기준 창업비용 중간값은 ${won(med(arr, 'premium'))}입니다(임대보증금 별도). 예산과 지역을 남겨 주시면 맞는 매장을 추려 드립니다.` }];
  }
  const body = [lead, '', ...secs.flatMap(([h, lines]) => [`## ${h}`, ...lines, '']), NOTE, '', CTA].join('\n');
  return { key: t.key, category: '프랜차이즈 창업 가이드', title: t.title, desc: `${lead.slice(0, 110)}`, keywords: t.kws, summary, faq, cover: coverFor(t.key.replace(':', '-'), t.cover), body };
}

// ---------- 3) 지역별 창업 가이드 ----------
function regionGuide() {
  const groups = Object.entries(L.reduce((m, l) => { const r = region(l); if (l.gugun) (m[r] ||= []).push(l); return m; }, {})).filter(([, a]) => a.length >= 3).sort((a, b) => b[1].length - a[1].length);
  const pick = groups.find(([r]) => !usedKeys.has(`region:${r}`)); if (!pick) return null;
  const [r, arr] = pick; const [sd, ...g] = r.split(' '); const gu = g.join(' '); const brands = top(arr, l => l.brand, 6);
  const body = [
    `"${r} 창업"을 검색하는 분들을 위해, 창업가이드에 지금 공개된 ${r} 매장 ${fmtNum(arr.length)}곳의 숫자를 정리했습니다.`, '',
    `## ${r} 창업 매장, 지금 숫자로 보면`, ...statTable(arr), '',
    `## 브랜드별 매장`, ...brands.map(([b, n]) => { const sub = arr.filter(l => l.brand === b); return `- ${b}: ${n}곳 · 평균 월매출 ${man(avg(sub, 'sales'))} · 평균 월수익 ${man(avg(sub, 'profit'))}`; }), '',
    `## 창업비용 구간`, ...budgetSpread(arr).map(([b, n]) => `- [창업비용 ${b.name}](/budget/${b.slug}/): ${n}곳`), '',
    `## ${r}에서 매장 고를 때`, '- 같은 지역 안에서도 역세권·오피스·주거 상권에 따라 시간대별 매출이 다릅니다', '- 정확한 위치는 양도인 보안을 위해 상담 후 안내합니다. 답사는 평일·주말을 나눠 가 보세요', '- 최근 6개월 매출 자료와 임대차 남은 기간을 함께 확인하세요', '',
    `## 최근 공개된 ${r} 매장`, ...listingLines(arr), `- [${r} 매장 전체 보기](${regionLink(sd, gu)})`, '', NOTE, '', CTA,
  ].join('\n');
  return { key: `region:${r}`, category: '지역별 창업 가이드', title: `${r} 창업 매장 ${fmtNum(arr.length)}곳 비교 — 월매출·월수익·창업비용 (${YEAR})`,
    desc: `${r} 양도양수 창업 매장 ${fmtNum(arr.length)}곳을 숫자로 비교했습니다. 평균 월매출 ${man(avg(arr, 'sales'))}, 평균 월수익 ${man(avg(arr, 'profit'))}, 창업비용 중간값 ${won(med(arr, 'premium'))}.`,
    keywords: [`${r} 창업`, `${gu} 창업`, `${gu} 카페 창업`, `${r} 양도양수`, `${gu} 매장 매매`, ...brands.slice(0, 2).map(([b]) => `${gu} ${b} 창업`)],
    summary: [`${r} 공개 매장 ${fmtNum(arr.length)}곳 (${asOf})`, `평균 월매출 ${man(avg(arr, 'sales'))} · 평균 월수익 ${man(avg(arr, 'profit'))}`, `많은 브랜드: ${brands.slice(0, 3).map(([b, n]) => `${b} ${n}곳`).join(', ')}`],
    faq: [{ q: `${r} 창업 매장은 몇 곳이 있나요?`, a: `${asOf} 창업가이드에 공개된 ${r} 매장은 ${fmtNum(arr.length)}곳입니다. 새 매장은 담당자가 확인 후 계속 등록됩니다.` }, { q: `${r} 매장의 정확한 위치를 알 수 있나요?`, a: '양도인 영업 보안을 위해 사이트에는 구·시까지만 공개하고, 상담 후 담당자가 정확한 위치를 안내하며 답사에 동행합니다.' }],
    cover: coverOf(arr, coverFor('region', 'img/og/region.jpg')), body };
}

// ---------- 4) 브랜드 × 지역 창업 가이드 (집중 브랜드) ----------
// 구·시에 매장이 2곳 이상이면 그 구·시로 한 편, 적은 곳은 권역으로 묶어 한 편. 구·시 3곳 이상(많은 순) → 권역 → 구·시 2곳 순서.
// 2026-07 인천 서구가 서해구·검단구로 나뉘어 옛 이름은 글 제목으로 쓰지 않는다.
const OLD_GU = new Set(['인천 서구', '인천 중구', '인천 동구']);
const ZONES = [
  ['서울 강남권', '서울', ['강남구', '서초구', '송파구', '강동구']], ['서울 도심권', '서울', ['종로구', '중구', '용산구']],
  ['서울 동북권', '서울', ['성동구', '광진구', '동대문구', '중랑구', '성북구', '강북구', '도봉구', '노원구']], ['서울 서북권', '서울', ['은평구', '서대문구', '마포구']],
  ['서울 서남권', '서울', ['양천구', '강서구', '구로구', '금천구', '영등포구', '동작구', '관악구']],
  ['경기 북부', '경기', ['고양시', '파주시', '의정부시', '양주시', '포천시', '동두천시', '남양주시', '구리시', '가평군', '연천군']],
  ['경기 서부', '경기', ['김포시', '부천시', '광명시', '시흥시', '안산시']],
  ['경기 남부', '경기', ['성남시', '하남시', '광주시', '과천시', '안양시', '군포시', '의왕시', '수원시', '용인시', '화성시', '오산시', '평택시', '안성시', '이천시', '여주시', '양평군']],
  ['인천', '인천', null],
];
const gus = arr => new Set(arr.map(l => l.gugun).filter(Boolean)).size;
function localTargets(slug) {
  const arr = L.filter(l => l.brandSlug === slug && l.brand && l.sido && l.gugun);
  const byGu = Object.entries(arr.reduce((m, l) => { (m[region(l)] ||= []).push(l); return m; }, {})).filter(([r]) => !OLD_GU.has(r)).map(([r, a]) => ({ r, sido: a[0].sido, gu: a[0].gugun, a })).sort((x, y) => y.a.length - x.a.length);
  const zones = ZONES.map(([r, sido, list]) => ({ r, sido, zone: true, a: arr.filter(l => l.sido === sido && (!list || list.includes(l.gugun))) })).filter(z => z.a.length >= 3 && gus(z.a) >= 2).sort((x, y) => y.a.length - x.a.length);
  return [...byGu.filter(x => x.a.length >= 3), ...zones, ...byGu.filter(x => x.a.length === 2)];
}
// 입력 실수로 보이는 숫자(매출이 브랜드 중간값의 3배 초과, 수익이 매출의 절반 초과)는 평균·비교에서 뺀다
const cleanNums = (arr, ref) => { const m = med(ref, 'sales') || 0; return arr.filter(l => l.sales && l.profit && l.profit <= l.sales * 0.5 && (!m || l.sales <= m * 3)); };
const hash = t => [...t].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
const usedCovers = new Set(existing.map(p => p.cover).filter(Boolean));
function localCover(list, brandArr, k) {
  const im = a => [...new Set(pickList(a, 99).flatMap(l => l.images?.slice(0, 1) || []))]; const own = im(list), all = im(brandArr);
  return own.find(x => !usedCovers.has(x)) || all.find(x => !usedCovers.has(x)) || own[hash(k) % (own.length || 1)] || coverFor('brand', 'img/og/brand.jpg');
}
// ---------- 글 작성 기준 v2 (AEO&GEO/블로그_작성기준_v2.md) ----------
// 첫 문단 직답 → ## 한눈에 보기 → 질문형 소제목 → 표 → 자주 묻는 질문(### Q.). 숫자에는 기준일을 같은 문장에 붙인다.
// 보이는 글자(본문 + 자주 묻는 질문)로 검사하고, 기준에 못 미치는 주제는 채우지 않고 건너뛴다.
const mdText = md => String(md).split('\n').filter(x => !/^\|[\s\-:|]+\|$/.test(x.trim())).map(x => x.replace(/^#{1,6}\s+/, '').replace(/^>\s?/, '').replace(/^[-*]\s+/, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*/g, '').replace(/\|/g, ' ')).join('\n');
const nbLen = t => String(t).replace(/\s+/g, '').length;
function checkV2(p, minLen = 2000) {
  const err = []; const kw = p.kw;
  const all = `${p.body}\n## 자주 묻는 질문\n${p.faq.map(f => `### Q. ${f.q}\n${f.a}`).join('\n')}`; const full = mdText(all);
  const prose = mdText(all.split('\n').filter(x => !/^\|.*\|$/.test(x.trim()) && !/^- \[[^\]]+\]\([^)]+\)$/.test(x.trim())).join('\n')); // 반복 검사는 표·관련 글 목록을 뺀 문장만
  const len = nbLen(full); if (len < minLen || len > 5500) err.push(`분량 ${len}자(${minLen}~5,500)`);
  const h2 = (p.body.match(/^## .+$/gm) || []).map(x => x.slice(3)); const cnt = h2.length + 1;
  if (cnt < 6 || cnt > 9) err.push(`소제목 ${cnt}개(6~9)`);
  if (h2[0] !== '한눈에 보기') err.push('첫 소제목이 한눈에 보기가 아님');
  const glance = (p.body.split(/^## 한눈에 보기$/m)[1] || '').split(/^## /m)[0].split('\n').filter(x => /^- /.test(x)).length; if (glance < 3 || glance > 5) err.push(`한눈에 보기 ${glance}줄(3~5)`);
  const bodyH = h2.slice(1); const qn = bodyH.filter(x => /\?$/.test(x)).length; if (qn * 2 < bodyH.length) err.push(`질문형 소제목 ${qn}/${bodyH.length}`);
  const secs = p.body.split(/^## .+$/m).slice(1).map(x => nbLen(mdText(x))); secs.forEach((k, i) => { if (k > 900) err.push(`구간 '${h2[i]}' ${k}자(900 초과)`); });
  if (!/^\|.+\|$/m.test(p.body)) err.push('표 없음');
  if (p.faq.length < 3) err.push('자주 묻는 질문 3개 미만');
  if ((p.body.match(/\]\(\/[^)]*\)/g) || []).length < 2) err.push('내부 링크 2개 미만');
  const seen = new Set(); for (const x of prose.split(/(?<=[.?!])\s+|\n/).map(y => y.replace(/\s+/g, '')).filter(y => y.length >= 15)) { if (seen.has(x)) { err.push(`같은 문장 반복: ${x.slice(0, 24)}`); break; } seen.add(x); }
  const w = prose.split(/\s+/).filter(Boolean); const g = new Map(); const kwW = new Set(kw.split(' '));
  for (let i = 0; i + 6 <= w.length; i++) { const k = w.slice(i, i + 6).join(' '); g.set(k, (g.get(k) || 0) + 1); }
  const rep = [...g].find(([k, c]) => c >= 3 && !k.split(' ').every(x => kwW.has(x))); if (rep) err.push(`6어절 ${rep[1]}회 반복: ${rep[0]}`);
  const kc = full.split(kw).length - 1; if (kc < 2 || kc > 10) err.push(`대표 키워드 '${kw}' ${kc}회(2~10)`);
  return { ok: !err.length, err, len, h2: cnt, kc, secs };
}
function localPost(f, t, key, m) {
  const slug = f.slug; const name = t.a[0].brand; const { r, sido, gu, zone, a: arr } = t; const n = fmtNum(arr.length); const h = hash(slug + r);
  const brandArr = L.filter(l => l.brandSlug === slug && l.sido); const sidoArr = brandArr.filter(l => l.sido === sido); const cl = cleanNums(arr, brandArr), clS = cleanNums(sidoArr, brandArr);
  const s = avg(cl, 'sales'), p = avg(cl, 'profit'), pm = med(cl, 'premium'), pr = rng(cl, 'premium'); if (!s || !p || !pm) return null;
  const sS = avg(clS, 'sales'), pS = avg(clS, 'profit'), mS = med(clS, 'premium'); const rate = Math.round(p / s * 1000) / 10;
  const short = zone ? r : gu; const bare = zone ? r : gu.replace(/(시|군)$/, ''); const when = m ? `${YEAR}년 ${Number(m.slice(5))}월` : YEAR;
  const kw = `${r} ${name}`; const months = (a, b) => a && b ? Math.round(a / b) : null; const pay = months(pm, p);
  const findLink = `/listings/?sido=${enc(sido)}${gu ? `&gugun=${enc(gu)}` : ''}&brandSlug=${slug}`;
  const guList = top(arr, l => l.gugun, 99); const row = (label, a0) => { const a = cleanNums(a0, brandArr); return `| ${label} | ${fmtNum(a0.length)}곳 | ${man(avg(a, 'sales'))} | ${man(avg(a, 'profit'))} | ${won(med(a, 'premium'))} |`; };
  const HEAD5 = ['| 지역 | 매장 수 | 평균 월매출 | 평균 월수익(세전) | 창업비용 중간값 |', '|---|---|---|---|---|'];
  const near = top(sidoArr.filter(l => zone ? false : l.gugun !== gu), l => l.gugun, 5).filter(([g]) => !OLD_GU.has(`${sido} ${g}`));
  const withPm = cl.filter(l => l.premium); const cheap = [...withPm].sort((x, y) => x.premium - y.premium)[0], best = [...cl].sort((x, y) => y.profit - x.profit)[0], eff = [...cl].sort((x, y) => y.profit / y.sales - x.profit / x.sales)[0];
  const L1 = l => `[No.${l.id}](/listing/${l.id}/)`; const place = l => [l.gugun, l.dong].filter(Boolean).join(' ');
  const diff = (v, ref, unit) => { const d = Math.round(v - ref); if (Math.abs(d) < Math.max(1, ref * 0.02)) return '과 거의 같습니다'; return `보다 ${unit(Math.abs(d))} ${d > 0 ? '높습니다' : '낮습니다'}`; };
  const multi = sidoArr.length > arr.length; const dongs = zone ? [] : top(arr, l => l.dong, 8); const bands = budgetSpread(arr); const b = brandBy[slug] || {};
  const B = [];
  // 첫 문단: 질문에 바로 답하는 2~3문장
  B.push([
    `${kw} 창업비용은 중간값 기준 ${won(pm)}이고(임대보증금 별도), 평균 월매출 ${man(s)}에서 세전 ${man(p)}이 남습니다. ${asOf} 창업가이드에 공개된 ${short} 양도양수 매장 ${n}곳으로 계산한 숫자입니다.`,
    `${asOf} 창업가이드에서 인수할 수 있는 ${kw} 매장은 ${n}곳입니다. 창업비용 중간값은 ${won(pm)}(임대보증금 별도), 평균 월매출은 ${man(s)}, 평균 월수익(세전)은 ${man(p)}입니다.`,
    `${kw} 매장을 인수할 때 드는 창업비용은 중간값 ${won(pm)}입니다(임대보증금 별도). ${asOf} 공개된 ${short} 매장 ${n}곳의 평균 월매출은 ${man(s)}, 세전 월수익은 ${man(p)}입니다.`,
  ][h % 3], '');
  // 한눈에 보기: 숫자·조건이 들어간 한 문장씩 3~5줄
  B.push('## 한눈에 보기',
    pr && pr[0] !== pr[1] ? `- 공개 매장 ${n}곳의 창업비용은 ${won(pr[0])}부터 ${won(pr[1])}까지입니다(${asOf}).` : `- 공개 매장은 ${n}곳입니다(${asOf}).`,
    `- 월매출 가운데 세전 월수익으로 남는 비율은 약 ${rate}%입니다.`,
    multi && pS ? `- ${short} 매장의 평균 월수익은 ${sido} 전체 ${name} 평균(${man(pS)})${diff(p, pS, man)}.` : null,
    cheap && best && cheap !== best ? `- 창업비용이 가장 낮은 매장은 ${won(cheap.premium)}, 월수익이 가장 높은 매장은 ${man(best.profit)}입니다.` : null,
    pay ? `- 창업비용 중간값은 평균 월수익의 약 ${pay}개월치입니다(세금·보증금 제외 단순 계산).` : null, '');
  // 창업비용
  const topBand = [...bands].sort((x, y) => y[1] - x[1])[0];
  B.push(`## ${short} ${name} 매장을 인수하려면 얼마가 드나요?`,
    `${short}에 공개된 ${name} 매장 ${n}곳을 창업비용 순서로 세우면 가운데 매장이 ${won(pm)}입니다. 평균 대신 중간값을 쓰는 것은 창업비용이 유난히 높은 매장 한두 곳이 평균을 끌어올리기 때문입니다.`, '',
    '| 항목 | 내용 |', '|---|---|', `| 공개 매장 수 | ${n}곳 |`, `| 평균 월매출 | ${man(s)} |`, `| 평균 월수익 (세전) | ${man(p)} |`, `| 매출 대비 수익 비율 | 약 ${rate}% |`, `| 창업비용 중간값 | ${won(pm)} |`, pr && pr[0] !== pr[1] ? `| 창업비용 범위 | ${won(pr[0])} ~ ${won(pr[1])} |` : null, '',
    pr && pr[0] !== pr[1] ? `가장 낮은 매장과 가장 높은 매장의 창업비용 차이는 ${won(pr[1] - pr[0])}입니다. 같은 브랜드, 같은 지역이라도 매출 규모와 남은 임대 기간, 시설 상태가 달라서 숫자를 매장별로 따로 봐야 합니다.` : null,
    ...(bands.length >= 2 && arr.length >= 4 ? ['', '### 예산별 매장 수', '| 창업비용 | 매장 수 | 평균 월매출 | 평균 월수익(세전) |', '|---|---|---|---|', ...bands.map(([bd]) => { const a0 = arr.filter(l => l.premium >= bd.min && l.premium < bd.max), a = cleanNums(a0, brandArr); return `| [${bd.name}](/budget/${bd.slug}/) | ${fmtNum(a0.length)}곳 | ${man(avg(a, 'sales'))} | ${man(avg(a, 'profit'))} |`; }), '',
      `${short}에서는 창업비용 ${topBand[0].name} 구간 매장이 ${fmtNum(topBand[1])}곳으로 가장 많습니다.`] : []), '');
  // 시·도 평균과 비교 (권역 글은 구·시별 표를 같이)
  if (multi || zone) {
    const rows = zone ? guList.map(([g]) => row(OLD_GU.has(`${sido} ${g}`) ? g : `[${g}](${regionLink(sido, g)})`, arr.filter(l => l.gugun === g))) : [row(`**${r}**`, arr)];
    B.push(zone ? `## ${r} 안에서는 어느 구·시의 수익이 높은가요?` : `## ${short} 매장 수익은 ${sido} 평균과 비교해 어떤가요?`, `아래 표는 ${asOf} ${zone ? `${r} 구·시별 숫자와 ` : `${josa(short, '과/와')} `}${sido} 전체, ${name} 전체 숫자를 나란히 놓은 것입니다.`, '', ...HEAD5, ...rows, multi ? row(`[${sido} 전체](${regionLink(sido)})`, sidoArr) : null, row(`[${name} 전체](/brand/${slug}/)`, brandArr), '',
      zone && guList.length ? `매장이 가장 많은 곳은 ${guList[0][0]}(${fmtNum(guList[0][1])}곳)입니다.` : null,
      multi && sS && pS ? `${short} 매장의 평균 월매출은 ${sido} 평균(${man(sS)})${diff(s, sS, man)}. 평균 월수익은 ${sido} 평균(${man(pS)})${diff(p, pS, man)}.${mS ? ` 창업비용 중간값은 ${sido} 중간값(${won(mS)})${diff(pm, mS, won)}.` : ''}` : null,
      `월수익은 매장 등록 때 쓰는 ${name} 평균 지출 비율로 계산한 값이 많아서, 지역 사이의 수익 차이는 대부분 매출 차이에서 나옵니다.${arr.length < 5 ? ` 다만 매장이 ${n}곳뿐이라 한 매장의 숫자가 평균을 크게 바꿉니다.` : ''}`, '');
  }
  // 먼저 볼 매장
  if (cl.length >= 3 && cheap && best) {
    B.push('## 어떤 매장부터 보면 좋을까요?', '예산이 정해져 있다면 창업비용이 낮은 매장부터, 수익을 먼저 따진다면 월수익이 높은 매장부터 비교하는 것이 빠릅니다.', '',
      `- **${cheap === best ? '창업비용이 가장 낮고 월수익은 가장 높은 매장' : '창업비용이 가장 낮은 매장'}**: ${L1(cheap)} ${place(cheap)} — 창업비용 ${won(cheap.premium)}, 월매출 ${man(cheap.sales)}, 월수익 ${man(cheap.profit)}`,
      best !== cheap ? `- **월수익이 가장 높은 매장**: ${L1(best)} ${place(best)} — 월수익 ${man(best.profit)}, 월매출 ${man(best.sales)}, 창업비용 ${won(best.premium)}` : null,
      eff && eff !== best && eff !== cheap && eff.profit / eff.sales * 100 >= rate + 1 ? `- **매출 대비 수익 비율이 가장 높은 매장**: ${L1(eff)} ${place(eff)} — 월매출 ${man(eff.sales)} 중 월수익 ${man(eff.profit)}(약 ${Math.round(eff.profit / eff.sales * 1000) / 10}%)` : null, '',
      best !== cheap && best.premium ? `두 매장은 창업비용이 ${won(best.premium - cheap.premium)}, 월수익이 ${man(best.profit - cheap.profit)} 차이 납니다. 창업비용을 월수익으로 나누면 No.${cheap.id}는 약 ${months(cheap.premium, cheap.profit)}개월, No.${best.id}는 약 ${months(best.premium, best.profit)}개월치입니다.` : `No.${cheap.id}의 창업비용은 월수익의 약 ${months(cheap.premium, cheap.profit)}개월치입니다.`,
      cheap.premium < pm ? `No.${cheap.id}의 창업비용은 ${short} 중간값보다 ${won(pm - cheap.premium)} 낮고, 월수익은 ${short} 평균${diff(cheap.profit, p, man)}.` : null, '');
  }
  // 매장 비교표
  const ok = arr.filter(l => cl.includes(l) || !l.sales || !l.profit); const table = [...ok].sort((x, y) => (x.premium || 9e9) - (y.premium || 9e9));
  const shown = table.length <= 10 ? table : Array.from({ length: 10 }, (_, i) => table[Math.round(i * (table.length - 1) / 9)]);
  B.push(`## ${short} ${name} 매장별 숫자는 어떻게 다른가요?`, table.length > 10 ? `${asOf} 공개된 ${n}곳 가운데 창업비용이 낮은 곳부터 높은 곳까지 고르게 10곳을 골랐습니다.` : `${asOf} 공개된 매장을 창업비용이 낮은 순서로 정리했습니다.`, '',
    '| 매장 | 위치 | 월매출 | 월수익(세전) | 창업비용 |', '|---|---|---|---|---|', ...shown.map(l => `| ${L1(l)} | ${place(l)} | ${man(l.sales)} | ${man(l.profit)} | ${won(l.premium)} |`), '',
    dongs.length >= 2 ? `동까지 등록된 매장은 ${dongs.map(([d, k]) => `${d} ${k}곳`).join(', ')}입니다. 나머지 매장의 정확한 위치는 양도 사실이 알려지지 않도록 상담 때 안내합니다.` : '정확한 매장 위치는 양도 사실이 알려지지 않도록 상담 때 안내합니다.',
    `[${zone ? sido : r} ${name} 매장 모두 보기](${findLink})`, '');
  // 월지출 구조
  const ep = Object.entries(b.expensePct || {}).filter(([, v]) => v != null);
  if (ep.length) B.push('## 월매출에서 무엇이 얼마나 나가나요?', `창업가이드는 ${name} 매장을 등록할 때 아래 지출 비율을 기본값으로 씁니다. ${short} 평균 월매출 ${man(s)}에 대입하면 대략 이렇게 나뉩니다.`, '',
    `| 항목 | 비율 | 월매출 ${man(s)} 기준 |`, '|---|---|---|', ...ep.map(([k, v]) => `| ${k === '월비용(세전)' ? '월세 등 월비용' : k} | ${v}% | 약 ${man(Math.round(s * v / 100))} |`), '',
    '점주 본인의 인건비는 이 지출에 들어 있지 않습니다. 직접 근무하는 시간이 길면 그만큼 남는 돈이 늘고, 직원을 더 두면 줄어듭니다.',
    (() => { const bySales = [...cl].sort((x, y) => x.sales - y.sales); const lo = bySales[0], hi = bySales.at(-1); return lo !== hi && lo.sales !== hi.sales ? `${short} 공개 매장 가운데 월매출이 가장 낮은 곳(${man(lo.sales)})은 월수익 ${man(lo.profit)}, 가장 높은 곳(${man(hi.sales)})은 월수익 ${man(hi.profit)}입니다.` : null; })(), '');
  // 확인할 것 + 상담
  B.push(`## ${short}에서 매장을 볼 때 무엇을 확인해야 하나요?`, `숫자가 좋아 보여도 현장에서 확인할 것이 남아 있습니다. ${name} 매장은 특히 아래 항목을 먼저 봅니다.`, '',
    ...(f.check || []).map(x => `- ${x}`), '- 임대차 계약의 남은 기간과 보증금·월세, 건물주 동의', `- ${name} 본사의 양수 승인 절차와 비용, 가맹 계약 잔여 기간`, '- 최근 6개월 이상의 POS·카드 매출과 부가세 신고 금액이 맞는지', '- 양도 이유와 인수 뒤 인수인계(교육·거래처 정리) 기간', '',
    `조건에 맞는 ${short} 매장만 추려 받고 싶다면 [창업 의뢰](/inquiry/)를 남겨 주세요. 담당 창업전문가가 매출 자료와 현장 답사 일정을 함께 안내합니다.`, '');
  // 다른 지역·관련 글
  const links = existing.filter(x => { const k = String(x.guideKey || '').split(':'); return k[0] === 'local' && k[1] === slug && k[2] !== r && x.status !== 'draft'; }).sort((x, y) => (String(y.guideKey).split(':')[2].startsWith(sido) - String(x.guideKey).split(':')[2].startsWith(sido)) || String(y.date).localeCompare(String(x.date))).slice(0, 3)
    .concat(['cost', 'transfer'].map(a => existing.find(x => x.guideKey === angleKey(slug, a))).filter(Boolean)).slice(0, 4);
  if (near.length >= 2 || links.length) B.push(`## 다른 지역 ${name} 매장은 어디를 보면 좋을까요?`, ...(near.length >= 2 ? [`${short} 매장이 예산과 맞지 않으면 같은 ${sido} 안에서 범위를 넓혀 볼 수 있습니다.`, '', ...HEAD5, ...near.map(([g]) => row(`[${sido} ${g}](${regionLink(sido, g)})`, sidoArr.filter(l => l.gugun === g))), ''] : []),
    ...(links.length ? ['### 함께 보면 좋은 글', ...links.map(x => `- [${x.title}](/blog/${x.slug}/)`), ''] : []));
  B.push(NOTE);
  const body = B.filter(x => x != null).join('\n').replace(/\n{3,}/g, '\n\n');
  const title = zone ? `${r} ${name} 창업 비용·수익 — ${guList.slice(0, 4).map(([g]) => g.length > 2 ? g.replace(/(구|시|군)$/, '') : g).join('·')}${guList.length > 4 ? ' 등' : ''} 매장 ${n}곳 비교 (${when})`
    : [`${r} ${name} 창업 비용·수익 — 양도양수 매장 ${n}곳 비교 (${when})`, `${r} ${name} 창업비용과 월수익 — 양도양수 매장 ${n}곳 비교 (${when})`, `${r} ${name} 양도양수 매장 ${n}곳 — 월매출·월수익·창업비용 (${when})`][h % 3];
  return { key, kw, rules: 'v2', category: '브랜드·지역 창업 가이드', title,
    desc: `${r} ${name} 창업비용 중간값 ${won(pm)}(보증금 별도), 평균 월매출 ${man(s)}, 월수익 ${man(p)}. 창업가이드에 공개된 ${short} 양도양수 매장 ${n}곳을 비교했습니다.`,
    keywords: [...new Set([`${r} ${name} 창업`, `${short} ${name} 창업`, `${bare} ${name} 창업`, `${short} ${name} 양도양수`, `${short} ${name} 매매`, `${bare} ${name} 창업비용`, ...(zone ? guList.slice(0, 4).map(([g]) => `${g} ${name} 창업`) : []), ...(ALIAS[slug] || []).map(x => `${short} ${x} 창업`)])],
    faq: [
      { q: `${kw} 창업 비용은 얼마인가요?`, a: `${asOf} 공개 매장의 창업비용 중간값은 ${won(pm)}${pr && pr[0] !== pr[1] ? `이고, 가장 낮은 매장은 ${won(pr[0])}부터 있습니다` : '입니다'}. 임대보증금은 이 금액과 따로 매장마다 정해집니다.` },
      { q: `${short} ${name} 매장은 한 달에 얼마나 남나요?`, a: `매장 ${n}곳의 세전 월수익 평균은 ${man(p)}입니다. 점주 인건비를 빼기 전 금액이라 직접 근무하는 시간에 따라 실제로 손에 쥐는 돈이 달라집니다.` },
      cheap && cl.length >= 3 ? { q: `${short}에서 창업비용이 가장 낮은 ${name} 매장은 어디인가요?`, a: `매장번호 ${cheap.id}(${place(cheap)})이며 창업비용은 ${won(cheap.premium)}입니다. 거래가 끝나면 목록에서 빠지므로 매장 페이지에서 지금 상태를 확인하세요.` } : null,
      { q: `${name} 매장을 인수하려면 어떤 절차가 필요한가요?`, a: `매출 자료 확인과 현장 답사 뒤 양도인과 조건을 정하고, 양도양수 계약과 임대차 승계를 진행합니다. 그다음 ${name} 본사의 양수 승인 절차(교육 등)를 거쳐 인수인계합니다.` },
    ].filter(Boolean),
    relatedIds: [...new Set([cheap, best, ...pickList(ok, 4)].filter(Boolean).map(l => l.id))].slice(0, 4),
    cover: localCover(arr, brandArr, key), body };
}
function localGuide(start) {
  const month = DATE.slice(0, 7); const order = FOCUS.map((_, i) => FOCUS[(start + i) % FOCUS.length]); const days = d => d ? (Date.parse(DATE) - Date.parse(d)) / 864e5 : 999;
  const lastOf = base => existing.filter(x => x.guideKey === base || String(x.guideKey || '').startsWith(base + ':20')).map(x => String(x.date || '').slice(0, 10)).sort().pop() || '';
  // 1) 이 시간대 브랜드의 안 쓴 지역 → 2) 다른 집중 브랜드의 안 쓴 지역 → 3) 4주 지난 지역(매장 3곳 이상)을 새 숫자로, 제목에 'n월' 표기
  for (const m of [null, month]) for (const f of order) for (const t of localTargets(f.slug)) {
    const baseKey = `local:${f.slug}:${t.r}`; const key = m ? `${baseKey}:${m}` : baseKey; if (usedKeys.has(key)) continue;
    if (m && (t.a.length < 3 || days(lastOf(baseKey)) < 28)) continue;
    const post = localPost(f, t, key, m); if (!post) continue;
    const c = checkV2(post); if (!c.ok) { console.log('기준 v2 미달로 건너뜀:', key, '—', c.err.join(' / ')); continue; }
    console.log(`기준 v2 통과: ${key} — ${c.len}자, 소제목 ${c.h2}개, 대표 키워드 ${c.kc}회`); usedCovers.add(post.cover); return post;
  }
  return null;
}

// ---------- 심화 글 (2026-12-31부터): 질문 하나를 끝까지 다루는 글, 2,500자 이상 ----------
function deepGuide() {
  const topics = deepTopics({ L, fmtWon, fmtMan, fmtNum, asOf }).filter(t => !usedKeys.has(t.key));
  console.log(`남은 심화 주제 ${topics.length}개`);
  for (const t of topics) {
    let d; try { d = t.build(); } catch (e) { console.log('건너뜀:', t.key, '—', e.message); continue; }
    const post = { key: t.key, category: t.cat, rules: 'v2', ...d }; const c = checkV2(post, 2500);
    if (/권리금|undefined|NaN|null/.test(post.title + post.desc + post.body + JSON.stringify(post.faq))) c.err.push('쓰면 안 되는 낱말이나 빈 숫자');
    if (c.err.length) { console.log('기준 미달로 건너뜀:', t.key, '—', c.err.join(' / ')); continue; }
    const slug = t.cover.startsWith('brand:') ? t.cover.slice(6) : null; const pics = slug ? pickList(L.filter(l => l.brandSlug === slug), 60).flatMap(l => l.images?.slice(0, 1) || []) : [];
    post.cover = pics.find(x => !usedCovers.has(x)) || coverFor(slug ? 'brand' : t.cover, 'img/og/brand.jpg');
    console.log(`기준 통과: ${t.key} — ${c.len}자, 소제목 ${c.h2}개, 대표 키워드 ${c.kc}회`); return post;
  }
  return null;
}

// ---------- 발행 ----------
const MAKERS = [brandGuide, kwGuide, regionGuide];
const out = [];
const slots = [9, 13, 18]; // 발행 시각(KST)
for (let i = 0; i < COUNT; i++) {
  const start = SLOT != null ? Number(SLOT) + i : (existing.filter(p => p.generator === 'guide-v1').length + i);
  let post = null;
  if (GCFG.mode === 'deep') post = deepGuide();
  else if (LOCAL_MODE) post = localGuide(start % FOCUS.length);
  else for (let k = 0; k < MAKERS.length && !post; k++) post = MAKERS[(start + k) % MAKERS.length]();
  if (!post) { console.log('발행할 새 주제가 없습니다.'); break; }
  usedKeys.add(post.key);
  const hour = slots[(SLOT != null ? Number(SLOT) : i) % 3];
  const date = args.includes('--now') ? new Date(Date.now() + 9 * 3600e3 - i * 20 * 60e3).toISOString().slice(0, 19) + '+09:00' : `${DATE}T${String(hour).padStart(2, '0')}:${String(5 + i).padStart(2, '0')}:00+09:00`;
  const slug = `${DATE}-${post.key.replace(/[:/\s]+/g, '-').replace(/[^\w가-힣-]/g, '')}`.slice(0, 80);
  const doc = { slug, title: post.title, desc: post.desc, date, category: post.category, author: `${SITE.name} 편집팀`, keywords: post.keywords, cover: post.cover, ...(post.relatedIds?.length ? { relatedIds: post.relatedIds } : {}), ...(post.summary ? { summary: post.summary } : {}), ...(post.rules ? { rules: post.rules } : {}), faq: post.faq, body: post.body, status: 'published', generator: 'guide-v1', guideKey: post.key };
  fs.writeFileSync(path.join(DIR, `${slug}.json`), JSON.stringify(doc, null, 1)); out.push(slug);
  console.log('발행:', post.category, '|', post.title);
}
console.log(`${out.length}편 발행`);
