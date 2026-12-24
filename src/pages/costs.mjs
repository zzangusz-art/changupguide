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
const ext = (href, t) => `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(t)}</a>`;
const sec = (id, h, body) => `<section class="cost-sec" id="${id}"><h2 class="h2">${esc(h)}</h2>${body}</section>`;
const simple = (head, rows, foot) => `<div class="tbl-wrap"><table class="tbl cost-tbl"><thead><tr>${head.map((h, i) => `<th scope="col"${i && i < head.length ? ' class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map((c, i) => i ? `<td class="num">${c}</td>` : `<th scope="row">${c}</th>`).join('')}</tr>`).join('')}</tbody>${foot ? `<tfoot><tr>${foot.map((c, i) => i ? `<td class="num">${c}</td>` : `<th scope="row">${c}</th>`).join('')}</tr></tfoot>` : ''}</table></div>`;

export function costPages(ctx) {
  const out = [];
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
    const desc = `${c.short.split('. ')[0]}. 본사 안내, 공정거래위원회 정보공개서, 등록 매장 ${arr.length}곳의 인수 비용을 표로 비교했습니다. 확인일 ${day(c.checked)}.`;
    const body = `<div class="wrap">${breadcrumb([{ name: '홈', href: '/' }, { name: '브랜드별', href: '/brand/' }, { name, href: `/brand/${slug}/` }, { name: '창업비용', href: path }])}
    <article class="cost" style="padding-top:6px"><p class="eyebrow">브랜드별 창업비용</p><h1 class="h1">${esc(name)} <span class="hl">창업비용</span></h1>
      <p class="cost-meta">자료 확인일 <time datetime="${c.checked}">${day(c.checked)}</time> · 정리 ${esc(SITE.name)}</p>
      ${brandLogoImg(slug, name, { h: 44, cls: 'brand-logo brand-logo--hero' })}
      <div class="summary-box" style="margin-top:16px"><p style="font-weight:700;margin:0">${esc(c.short)}</p></div>
      ${sec('compare', `${name} 신규 창업과 매장 인수, 비용 비교`, simple(['구분', '금액'], [
        ['본사 안내 신규 비용', o.total.map((t, i) => `<small>${esc(o.sizes[i].replace(' 기준', ''))}</small> ${esc(t)}`).join('<br>')],
        ['정보공개서 부담금', `<small>${esc(f.area)}</small> ${won(f.total)}`],
        [`등록 매장 인수 비용<br><small>창업가이드 ${priced.length}곳</small>`, `${won(q1)}~${won(q3)}<br><small>중간값</small> ${won(mid)}`],
      ]) + `<p class="cost-note">본사 안내 금액과 인수 비용은 점포 임대보증금을 뺀 값입니다. 정보공개서 금액에 점포를 얻는 비용이 들어 있는지는 정보공개서 본문에서 확인하세요. 본사 안내 금액에는 좋은 자리에 있는 점포를 넘겨받을 때 드는 돈도 들어 있지 않습니다. 인수 비용은 이미 설치된 시설과 영업 중인 자리를 함께 넘겨받는 금액이며, 가운데 절반(25~75%)의 범위입니다.</p>`)}
      ${sec('official', '본사가 안내하는 항목별 비용', simple(['항목', ...o.sizes], o.rows.map(r => { const note = r[1 + o.sizes.length]; return [esc(r[0]) + (note ? `<br><small>${esc(note)}</small>` : ''), ...r.slice(1, 1 + o.sizes.length).map(man)]; }), [`합계<br><small>${esc(o.totalNote)}</small>`, ...o.total.map(esc)]) + `<p class="cost-note">출처: ${ext(o.url, o.name)}. 천원 단위는 반올림했습니다.</p>${o.note ? `<p>${esc(o.note)}</p>` : ''}<h3 class="h3">이 표에 없는 별도 비용</h3><ul class="cost-list">${o.extra.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`)}
      ${sec('ftc', '공정거래위원회 정보공개서 비용', simple(['항목', '금액'], [['가입비(가맹비)', man(f.fee)], ['교육비', man(f.edu)], ['보증금', f.deposit ? man(f.deposit) : '없음'], ['기타 비용', won(f.etc)]], ['합계', won(f.total)]) + `<p class="cost-note">기준 점포 ${esc(f.area)} · 인테리어 ${won(f.interior)} · 계약 기간 ${esc(f.term)}. 출처: ${ext(FTC_LIST, '공정거래위원회 가맹사업거래 정보공개서 열람')}에서 영업표지 「${esc(c.searchName)}」 검색, ${day(f.open)} 공개본.</p><p>${esc(c.gap)}</p>`)}
      ${sec('sales', `${name} 평균 매출과 매장 수`, simple(['지역', '가맹점 평균 월매출', '등록 매장 월매출 중간값'], [['전국', won(f.sales / 12), `${won(sMid)} <small>(${arr.filter(l => l.sales).length}곳)</small>`], ...regions.map(r => { const a = arr.filter(l => l.sido === r && l.sales); return [esc(r), won(f.regionSales[r] / 12), a.length >= 5 ? `${won(medOf(a, 'sales'))} <small>(${a.length}곳)</small>` : '-']; })]) + `<p class="cost-note">가맹점 평균은 정보공개서의 2025년 연평균 매출을 12로 나눈 값입니다. 등록 매장 매출은 양도인이 제시한 값이라 계약 전에 카드·배달 매출 자료로 확인해야 합니다. 매출은 순수익이 아닙니다.</p>
        ${simple(['연말 기준', '2023년', '2024년', '2025년'], [['가맹점 수', ...f.stores.map(v => n(v) + '곳')]])}
        <p>2025년에 새로 연 가맹점은 ${n(f.opened)}곳, 계약이 끝나거나 해지된 곳은 ${n(f.closed)}곳, 운영자 명의가 바뀐 곳은 ${n(f.renamed)}곳입니다. ${esc(c.insight)}</p>`)}
      ${sec('check', `${name} 계약 전에 확인할 것`, `<ul class="cost-list cost-list--check">${c.checks.map(x => `<li>${ICONS.check}<span>${esc(x)}</span></li>`).join('')}</ul><p>가맹계약은 본사에서 정보공개서를 받은 날부터 14일(변호사나 가맹거래사의 자문을 받으면 7일)이 지나야 맺을 수 있습니다. 매장을 인수할 때도 최신 정보공개서와 지금 매장의 가맹계약서, 임대차계약서를 함께 확인하세요.</p>`)}
      ${pick.length ? `<section class="cost-sec"><div class="sec__head"><h2 class="h2">인수 비용이 중간값에 가까운 ${esc(name)} 매장</h2><a class="more" href="${u(`/brand/${slug}/`)}">${esc(name)} 매장 ${arr.length}건 ${ICONS.arrow}</a></div><div class="grid grid--4">${pick.map(l => listingCard(l)).join('')}</div></section>` : ''}
      ${posts.length ? `<section class="cost-sec"><h2 class="h2">함께 읽을 글</h2><ul class="post-links">${posts.map(p => `<li><a href="${u(`/blog/${p.slug}/`)}">${esc(p.title)}</a></li>`).join('')}</ul></section>` : ''}
      <section class="cost-sec"><h2 class="h2">다른 브랜드 창업비용</h2><div class="chips">${Object.keys(BRAND_COSTS).filter(s => s !== slug && ctx.byBrand[s]).map(s => `<a class="chip" href="${u(`/brand/${s}/cost/`)}">${esc(ctx.brandNames[s])} 창업비용</a>`).join('')}<a class="chip" href="${u('/budget/')}">예산별 매장</a><a class="chip" href="${u('/transfer/')}">양도양수 창업</a></div></section>
      <p class="cost-note">창업가이드는 양도양수 창업을 돕는 회사이며 ${esc(c.company)}와 제휴하거나 가맹점을 모집하는 곳이 아닙니다. 본사 비용은 점포 상황과 시기에 따라 달라지므로 계약 전에 본사에서 최신 금액을 확인하세요.</p>
      <div class="hub-lead">${leadForm({ preset: { brand: name }, title: `${name} 매장, 예산에 맞춰 찾아드립니다` })}</div>
    </article>
    <section class="sec sec--tight">${faqBlock(faq)}</section></div>${ctaBand()}`;
    const ld = [{ '@context': 'https://schema.org', '@type': 'Article', headline: `${name} 창업비용: 본사 안내·정보공개서·인수 비용 비교`, description: desc, datePublished: c.published, dateModified: c.checked, inLanguage: 'ko-KR', mainEntityOfPage: abs(path), image: abs('/img/og/brand.jpg'), author: { '@type': 'Organization', name: SITE.name, url: abs('/') }, publisher: { '@id': abs('/#org') }, about: { '@type': 'Brand', name }, citation: [o.url, FTC_LIST] }];
    out.push({ path, priority: 0.9, changefreq: 'weekly', lastmod: c.checked, html: layout({ title, desc, path, active: 'brand', type: 'article', keywords: [`${name} 창업비용`, `${name} 가맹비`, `${name} 창업`, `${name} 평균 매출`, `${name} 인수 비용`], ld, body }) });
  }
  return out;
}
// 브랜드 페이지 상단에 넣는 비용 안내 상자
export function costTeaser(slug, name) {
  const c = BRAND_COSTS[slug]; if (!c) return '';
  return `<div class="cost-teaser"><p><b>새로 열면 얼마인가요?</b> ${esc(c.short)}</p><a class="btn btn--ink" href="${u(`/brand/${slug}/cost/`)}">${esc(name)} 창업비용 비교 ${ICONS.arrow}</a></div>`;
}
