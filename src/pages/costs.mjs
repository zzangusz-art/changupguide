// 브랜드별 창업비용 페이지: 본사 안내 · 정보공개서 · 인수 비용을 한 화면에서 비교
import { SITE } from '../data.mjs';
import { layout, esc, u, abs, ICONS, listingCard, breadcrumb, faqBlock, ctaBand, brandLogoImg } from '../lib/html.mjs';
import { medOf } from '../lib/charts.mjs';
import { leadForm } from '../lib/lead.mjs';
import { BRAND_COSTS, FTC_LIST } from '../data/brand-costs.mjs';

const n = v => v.toLocaleString('ko-KR');
const won = v => { const e = Math.floor(Math.round(v) / 10000), r = Math.round(v) % 10000; return [e && `${n(e)}억`, r && `${n(r)}만`].filter(Boolean).join(' ') + '원'; };
const man = v => typeof v === 'string' ? esc(v) : won(v);
const day = d => { const [y, m, dd] = d.split('-').map(Number); return `${y}년 ${m}월 ${dd}일`; };
const quart = (arr, k, q) => { const v = arr.map(l => l[k]).filter(Boolean).sort((a, b) => a - b); return v.length ? v[Math.min(v.length - 1, Math.floor(v.length * q))] : 0; };
const pyeong = f => Math.round(f.total / (f.m2 / 3.3));
const ftcDate = f => f.updated ? `최종등록일 ${day(f.updated)}` : `${day(f.open)} 공개본`;
const ext = (href, t) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(t)}</a>`;
const sec = (id, h, body) => `<section class="cost-sec" id="${id}"><h2 class="h2">${esc(h)}</h2>${body}</section>`;
const simple = (head, rows, foot) => `<div class="tbl-wrap"><table class="tbl cost-tbl"><thead><tr>${head.map((h, i) => `<th scope="col"${i && i < head.length ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => i ? `<td class="num">${c}</td>` : `<th scope="row">${c}</th>`).join('')}</tr>`).join('')}</tbody>${foot ? `<tfoot><tr>${foot.map((c, i) => i ? `<td class="num">${c}</td>` : `<th scope="row">${c}</th>`).join('')}</tr></tfoot>` : ''}</table></div>`;

const GROUP_PAGE = { cafe: ['/cost/cafe/', '카페 창업비용 비교'], burger: ['/cost/burger/', '햄버거 창업비용 비교'] };

// ---- 비교표: 프랜차이즈 전체 · 카페 · 햄버거 ----
const COMPARE_DATE = '2026-12-29';
function compareCosts(ctx) {
  const all = Object.entries(BRAND_COSTS).filter(([s]) => ctx.byBrand[s]?.length).map(([slug, c]) => { const arr = ctx.byBrand[slug]; return { slug, c, f: c.ftc, name: slug === 'bonjuk' ? '본죽&비빔밥' : ctx.brandNames[slug], arr, mid: medOf(arr, 'premium'), cnt: arr.filter(l => l.premium).length }; }).sort((a, b) => a.f.total - b.f.total);
  if (all.length < 3) return [];
  const fit = (...x) => simple(...x).replace('cost-tbl', 'cost-tbl cost-tbl--fit');
  const link = r => `<a href="${u(`/brand/${r.slug}/cost/`)}">${esc(r.name)}</a>`;
  const t1 = rows => fit(['브랜드', '신규 비용', '평균 월매출', '인수 중간값'], rows.map(r => [`${link(r)}<br><small>약 ${Math.round(r.f.m2 / 3.3)}평 기준</small>`, won(r.f.total), `${won(r.f.sales / 12)}${r.f.year !== 2025 ? `<br><small>${r.f.year}년</small>` : ''}`, r.cnt >= 5 ? `${won(r.mid)}<br><small>${n(r.cnt)}곳</small>` : '-']));
  const t2 = rows => fit(['브랜드', '가맹비', '교육비', '본사 보증금', '3.3㎡당'], rows.map(r => [link(r), r.f.fee ? man(r.f.fee) : '0원', r.f.edu ? man(r.f.edu) : '0원', r.f.deposit ? man(r.f.deposit) : '없음', won(pyeong(r.f))]));
  const t3 = rows => fit(['브랜드', '가맹점', '신규 개점', '계약 종료·해지', '명의 변경'], rows.map(r => [`${link(r)}${r.f.year !== 2025 ? `<br><small>${r.f.year}년 말</small>` : ''}`, n(r.f.stores[2]) + '곳', n(r.f.opened) + '곳', n(r.f.closed) + '곳', n(r.f.renamed) + '곳']));
  const src = `<p class="cost-note">신규 비용은 ${ext(FTC_LIST, '공정거래위원회 정보공개서')}의 가맹점사업자 부담금이며 브랜드마다 기준 면적이 다릅니다. 점포 임대보증금은 따로 준비해야 합니다. 평균 월매출은 정보공개서의 연평균 매출을 12로 나눈 값이고 순수익이 아닙니다. 인수 중간값은 창업가이드 등록 매장의 창업비용(임대보증금 별도)입니다.</p>`;
  const by = g => all.filter(r => r.c.group === g);
  const low = all[0], high = [...all].sort((a, b) => b.f.sales - a.f.sales)[0];
  const page = ({ path, h1, title, desc, lead, body, faq, keywords, crumb, list }) => ({ path, priority: 0.9, changefreq: 'weekly', html: layout({ title: `${title} — 창업가이드`, desc, path, active: 'cost', type: 'article', keywords,
    ld: [{ '@context': 'https://schema.org', '@type': 'Article', headline: title.split(' | ')[0], description: desc, datePublished: COMPARE_DATE, dateModified: COMPARE_DATE, inLanguage: 'ko-KR', mainEntityOfPage: abs(path), image: abs('/img/og/brand.jpg'), author: { '@type': 'Organization', name: SITE.name, url: abs('/') }, publisher: { '@id': abs('/#org') }, citation: [FTC_LIST] }, { '@context': 'https://schema.org', '@type': 'ItemList', name: h1.replace(/<[^>]+>/g, ''), itemListElement: list.map((r, i) => ({ '@type': 'ListItem', position: i + 1, name: `${r.name} 창업비용`, url: abs(`/brand/${r.slug}/cost/`) })) }],
    body: `<div class="wrap">${breadcrumb(crumb)}<article class="cost" style="padding-top:6px"><p class="eyebrow">창업비용 비교</p><h1 class="h1">${h1}</h1><p class="cost-meta">자료 확인일 <time datetime="${COMPARE_DATE}">${day(COMPARE_DATE)}</time> · 정리 ${esc(SITE.name)}</p><div class="summary-box" style="margin-top:16px"><p style="font-weight:700;margin:0">${esc(lead)}</p></div>${body}<div class="hub-lead">${leadForm({ title: '예산만 알려주시면 맞는 매장을 추려드립니다' })}</div></article><section class="sec sec--tight">${faqBlock(faq)}</section></div>${ctaBand()}` }) });
  const more = here => `<section class="cost-sec"><h2 class="h2">이어서 볼 페이지</h2><div class="chips">${[['/cost/', '프랜차이즈 전체 비교'], ['/cost/cafe/', '카페 창업비용'], ['/cost/burger/', '햄버거 창업비용'], ['/budget/', '예산별 매장'], ['/theme/low-capital/', '소자본창업 매장'], ['/guide/', '창업 절차 8단계']].filter(([h]) => h !== here).map(([h, t]) => `<a class="chip" href="${u(h)}">${t}</a>`).join('')}</div></section>`;
  const home = { name: '홈', href: '/' }, root = { name: '창업비용 비교', href: '/cost/' };
  const out = [];
  out.push(page({ path: '/cost/', list: all, crumb: [home, root], h1: `프랜차이즈 <span class="hl">창업비용 비교</span>`,
    title: `프랜차이즈 창업비용 비교 2026 | 메가커피·써브웨이 등 ${all.length}개 브랜드 비용·가맹비·평균매출`,
    desc: `프랜차이즈 창업비용을 ${all.length}개 브랜드 표로 비교했습니다. 정보공개서 신규 비용, 가맹비·교육비, 평균 월매출, 운영 중인 매장의 인수 비용까지 ${day(COMPARE_DATE)} 확인 기준입니다.`,
    lead: `비교한 ${all.length}개 브랜드 가운데 정보공개서 기준 신규 비용이 가장 적은 곳은 ${low.name}(${low.f.m2}㎡ 기준 ${won(low.f.total)})이고, 평균 월매출이 가장 높은 곳은 ${high.name} ${won(high.f.sales / 12)}입니다. 기준 면적이 10평부터 107평까지 달라 총액만으로 순위를 매기면 안 됩니다.`,
    body: sec('compare', '브랜드별 신규 비용과 인수 비용', t1(all) + src)
      + sec('fee', '가맹비·교육비·본사 보증금', t2(all) + '<p>가맹비와 교육비는 본사에 내고 나면 보통 돌려받지 못하는 돈이고, 본사 보증금은 계약이 끝날 때 정산하는 돈입니다. 3.3㎡당 금액은 신규 비용을 기준 면적으로 나눈 값이라 크기가 다른 브랜드를 견줄 때 참고할 수 있습니다. 다만 매장이 작을수록 장비값의 비중이 커져 3.3㎡당 금액이 높아지기 쉽습니다.</p>')
      + sec('stores', '가맹점이 늘고 있는지, 주인이 자주 바뀌는지', t3(all) + '<p>명의 변경은 운영자가 바뀐 매장 수입니다. 신규 개점보다 명의 변경이 많은 브랜드는 새 자리를 찾기보다 기존 매장을 넘겨받는 길이 더 넓다고 볼 수 있습니다.</p>')
      + sec('plus', '표에 없는 돈까지 더해야 총 창업비용입니다', `<ul class="cost-list"><li>점포 임대보증금과 첫 달 월세</li><li>점포를 얻을 때 드는 비용(중개 보수, 앞선 임차인에게 주는 시설·영업 대가)</li><li>전기 증설, 냉난방, 철거, 소방 공사</li><li>초도 물품과 개점 홍보비</li><li>매출이 자리 잡을 때까지 버틸 운영자금</li></ul><p>운영 중인 매장을 인수하면 인테리어와 장비를 그대로 쓰기 때문에 새로 드는 공사비가 줄어듭니다. 대신 시설이 낡았다면 교체 비용을, 프랜차이즈라면 본사 양수 승인과 교육비를 따로 확인해야 합니다.</p>`) + more('/cost/'),
    faq: [
      { q: '프랜차이즈 창업비용은 평균 얼마인가요?', a: `브랜드와 매장 크기에 따라 차이가 커서 평균 하나로 말하기 어렵습니다. 정보공개서 기준으로 10평 안팎의 저가 커피는 7,307만~8,716만원, 20평 맘스터치는 1억 3,675만원, 30평 파리바게뜨는 2억 8,060만원, 45평 투썸플레이스는 3억 980만원입니다. 임대보증금은 별도입니다.` },
      { q: '1억으로 시작할 수 있는 프랜차이즈가 있나요?', a: `정보공개서 신규 비용이 1억원 아래인 브랜드는 ${all.filter(r => r.f.total < 10000).map(r => `${r.name}(${won(r.f.total)})`).join(', ')}입니다. 여기에 점포 임대보증금과 추가 공사비가 더해지므로 실제로 필요한 자금은 1억원을 넘을 수 있습니다.` },
      { q: '신규 창업과 매장 인수 중 어느 쪽이 비용이 덜 드나요?', a: '브랜드마다 다릅니다. 매출이 이미 나오는 매장은 신규 비용보다 비싸게 넘겨받는 경우가 많고, 대신 계약 전에 실제 매출을 확인할 수 있습니다. 위 표에서 신규 비용과 인수 중간값을 같은 줄에서 비교해 보세요.' },
      { q: '정보공개서는 어디에서 볼 수 있나요?', a: '공정거래위원회 가맹사업거래 누리집의 정보공개서 열람 메뉴에서 영업표지로 검색하면 됩니다. 가맹본부는 계약 14일 전(변호사나 가맹거래사의 자문을 받으면 7일 전)까지 정보공개서를 가맹 희망자에게 주어야 합니다.' },
    ], keywords: ['프랜차이즈 창업비용', '프랜차이즈 창업 비용', '창업비용 비교', '가맹비 비교', '1억 창업'] }));
  const cafe = by('cafe');
  if (cafe.length >= 3) {
    const cl = ctx.listings.filter(l => ['소형카페', '테이크아웃커피', '커피전문점/대형커피'].includes(l.kind2) && l.premium);
    const small = cl.filter(l => l.kind2 !== '커피전문점/대형커피'), big = cl.filter(l => l.kind2 === '커피전문점/대형커피');
    const span = a => `${won(quart(a, 'premium', .25))}~${won(quart(a, 'premium', .75))}`;
    out.push(page({ path: '/cost/cafe/', list: cafe, crumb: [home, root, { name: '카페', href: '/cost/cafe/' }], h1: `카페 <span class="hl">창업비용</span>`,
      title: `카페 창업비용 2026 | ${cafe.map(r => r.name.replace('커피', '').replace('플레이스', '')).join('·')} 비용·가맹비·평균매출 비교`,
      desc: `카페 창업비용을 저가 커피 4개 브랜드와 투썸플레이스로 비교했습니다. 정보공개서 신규 비용, 가맹비, 평균 월매출, 등록 매장 ${n(cl.length)}곳의 인수 비용을 함께 정리했습니다.`,
      lead: `10평 안팎의 저가 커피 매장을 새로 여는 비용은 정보공개서 기준 7,307만원에서 8,716만원 사이이고, 45평 투썸플레이스는 3억 980만원입니다. 모두 점포 임대보증금은 별도입니다.`,
      body: sec('compare', '커피 브랜드별 창업비용', t1(cafe) + src)
        + sec('fee', '카페 가맹비와 교육비', t2(cafe) + '<p>3.3㎡당 금액은 다섯 브랜드가 크게 다르지 않습니다. 총액 차이는 대부분 매장 크기에서 나옵니다. 그래서 브랜드를 고르기 전에 몇 평짜리 매장을 할지부터 정하는 편이 예산을 세우기 쉽습니다.</p>')
        + sec('takeover', '운영 중인 카페를 인수하면 얼마가 드나요?', simple(['매장 크기', '가운데 절반 범위', '중간값'], [[`소형·테이크아웃 카페<br><small>${n(small.length)}곳</small>`, span(small), won(medOf(small, 'premium'))], ...(big.length >= 10 ? [[`커피전문점·대형 카페<br><small>${n(big.length)}곳</small>`, span(big), won(medOf(big, 'premium'))]] : [])]) + `<p class="cost-note">창업가이드 등록 매장의 창업비용이며 임대보증금은 별도입니다.</p><p>저가 커피는 인수 비용이 신규 비용보다 큰 매장이 많습니다. 매출이 이미 나오는 자리를 넘겨받는 값이 들어 있기 때문입니다. 비용 차이만큼 확인된 매출이 있는지, 최근 12개월 자료로 따져 보세요.</p>`)
        + sec('personal', '개인 카페를 새로 열 때 계산할 항목', `<ul class="cost-list"><li><b>점포:</b> 임대보증금, 첫 달 월세, 중개 보수</li><li><b>공사:</b> 인테리어, 전기 증설, 급배수, 냉난방, 간판</li><li><b>장비:</b> 커피머신, 그라인더, 제빙기, 냉장·냉동고, 쇼케이스</li><li><b>준비물:</b> 원두·부자재 초도 물량, 포스와 키오스크, 식기와 포장재</li><li><b>운영자금:</b> 월세와 인건비를 몇 달 치 낼 수 있는 여유 자금</li></ul><p>개인 카페는 가맹비와 교육비가 없는 대신 메뉴 개발과 거래처를 직접 구해야 합니다. 장비는 새것과 중고의 가격 차가 커서 같은 평수라도 총액이 크게 달라집니다.</p>`) + more('/cost/cafe/'),
      faq: [
        { q: '카페 창업비용은 얼마나 드나요?', a: '정보공개서 기준 10평 안팎의 저가 커피 프랜차이즈는 7,307만~8,716만원, 45평 투썸플레이스는 3억 980만원입니다. 점포 임대보증금과 전기 증설 같은 추가 공사비는 별도입니다.' },
        { q: '가장 적은 비용으로 열 수 있는 커피 프랜차이즈는 어디인가요?', a: `비교한 ${cafe.length}개 브랜드 중에서는 ${cafe[0].name}(${won(cafe[0].f.total)})과 ${cafe[1].name}(${won(cafe[1].f.total)})의 정보공개서 금액이 가장 적고, 두 브랜드의 차이는 10만원이 되지 않습니다.` },
        { q: '카페 평균 매출은 얼마인가요?', a: `정보공개서 기준 가맹점 평균 월매출은 ${cafe.map(r => `${r.name} 약 ${won(r.f.sales / 12)}`).join(', ')}입니다. 투썸플레이스는 2024년, 나머지는 2025년 자료이며 순수익이 아닙니다.` },
        { q: '카페를 인수하면 신규 창업보다 싼가요?', a: `꼭 그렇지는 않습니다. 등록된 소형·테이크아웃 카페의 인수 비용 중간값은 ${won(medOf(small, 'premium'))}으로 저가 커피 신규 비용보다 ${medOf(small, 'premium') > 8700 ? '큽니다. 확인된 매출과 자리를 함께 넘겨받는 값이 들어 있습니다' : '크지 않습니다'}.` },
      ], keywords: ['카페 창업비용', '카페 창업 비용', '커피숍 창업비용', '저가커피 창업비용', '카페 프랜차이즈 비교'] }));
  }
  const burger = by('burger');
  if (burger.length >= 3) out.push(page({ path: '/cost/burger/', list: burger, crumb: [home, root, { name: '햄버거', href: '/cost/burger/' }], h1: `햄버거·샌드위치 <span class="hl">창업비용</span>`,
    title: `햄버거 창업비용 2026 | ${burger.map(r => r.name).join('·')} 비용·가맹비·평균매출 비교`,
    desc: `햄버거 가게 창업비용을 ${burger.map(r => r.name).join(', ')}로 비교했습니다. 매장 크기별 신규 비용, 가맹비, 평균 월매출과 운영 중인 매장의 인수 비용을 정리했습니다.`,
    lead: '맘스터치는 정보공개서 기준 20평 1억 3,675만원, 롯데리아는 본사 안내로 40평 2억 7,030만원, 써브웨이는 본사 안내로 25평 3억~3억 2천만원입니다. 점포 임대보증금은 모두 별도입니다.',
    body: sec('compare', '햄버거·샌드위치 브랜드 비교', t1(burger) + src + '<p>써브웨이의 정보공개서 금액은 약 107평 매장 기준이라 실제로 많이 여는 크기와 다릅니다. 써브웨이와 롯데리아는 본사가 평형별 비용을 따로 안내하므로 아래 표를 함께 보세요.</p>')
      + sec('official', '본사가 안내하는 평형별 비용', simple(['브랜드', '매장 크기', '비용'], burger.filter(r => r.c.official).flatMap(r => r.c.official.sizes.map((s, i) => [link(r), esc(s.replace(' 기준', '')), esc(r.c.official.total[i])]))) + '<p class="cost-note">부가세와 임대보증금은 별도입니다. 항목별 금액은 브랜드 이름을 누르면 볼 수 있습니다.</p>')
      + sec('fee', '가맹비와 본사 보증금', t2(burger) + '<p>롯데리아는 정보공개서에 보증금 1억 2,000만원이 적혀 있어 다른 브랜드보다 묶이는 돈이 많습니다. 본사 창업 안내에는 담보 7,000만원으로 나와 있으니, 어떤 방법으로 얼마를 맡겨야 하는지 본사에 확인하세요.</p>')
      + sec('check', '햄버거 가게는 이 점을 먼저 확인하세요', `<ul class="cost-list cost-list--check">${['튀김기와 그릴을 돌릴 전기·가스 용량이 되는 점포인지', '후드와 배기 시설, 기름 냄새 민원 이력', '점심 매출에만 기대는 상권인지, 저녁과 주말에도 손님이 있는지', '배달 매출에서 수수료와 배달비를 빼고 남는 금액', '주방과 카운터에 동시에 필요한 인원'].map(x => `<li>${ICONS.check}<span>${esc(x)}</span></li>`).join('')}</ul>`) + more('/cost/burger/'),
    faq: [
      { q: '햄버거 가게 창업비용은 얼마인가요?', a: '정보공개서 기준 맘스터치 20평은 1억 3,675만원입니다. 본사 안내 기준 롯데리아 40평은 2억 7,030만원, 써브웨이 25평은 3억~3억 2천만원입니다. 임대보증금은 별도입니다.' },
      { q: '맘스터치와 롯데리아 중 어디가 창업비용이 적나요?', a: '매장 크기부터 다릅니다. 맘스터치는 20평 기준 1억 3,675만원, 롯데리아는 40평 기준 2억 7,030만원입니다. 롯데리아는 1층 실면적 40평 이상이 입점 조건이라 점포를 구하는 비용도 더 듭니다.' },
      { q: '햄버거 프랜차이즈 평균 매출은 얼마인가요?', a: `정보공개서 기준 2025년 가맹점 평균 월매출은 ${burger.map(r => `${r.name} 약 ${won(r.f.sales / 12)}`).join(', ')}입니다. 매출이며 순수익이 아닙니다.` },
    ], keywords: ['햄버거 창업비용', '햄버거 가게 창업', '맘스터치 창업비용', '롯데리아 창업비용', '패스트푸드 창업'] }));
  return out;
}

export function costPages(ctx) {
  const out = [...compareCosts(ctx)];
  for (const [slug, c] of Object.entries(BRAND_COSTS)) {
    const arr = ctx.byBrand[slug]; if (!arr || !arr.length) continue; // 등록 매장이 없는 브랜드는 만들지 않는다
    const name = ctx.brandNames[slug]; const path = `/brand/${slug}/cost/`; const o = c.official, f = c.ftc;
    const priced = arr.filter(l => l.premium);
    const q1 = quart(arr, 'premium', .25), q3 = quart(arr, 'premium', .75), mid = medOf(arr, 'premium'), sMid = medOf(arr, 'sales');
    const regions = Object.keys(f.regionSales);
    const pick = [...arr].filter(l => l.premium && l.images?.length && !l.noPhoto).sort((a, b) => Math.abs(a.premium - mid) - Math.abs(b.premium - mid)).slice(0, 8);
    const posts = (ctx.posts || []).filter(p => String(p.title || '').includes(name) && !/^\d{4}-\d\d-\d\d-local-/.test(p.slug)).slice(0, 4);
    const faq = [...c.faq(name),
      { q: `${name} 매장을 인수하면 얼마가 드나요?`, a: `창업가이드에 등록된 ${name} 매장 ${priced.length}곳의 인수 창업비용은 중간값 ${won(mid)}이고, 절반이 ${won(q1)}에서 ${won(q3)} 사이입니다. 임대보증금은 별도이며, 본사에 내는 양수 관련 비용과 교육비는 본사에 확인해야 합니다.` },
    ];
    const title = `${name} 창업비용 ${c.checked.slice(0, 4)} | ${c.titleTail} — 창업가이드`;
    const desc = `${c.short.split('. ')[0]}. ${o ? '본사 안내, ' : ''}공정거래위원회 정보공개서와 등록 매장 ${arr.length}곳의 인수 비용을 표로 비교했습니다. 확인일 ${day(c.checked)}.`;
    const body = `<div class="wrap">${breadcrumb([{ name: '홈', href: '/' }, { name: '브랜드별', href: '/brand/' }, { name, href: `/brand/${slug}/` }, { name: '창업비용', href: path }])}
    <article class="cost" style="padding-top:6px"><p class="eyebrow">브랜드별 창업비용</p><h1 class="h1">${esc(name)} <span class="hl">창업비용</span></h1>
      <p class="cost-meta">자료 확인일 <time datetime="${c.checked}">${day(c.checked)}</time> · 정리 ${esc(SITE.name)}</p>
      ${brandLogoImg(slug, name, { h: 44, cls: 'brand-logo brand-logo--hero' })}
      <div class="summary-box" style="margin-top:16px"><p style="font-weight:700;margin:0">${esc(c.short)}</p></div>
      ${sec('compare', `${name} 신규 창업과 매장 인수, 비용 비교`, simple(['구분', '금액'], [
        ...(o ? [['본사 안내 신규 비용', o.total.map((t, i) => `<small>${esc(o.sizes[i].replace(' 기준', ''))}</small> ${esc(t)}`).join('<br>')]] : []),
        [o ? '정보공개서 부담금' : '신규 창업 비용<br><small>정보공개서 부담금</small>', `<small>${esc(f.area)}</small> ${won(f.total)}`],
        [`등록 매장 인수 비용<br><small>창업가이드 ${priced.length}곳</small>`, `${won(q1)}~${won(q3)}<br><small>중간값</small> ${won(mid)}`],
      ]) + `<p class="cost-note">${o ? '본사 안내 금액과 인수 비용은' : '인수 비용은'} 점포 임대보증금을 뺀 값입니다. 정보공개서 금액에 점포를 얻는 비용이 들어 있는지는 정보공개서 본문에서 확인하세요. ${o ? '본사 안내 금액에는 좋은 자리에 있는 점포를 넘겨받을 때 드는 돈도 들어 있지 않습니다. ' : ''}인수 비용은 이미 설치된 시설과 영업 중인 자리를 함께 넘겨받는 금액이며, 가운데 절반(25~75%)의 범위입니다.</p>`)}
      ${!o ? '' : sec('official', '본사가 안내하는 항목별 비용', simple(['항목', ...o.sizes], o.rows.map(r => { const note = r[1 + o.sizes.length]; return [esc(r[0]) + (note ? `<br><small>${esc(note)}</small>` : ''), ...r.slice(1, 1 + o.sizes.length).map(man)]; }), [`합계<br><small>${esc(o.totalNote)}</small>`, ...o.total.map(esc)]) + `<p class="cost-note">출처: ${ext(o.url, o.name)}. 천원 단위는 반올림했습니다.</p>${o.note ? `<p>${esc(o.note)}</p>` : ''}<h3 class="h3">이 표에 없는 별도 비용</h3><ul class="cost-list">${o.extra.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`)}
      ${sec('ftc', `${name} 창업비용 항목별 금액(정보공개서)`, simple(['항목', '금액'], [['가입비(가맹비)', f.fee ? man(f.fee) : '0원'], ['교육비', f.edu ? man(f.edu) : '0원'], ['보증금', f.deposit ? man(f.deposit) : '없음'], ['기타 비용', won(f.etc)]], ['합계', won(f.total)]) + `<p class="cost-note">기준 점포 ${esc(f.area)} · 인테리어 ${won(f.interior)} · 3.3㎡당 부담금 약 ${won(pyeong(f))} · 계약 기간 ${esc(f.term)}. 출처: ${ext(FTC_LIST, '공정거래위원회 가맹사업거래 정보공개서 열람')}에서 영업표지 「${esc(c.searchName)}」 검색, ${ftcDate(f)}.</p><p>${esc(c.gap)}</p>`)}
      ${sec('sales', `${name} 평균 매출과 매장 수`, simple(['지역', '가맹점 평균 월매출', '등록 매장 월매출 중간값'], [['전국', won(f.sales / 12), `${won(sMid)} <small>(${arr.filter(l => l.sales).length}곳)</small>`], ...regions.map(r => { const a = arr.filter(l => l.sido === r && l.sales); return [esc(r), won(f.regionSales[r] / 12), a.length >= 5 ? `${won(medOf(a, 'sales'))} <small>(${a.length}곳)</small>` : '-']; })]) + `<p class="cost-note">가맹점 평균은 정보공개서의 ${f.year}년 연평균 매출을 12로 나눈 값입니다. 등록 매장 매출은 양도인이 제시한 값이라 계약 전에 카드·배달 매출 자료로 확인해야 합니다. 매출은 순수익이 아닙니다.</p>
        ${simple(['연말 기준', ...[2, 1, 0].map(k => `${f.year - k}년`)], [['가맹점 수', ...f.stores.map(v => n(v) + '곳')]])}
        <p>${f.year}년에 새로 연 가맹점은 ${n(f.opened)}곳, 계약이 끝나거나 해지된 곳은 ${n(f.closed)}곳, 운영자 명의가 바뀐 곳은 ${n(f.renamed)}곳입니다. ${esc(c.insight)}</p>`)}
      ${sec('check', `${name} 계약 전에 확인할 것`, `<ul class="cost-list cost-list--check">${c.checks.map(x => `<li>${ICONS.check}<span>${esc(x)}</span></li>`).join('')}</ul><p>가맹계약은 본사에서 정보공개서를 받은 날부터 14일(변호사나 가맹거래사의 자문을 받으면 7일)이 지나야 맺을 수 있습니다. 매장을 인수할 때도 최신 정보공개서와 지금 매장의 가맹계약서, 임대차계약서를 함께 확인하세요.</p>`)}
      ${pick.length ? `<section class="cost-sec"><div class="sec__head"><h2 class="h2">인수 비용이 중간값에 가까운 ${esc(name)} 매장</h2><a class="more" href="${u(`/brand/${slug}/`)}">${esc(name)} 매장 ${arr.length}건 ${ICONS.arrow}</a></div><div class="grid grid--4">${pick.map(l => listingCard(l)).join('')}</div></section>` : ''}
      ${posts.length ? `<section class="cost-sec"><h2 class="h2">함께 읽을 글</h2><ul class="post-links">${posts.map(p => `<li><a href="${u(`/blog/${p.slug}/`)}">${esc(p.title)}</a></li>`).join('')}</ul></section>` : ''}
      <section class="cost-sec"><h2 class="h2">다른 브랜드 창업비용</h2><div class="chips"><a class="chip" href="${u('/cost/')}">프랜차이즈 창업비용 비교표</a>${GROUP_PAGE[c.group] ? `<a class="chip" href="${u(GROUP_PAGE[c.group][0])}">${GROUP_PAGE[c.group][1]}</a>` : ''}${Object.keys(BRAND_COSTS).filter(s => s !== slug && ctx.byBrand[s]).map(s => `<a class="chip" href="${u(`/brand/${s}/cost/`)}">${esc(ctx.brandNames[s])} 창업비용</a>`).join('')}<a class="chip" href="${u('/budget/')}">예산별 매장</a><a class="chip" href="${u('/transfer/')}">양도양수 창업</a></div></section>
      <p class="cost-note">창업가이드는 양도양수 창업을 돕는 회사이며 ${esc(c.company)}와 제휴하거나 가맹점을 모집하는 곳이 아닙니다. 본사 비용은 점포 상황과 시기에 따라 달라지므로 계약 전에 본사에서 최신 금액을 확인하세요.</p>
      <div class="hub-lead">${leadForm({ preset: { brand: name }, title: `${name} 매장, 예산에 맞춰 찾아드립니다` })}</div>
    </article>
    <section class="sec sec--tight">${faqBlock(faq)}</section></div>${ctaBand()}`;
    const ld = [{ '@context': 'https://schema.org', '@type': 'Article', headline: `${name} 창업비용: ${o ? '본사 안내·' : ''}정보공개서·인수 비용 비교`, description: desc, datePublished: c.published, dateModified: c.checked, inLanguage: 'ko-KR', mainEntityOfPage: abs(path), image: abs('/img/og/brand.jpg'), author: { '@type': 'Organization', name: SITE.name, url: abs('/') }, publisher: { '@id': abs('/#org') }, about: { '@type': 'Brand', name }, citation: [...(o ? [o.url] : []), FTC_LIST] }];
    out.push({ path, priority: 0.9, changefreq: 'weekly', lastmod: c.checked, html: layout({ title, desc, path, active: 'brand', type: 'article', keywords: [`${name} 창업비용`, `${name} 가맹비`, `${name} 창업`, `${name} 평균 매출`, `${name} 인수 비용`], ld, body }) });
  }
  return out;
}
// 브랜드 페이지 상단에 넣는 비용 안내 상자
export function costTeaser(slug, name) {
  const c = BRAND_COSTS[slug]; if (!c) return '';
  return `<div class="cost-teaser"><p><b>새로 열면 얼마인가요?</b> ${esc(c.short)}</p><a class="btn btn--ink" href="${u(`/brand/${slug}/cost/`)}">${esc(name)} 창업비용 비교 ${ICONS.arrow}</a></div>`;
}
