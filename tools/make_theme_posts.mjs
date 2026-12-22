// 테마 키워드(초보창업·여성창업·시니어창업) 창업 인사이트 글 — 테마 페이지와 같은 기준(src/lib/picks.mjs THEME_RULES)으로 고른 매장 숫자로 씁니다.
// usage: CU_DATA_DIR=<운영 데이터 내보낸 폴더> node tools/make_theme_posts.mjs [--date 발행일] [--asof 숫자 기준일] [--out content/posts]
// 글 구조는 창업 인사이트 기준 v2(첫 문단 직답 → 한눈에 보기 → 질문형 소제목 → 자주 묻는 질문)를 따릅니다.
import fs from 'node:fs';
import path from 'node:path';
import { THEMES, BUDGETS } from '../src/data.mjs';
import { fmtWon, fmtMan, fmtNum } from '../src/lib/text.mjs';
import { themeItems, THEME_DETAIL, laborOf } from '../src/lib/picks.mjs';

const args = process.argv.slice(2); const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const DATE = opt('--date', new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10));
const OUT = path.resolve(opt('--out', 'content/posts'));
const DATA = process.env.CU_DATA_DIR || 'src/data';
const asOf = opt('--asof', DATE).replace(/-/g, '.'); // 숫자 기준일(운영 데이터를 내보낸 날)
const all = JSON.parse(fs.readFileSync(path.join(DATA, 'listings.json'), 'utf-8'));
const L = all.filter(l => l.status === 'active' && !l.sample && !l.canonicalId && !l.duplicateOf);
const byTheme = L.reduce((m, l) => { if (l.theme) (m[l.theme] ||= []).push(l); return m; }, {});
const ctx = { listings: L, byTheme };

const avg = (a, k) => { const v = a.map(x => x[k]).filter(n => typeof n === 'number' && n > 0); return v.length ? Math.round(v.reduce((s, n) => s + n, 0) / v.length) : null; };
const med = (a, k) => { const v = a.map(x => x[k]).filter(n => typeof n === 'number' && n > 0).sort((x, y) => x - y); const i = v.length >> 1; return v.length ? (v.length % 2 ? v[i] : Math.round((v[i - 1] + v[i]) / 2)) : null; };
const won = n => n == null ? '문의' : fmtWon(n); const man = n => n == null ? '문의' : fmtMan(n);
const group = (a, f) => Object.entries(a.reduce((m, l) => { const k = f(l); if (k) (m[k] ||= []).push(l); return m; }, {})).sort((x, y) => y[1].length - x[1].length);
const months = a => { const p = med(a, 'premium'), f = avg(a, 'profit'); return p && f ? Math.round(p / f) : null; };
const enc = s => encodeURIComponent(s);

const TOPICS = {
  beginner: {
    kw: '초보창업', title: n => `초보창업 추천 업종·브랜드 ${DATE.slice(0, 4)} — 운영 중 매장 ${fmtNum(n)}곳 숫자로 비교`,
    keywords: ['초보창업', '초보 창업', '초보창업 추천', '초보창업 아이템', '초보창업 업종', '초보 창업 프랜차이즈', '처음 창업'],
    open: a => `초보창업은 본사 매뉴얼이 있는 소형 프랜차이즈 매장을 운영 중인 상태로 인수하면 매출을 확인한 뒤 시작할 수 있습니다. ${asOf} 기준 창업가이드 초보창업 추천 매장 ${fmtNum(a.length)}곳의 창업비용 중간값은 ${won(med(a, 'premium'))}(임대보증금 별도), 평균 월수익(세전)은 ${man(avg(a, 'profit'))}입니다.`,
    how: '처음 창업하는 분이 메뉴 개발이나 운영 방식을 새로 만들지 않아도 되도록 본사 교육과 매뉴얼이 있는 프랜차이즈만 골랐습니다. 업종은 메뉴와 조리가 단순한 소형 카페·테이크아웃·베이커리·아이스크림·분식·죽으로 좁혔고, 첫 매장 예산을 고려해 창업비용 2억원 미만, 운영 결과를 확인할 수 있도록 월수익(세전) 300만원 이상인 매장만 넣었습니다.',
    extraQ: { h: '신규 가맹과 양도양수 중 무엇이 초보에게 맞나요?', body: ['신규 가맹은 입지와 인테리어를 새로 정하는 대신 실제 매출은 문을 연 뒤에야 알 수 있습니다. 양도양수는 운영 중인 매장의 POS·카드 매출과 부가세 신고 자료를 계약 전에 맞춰 볼 수 있어 숫자를 근거로 결정하기 쉽습니다.', '', '| 구분 | 신규 가맹 | 양도양수 |', '|---|---|---|', '| 매출 확인 | 오픈 후 | 계약 전 자료로 확인 |', '| 공사 기간 | 필요 | 대부분 없음 |', '| 본사 절차 | 가맹 계약·교육 | 양수인 승인·교육 |', '', '진행 순서와 계약 때 확인할 것은 [양도양수 창업이란?](/blog/2026-11-16-kw-transfer/) 글에 정리했습니다.'] },
    faq: a => [
      { q: '초보창업 추천 업종은 무엇인가요?', a: `${asOf} 기준 초보창업 추천 매장은 ${group(a, l => l.kind2).slice(0, 3).map(([k, x]) => `${k} ${fmtNum(x.length)}곳`).join(', ')} 순으로 많습니다. 메뉴가 단순하고 본사가 재료와 교육을 제공하는 업종입니다.` },
      { q: '초보창업 비용은 얼마나 드나요?', a: `추천 매장의 창업비용 중간값은 ${won(med(a, 'premium'))}이고 임대보증금은 따로 듭니다. 본사 양수 교육비와 첫 달 운영자금도 함께 준비하는 것이 안전합니다.` },
      { q: '초보창업 추천 브랜드는 어디인가요?', a: `매장이 많은 브랜드는 ${group(a, l => l.brand).slice(0, 4).map(([k, x]) => `${k}(${fmtNum(x.length)}곳)`).join(', ')}입니다. 브랜드 페이지에서 매장별 창업비용과 월매출을 비교할 수 있습니다.` },
      { q: '처음 창업하면 매장에 얼마나 있어야 하나요?', a: '인수 직후 몇 달은 점주가 직접 근무하며 직원과 단골, 거래처를 익히는 경우가 많습니다. 표시된 월수익은 점주 인건비를 빼기 전 금액이라 직접 근무 시간에 따라 실제로 남는 돈이 달라집니다.' },
    ],
  },
  women: {
    kw: '여성창업', title: n => `여성창업 추천 업종·브랜드 ${DATE.slice(0, 4)} — 소수 인원으로 운영하는 매장 ${fmtNum(n)}곳 비교`,
    keywords: ['여성창업', '여성 창업', '여성창업 추천', '여성창업 아이템', '여성 1인 창업', '여성 소자본 창업', '여성창업 업종'],
    open: a => `여성창업은 혼자 또는 소수 인원으로 운영할 수 있는지를 먼저 보는 경우가 많습니다. ${asOf} 기준 창업가이드에서 월 인건비 500만원 이하로 운영되는 카페·디저트·뷰티 업종 여성창업 추천 매장은 ${fmtNum(a.length)}곳이며, 창업비용 중간값은 ${won(med(a, 'premium'))}(임대보증금 별도), 평균 월수익(세전)은 ${man(avg(a, 'profit'))}입니다.`,
    how: '창업가이드 매장 정보에는 월지출 가운데 인건비가 따로 적혀 있습니다. 여성창업 추천 매장은 카페·테이크아웃·베이커리·아이스크림·디저트·뷰티 업종 중 월 인건비가 500만원 이하인 매장, 곧 점주가 직접 근무하면서 아르바이트 1~2명과 함께 운영하는 규모의 매장입니다. 월수익(세전)이 300만원 미만인 매장은 뺐습니다.',
    extraQ: { h: '인건비가 적은 매장은 무엇이 다른가요?', body: a0 => { const K = ['소형카페', '아이스크림/도넛']; const a = a0.filter(l => K.includes(l.kind2)); const big = L.filter(l => K.includes(l.kind2) && laborOf(l) > 500 && l.profit >= 300); return [`같은 업종이라도 인건비가 적은 매장은 매출 규모가 작은 대신 점주가 근무하는 시간이 깁니다. 아래 표는 ${asOf} 기준 소형카페·아이스크림 업종을 인건비 500만원 기준으로 나눈 것입니다.`, '', '| 구분 | 매장 수 | 평균 월매출 | 평균 월 인건비 | 평균 월수익(세전) |', '|---|---|---|---|---|', `| 인건비 500만원 이하(여성창업 추천) | ${fmtNum(a.length)}곳 | ${man(avg(a, 'sales'))} | ${man(Math.round(a.reduce((s, l) => s + laborOf(l), 0) / a.length))} | ${man(avg(a, 'profit'))} |`, `| 같은 업종, 인건비 500만원 초과 | ${fmtNum(big.length)}곳 | ${man(avg(big, 'sales'))} | ${man(Math.round(big.reduce((s, l) => s + laborOf(l), 0) / Math.max(1, big.length)))} | ${man(avg(big, 'profit'))} |`, '', '직접 근무할 수 있는 시간이 정해져 있다면 인건비가 큰 매장을 인수한 뒤 근무표를 바꾸는 것보다, 처음부터 운영 인원이 적은 매장을 고르는 편이 계산이 단순합니다.']; } },
    faq: a => [
      { q: '여성창업 추천 업종은 무엇인가요?', a: `${asOf} 기준 여성창업 추천 매장은 ${group(a, l => l.kind2).slice(0, 3).map(([k, x]) => `${k} ${fmtNum(x.length)}곳`).join(', ')} 순으로 많습니다. 영업시간이 일정하고 소수 인원으로 운영되는 업종입니다.` },
      { q: '여성 혼자 운영할 수 있는 매장이 있나요?', a: `추천 매장의 평균 월 인건비는 ${man(Math.round(a.reduce((s, l) => s + laborOf(l), 0) / a.length))}로 점주와 아르바이트 1~2명이 운영하는 규모입니다. 점주 근무 시간을 늘리면 인건비를 더 줄일 수 있습니다.` },
      { q: '여성창업 비용은 얼마나 드나요?', a: `추천 매장의 창업비용 중간값은 ${won(med(a, 'premium'))}이며 가장 낮은 매장은 ${won(Math.min(...a.map(l => l.premium).filter(Boolean)))}부터 있습니다. 임대보증금은 따로 듭니다.` },
      { q: '매장을 볼 때 무엇을 확인해야 하나요?', a: '마감 시간대의 주변 환경과 동선, 혼자 감당할 수 있는 업무량, 아르바이트 구인 여건을 현장에서 확인하세요. 담당 창업전문가가 답사에 동행합니다.' },
    ],
  },
  senior: {
    kw: '시니어창업', title: n => `시니어창업 추천 업종·브랜드 ${DATE.slice(0, 4)} — 50대·60대 창업 매장 ${fmtNum(n)}곳 비교`,
    keywords: ['시니어창업', '시니어 창업', '50대 창업', '60대 창업', '은퇴 후 창업', '시니어창업 추천', '노후 창업'],
    open: a => `시니어창업은 조리 부담이 적고 본사 공급 체계가 갖춰진 업종이 많이 선택됩니다. ${asOf} 기준 창업가이드 시니어창업 추천 매장은 본사가 완제품·반조리 재료를 공급하는 베이커리·아이스크림·죽 프랜차이즈 ${fmtNum(a.length)}곳이며, 창업비용 중간값은 ${won(med(a, 'premium'))}(임대보증금 별도), 평균 월수익(세전)은 ${man(avg(a, 'profit'))}입니다.`,
    how: '은퇴 후 창업은 체력 부담과 운영 난이도가 먼저입니다. 시니어창업 추천 매장은 본사가 완제품이나 반조리 재료를 공급해 메뉴 개발과 복잡한 조리가 적은 베이커리·아이스크림·죽·건강식품 프랜차이즈 가운데 월수익(세전) 300만원 이상인 매장입니다. 가족이 함께 근무하는 매장도 많은 업종입니다.',
    extraQ: { h: '은퇴 자금으로 창업할 때 얼마를 따로 두어야 하나요?', body: a => [`창업비용 외에 임대보증금, 본사 양수 교육비, 첫 달 월세와 3~6개월 운영자금을 함께 준비하는 것이 안전합니다. ${asOf} 기준 추천 매장의 평균 월매출은 ${man(avg(a, 'sales'))}입니다.`, '', '| 항목 | 내용 |', '|---|---|', '| 창업비용 | 창업가이드 표시 금액(임대보증금 제외) |', '| 임대보증금 | 매장마다 다름, 담당자 안내 |', '| 본사 절차 비용 | 양수 교육비·승계 수수료 등 |', '| 운영자금 | 월 지출의 3~6개월치 권장 |', '', '자세한 계산법은 [창업비용 구성 한눈에](/blog/2026-11-18-kw-cost/) 글을 참고하세요.'] },
    faq: a => [
      { q: '50대·60대 시니어창업 추천 업종은 무엇인가요?', a: `${asOf} 기준 시니어창업 추천 매장은 ${group(a, l => l.kind2).slice(0, 3).map(([k, x]) => `${k} ${fmtNum(x.length)}곳`).join(', ')} 순으로 많습니다. 본사 공급 체계가 있어 조리 부담이 적은 업종입니다.` },
      { q: '시니어창업 추천 브랜드는 어디인가요?', a: `매장이 많은 브랜드는 ${group(a, l => l.brand).slice(0, 3).map(([k, x]) => `${k}(${fmtNum(x.length)}곳)`).join(', ')}입니다.` },
      { q: '시니어창업 비용은 얼마나 드나요?', a: `추천 매장의 창업비용 중간값은 ${won(med(a, 'premium'))}이고 임대보증금은 따로 듭니다. 은퇴 자금 안에서 운영자금까지 남겨 두고 예산을 정하세요.` },
      { q: '키오스크·배달앱 운영이 어렵지 않을까요?', a: '대부분의 프랜차이즈는 양수인 교육에서 포스·키오스크·배달앱 사용법을 함께 알려 줍니다. 인수 전 기존 점주에게 하루 운영 흐름을 직접 보고 배우는 기간을 계약 조건에 넣는 것도 방법입니다.' },
    ],
  },
};

function makePost(slug) {
  const T = TOPICS[slug]; const theme = THEMES.find(t => t.slug === slug); const a = themeItems(theme, ctx);
  if (a.length < 20) { console.log(`${T.kw}: 매장 ${a.length}곳, 글을 건너뜁니다.`); return null; }
  const kinds = group(a, l => l.kind2), brands = group(a, l => l.brand), sidos = group(a, l => l.sido), gugun = group(a, l => l.sido && l.gugun ? `${l.sido} ${l.gugun}` : '');
  const budgets = BUDGETS.map(b => [b, a.filter(l => l.premium >= b.min && l.premium < b.max)]).filter(([, x]) => x.length);
  const topB = budgets.slice().sort((x, y) => y[1].length - x[1].length)[0];
  const lowest = a.filter(l => l.premium).sort((x, y) => x.premium - y.premium)[0];
  const m = months(a);
  const extra = typeof T.extraQ.body === 'function' ? T.extraQ.body(a) : T.extraQ.body;
  const body = [
    T.open(a), '',
    '## 한눈에 보기',
    `- 공개 매장 ${fmtNum(a.length)}곳, ${kinds[0][0]} ${fmtNum(kinds[0][1].length)}곳이 가장 많습니다(${asOf} 기준).`,
    `- 매장이 많은 브랜드는 ${brands.slice(0, 3).map(([k, x]) => `${k} ${fmtNum(x.length)}곳`).join(', ')}입니다.`,
    `- 창업비용은 ${won(lowest?.premium)}부터이며, ${topB[0].name} 구간이 ${fmtNum(topB[1].length)}곳으로 가장 많습니다.`,
    m ? `- 창업비용 중간값은 평균 월수익의 약 ${m}개월치입니다(세금·보증금 제외 단순 계산).` : null,
    '',
    `## ${T.kw} 추천 매장은 어떻게 골랐나요?`,
    T.how, '',
    `선정 기준: ${THEME_DETAIL[slug].rule}. 기준에 맞는 매장 전체는 [${theme.name} 추천 매장](/theme/${slug}/)에서 매장별로 볼 수 있습니다.`, '',
    `## 어떤 업종이 많이 선택되나요?`,
    `${asOf} 기준 추천 매장을 업종별로 나눈 숫자입니다.`, '',
    '| 업종 | 매장 수 | 평균 월매출 | 평균 월수익(세전) | 창업비용 중간값 |', '|---|---|---|---|---|',
    ...kinds.slice(0, 6).map(([k, x]) => `| ${k} | ${fmtNum(x.length)}곳 | ${man(avg(x, 'sales'))} | ${man(avg(x, 'profit'))} | ${won(med(x, 'premium'))} |`), '',
    `${kinds[0][0]} 매장이 전체의 ${Math.round(kinds[0][1].length / a.length * 100)}%를 차지합니다.${kinds.filter(([, x]) => x.length >= 10).length > 1 ? ` 매장 10곳 이상인 업종 가운데 평균 월수익은 ${kinds.filter(([, x]) => x.length >= 10).sort((x, y) => (avg(y[1], 'profit') || 0) - (avg(x[1], 'profit') || 0))[0][0]} 업종이 가장 높습니다.` : ''}`, '',
    `## 매장이 많은 브랜드는 어디인가요?`,
    '브랜드 이름을 누르면 그 브랜드의 매장별 창업비용·월매출을 볼 수 있습니다.', '',
    '| 브랜드 | 매장 수 | 평균 월매출 | 평균 월수익(세전) | 창업비용 중간값 |', '|---|---|---|---|---|',
    ...brands.slice(0, 8).map(([k, x]) => `| ${x[0].brandSlug ? `[${k}](/brand/${x[0].brandSlug}/)` : k} | ${fmtNum(x.length)}곳 | ${man(avg(x, 'sales'))} | ${man(avg(x, 'profit'))} | ${won(med(x, 'premium'))} |`), '',
    `## 예산은 얼마부터 가능한가요?`,
    `창업비용(임대보증금 제외) 구간별 추천 매장 수입니다. 가장 낮은 매장은 ${lowest ? `[No.${lowest.id}](/listing/${lowest.id}/) ${[lowest.sido, lowest.gugun].filter(Boolean).join(' ')} ${lowest.brand || ''}, ${won(lowest.premium)}` : '문의'}입니다.`, '',
    '| 창업비용 | 매장 수 | 평균 월매출 | 평균 월수익(세전) |', '|---|---|---|---|',
    ...budgets.map(([b, x]) => `| [${b.name}](/budget/${b.slug}/) | ${fmtNum(x.length)}곳 | ${man(avg(x, 'sales'))} | ${man(avg(x, 'profit'))} |`), '',
    `## 어느 지역에 매장이 많나요?`,
    `시·도별로는 ${sidos.slice(0, 4).map(([k, x]) => `[${k}](/region/${enc(k)}/) ${fmtNum(x.length)}곳`).join(', ')} 순입니다. 구·시 단위로는 ${gugun.slice(0, 6).map(([k, x]) => `[${k}](/region/${enc(x[0].sido)}/${enc(x[0].gugun)}/) ${fmtNum(x.length)}곳`).join(', ')}에 많습니다.`, '',
    `## ${T.extraQ.h}`,
    ...extra, '',
    `## 계약 전에 무엇을 확인해야 하나요?`,
    ...THEME_DETAIL[slug].check.map(c => `- ${c}`),
    '- 최근 6개월 이상 매출 자료(POS·카드 매출·부가세 신고)가 서로 맞는지',
    '- 임대차 남은 기간과 건물주 동의, 본사 양수인 승인 조건', '',
    `> 이 글의 숫자는 ${asOf} 창업가이드에 공개된 매장 기준이며, 매장이 새로 등록되거나 거래되면 달라질 수 있습니다. 창업비용은 임대보증금을 제외한 금액이고 월수익은 점주 인건비를 빼기 전 세전 금액입니다.`, '',
    `지역·예산·운영 방식을 남겨 주시면 담당 창업전문가가 조건에 맞는 운영 중 매장을 추려 연락드립니다. [창업 의뢰하기](/inquiry/)`,
  ].filter(x => x !== null).join('\n');
  const faq = T.faq(a);
  // 기준 v2 간이 점검: 분량·소제목 수·대표 키워드 횟수
  const text = (body + faq.map(f => f.q + f.a).join('')).replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[|#>*-]/g, ' ');
  const len = text.replace(/\s/g, '').length, h2 = (body.match(/^## /gm) || []).length + 1, kc = text.split(T.kw).length - 1;
  console.log(`${T.kw}: 매장 ${a.length}곳, ${len}자, 소제목 ${h2}개, 대표 키워드 ${kc}회`);
  const top = brands.slice(0, 4).map(([, x]) => x.find(l => !l.noPhoto && l.images?.length) || x[0]);
  return {
    slug: `${DATE}-theme-${slug}`, title: T.title(a.length),
    desc: T.open(a).slice(0, 150), date: `${DATE}T11:05:00+09:00`, category: '테마별 창업 가이드', author: '창업가이드 편집팀',
    keywords: T.keywords, cover: top.find(l => l.images?.length)?.images[0] || 'img/og/default.jpg', relatedIds: top.map(l => String(l.id)), rules: 'v2',
    faq, status: 'published', generator: 'theme-v1', guideKey: `theme:${slug}`, body,
  };
}

fs.mkdirSync(OUT, { recursive: true });
for (const s of Object.keys(TOPICS)) { const p = makePost(s); if (!p) continue; fs.writeFileSync(path.join(OUT, `${p.slug}.json`), JSON.stringify(p, null, 1)); console.log('작성:', p.title); }
