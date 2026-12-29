// /guide/ : '창업가이드'라는 말로 창업 절차를 찾는 사람에게 답하는 페이지.
// 법령 내용은 2026-12-29 국가법령정보센터(law.go.kr) 현행 조문으로 확인했다. 고칠 때는 조문을 다시 열어 본다.
import { SITE } from '../data.mjs';
import { layout, esc, u, abs, ICONS, breadcrumb, faqBlock, ctaBand } from '../lib/html.mjs';
import { leadForm } from '../lib/lead.mjs';

const CHECKED = '2026-12-29';
const law = (name, t) => `<a href="https://www.law.go.kr/법령/${encodeURIComponent(name)}" target="_blank" rel="noopener">${esc(t || name)}</a>`;
const L = { fair: '가맹사업거래의공정화에관한법률', food: '식품위생법', rule: '식품위생법시행규칙', rent: '상가건물임대차보호법', vat: '부가가치세법' };

const STEPS = [
  { id: 'budget', h: '예산 정하기', s: '가진 돈이 아니라 써도 되는 돈부터 정합니다.', ul: ['창업비용: 신규라면 가맹비·공사·장비, 인수라면 매장을 넘겨받는 값', '점포 임대보증금과 첫 달 월세', '매출이 자리 잡을 때까지 쓸 운영자금과 생활비'], p: () => `브랜드별 금액은 <a href="${u('/cost/')}">프랜차이즈 창업비용 비교표</a>에서, 금액대별로 가능한 매장은 <a href="${u('/budget/')}">예산별 매장</a>에서 볼 수 있습니다.` },
  { id: 'item', h: '업종과 운영 방식 고르기', s: '내가 매장에 몇 시간 있을 수 있는지가 업종을 좁혀 줍니다.', ul: ['직접 일할 시간과 함께 일할 가족', '조리 경험과 체력', '문 여는 시간과 쉬는 날'], p: () => `처음이라면 <a href="${u('/theme/beginner/')}">초보창업</a>, 은퇴 후 준비라면 <a href="${u('/theme/senior/')}">시니어창업</a>, 자금이 적다면 <a href="${u('/theme/low-capital/')}">소자본창업</a> 매장부터 비교해 보세요.` },
  { id: 'type', h: '신규로 열지, 운영 중인 매장을 인수할지 정하기', s: '신규는 자리와 시설을 새로 고르고, 인수는 확인된 매출을 보고 고릅니다.', table: true },
  { id: 'franchise', h: '프랜차이즈라면 정보공개서부터 받기', s: '정보공개서를 받은 날부터 14일이 지나야 가맹계약을 맺을 수 있습니다.', ul: ['변호사나 가맹거래사의 자문을 받았다면 14일이 7일로 줄어듭니다.', '이 기간이 지나기 전에는 본사가 가맹금을 받을 수도 없습니다.', '본사는 예정지에서 가장 가까운 가맹점 10곳의 상호·주소·전화번호를 적은 문서도 함께 주어야 합니다. 직접 전화하거나 찾아가 보세요.', '가맹비처럼 처음 내는 돈은 본사 계좌가 아니라 예치기관에 맡기는 것이 원칙입니다. 본사가 피해보상보험 등에 들었다면 예외입니다.'], src: () => `${law(L.fair, '가맹사업법')} 제6조의5, 제7조` },
  { id: 'lease', h: '점포와 임대차 확인하기', s: '매장이 마음에 들어도 임대차 조건이 맞지 않으면 계약하지 않습니다.', ul: ['등기사항증명서로 건물 주인과 근저당을 확인합니다.', '건축물대장으로 하려는 업종이 가능한 용도인지, 위반 건축물은 아닌지 봅니다.', '임차인은 임대차 기간이 끝나기 6개월 전부터 1개월 전 사이에 갱신을 요구할 수 있고, 전체 기간은 처음 계약을 포함해 10년까지입니다.', '월세가 석 달 치만큼 밀린 적이 있으면 갱신을 거절당할 수 있습니다.', '점포를 넘겨받고 사업자등록을 신청하면 그다음 날부터 새 건물주에게도 임차권을 주장할 수 있습니다. 확정일자는 관할 세무서에서 받습니다.'], src: () => `${law(L.rent, '상가임대차법')} 제3조~제5조, 제10조. 보증금이 지역별 기준액을 넘으면 확정일자에 따른 보호가 적용되지 않을 수 있습니다.` },
  { id: 'contract', h: '매출 자료를 확인하고 계약하기', s: '말로 들은 숫자는 계약 전에 모두 서류로 바꿉니다.', ul: ['최근 12개월 포스·카드·배달앱 정산 자료와 부가세 신고 자료', '월세, 인건비, 재료비, 본사에 내는 돈의 실제 지출 내역', '넘겨받는 시설과 집기의 목록', '직원, 미납금, 상품권·선결제 잔액을 누가 책임지는지', '건물주나 본사가 승인하지 않으면 계약금을 돌려받는 조건'], p: () => `매장을 넘겨받는 순서와 주의할 점은 <a href="${u('/transfer/')}">양도양수 창업</a>에 정리했습니다.` },
  { id: 'permit', h: '교육·신고·사업자등록 마치기', s: '음식점과 카페는 위생교육, 영업신고, 사업자등록 순서로 진행합니다.', ul: ['식품접객업을 새로 하려면 식품위생교육 6시간을 미리 받아야 합니다. 이후에는 해마다 3시간씩 받습니다.', '식품을 다루는 영업자와 종업원은 건강진단을 받아야 합니다.', '새 매장은 시설을 갖춘 뒤 시·군·구에 영업신고를 합니다.', '운영 중인 매장을 인수했다면 1개월 안에 영업자 지위승계 신고를 합니다.', '사업자등록은 영업을 시작한 날부터 20일 안에 신청합니다. 시작하기 전에도 신청할 수 있습니다.'], src: () => `${law(L.food, '식품위생법')} 제39조~제41조, ${law(L.rule, '같은 법 시행규칙')} 제42조·제48조·제52조, ${law(L.vat, '부가가치세법')} 제8조` },
  { id: 'open', h: '인수인계와 개점 준비하기', s: '문을 여는 날보다 첫 한 달의 운영을 먼저 준비합니다.', ul: ['발주처와 납품 요일, 결제일', '포스·키오스크·배달앱 계정의 명의 변경', '전기·가스·수도·인터넷 명의 변경', '레시피와 청소·마감 순서', '첫 달 매출과 지출을 날마다 적을 장부'] },
];

const TABLE = [
  ['매출 확인', '열어 봐야 알 수 있음', '계약 전에 자료로 확인'],
  ['초기 공사', '인테리어·장비를 새로 설치', '있는 시설을 그대로 쓰거나 일부 교체'],
  ['자리 선택', '원하는 상권을 직접 고름', '나와 있는 매장 가운데 고름'],
  ['영업 시작', '공사와 신고를 마친 뒤', '인수인계를 마치면 바로'],
  ['신고', '영업신고', '영업자 지위승계 신고(1개월 안)'],
  ['꼭 볼 것', '상권과 견적서', '매출 자료, 시설 연식, 임대차 잔여 기간'],
];
const DOCS = [
  ['점포를 볼 때', '등기사항증명서, 건축물대장, 임대차계약서'],
  ['매출을 볼 때', '포스 매출, 카드 매출, 배달앱 정산서, 부가세 신고서'],
  ['가맹계약 전', '정보공개서, 인근 가맹점 현황 문서, 가맹계약서'],
  ['영업신고', '영업신고서, 위생교육 이수증, 건강진단 결과'],
  ['지위승계 신고', '지위승계 신고서, 기존 영업신고증, 양도양수 증명 서류, 위생교육 이수증'],
  ['사업자등록', '사업자등록 신청서, 임대차계약서, 영업신고증'],
];
const FAQ_G = [
  { q: '창업가이드는 무엇을 하는 곳인가요?', a: '창업가이드는 서울·경기·인천의 운영 중인 매장을 인수하려는 분과 넘기려는 분을 연결하는 양도양수 창업 컨설팅 회사입니다. 매장별 월매출과 창업비용을 공개하고, 상담부터 현장 답사와 인수까지 담당자가 함께합니다.' },
  { q: '창업은 무엇부터 시작해야 하나요?', a: '예산부터 정하는 것이 좋습니다. 매장을 여는 비용, 임대보증금, 몇 달 치 운영자금을 나누어 적으면 가능한 업종과 매장 크기가 좁혀집니다. 그다음 신규로 열지 운영 중인 매장을 인수할지 고르면 됩니다.' },
  { q: '프랜차이즈 계약은 정보공개서를 받고 며칠 뒤에 할 수 있나요?', a: '정보공개서를 받은 날부터 14일이 지나야 합니다. 변호사나 가맹거래사의 자문을 받았다면 7일입니다. 그 전에는 본사가 가맹금을 받거나 가맹계약을 맺을 수 없습니다(가맹사업법 제7조).' },
  { q: '음식점을 인수하면 어떤 신고를 해야 하나요?', a: '영업을 넘겨받은 사람은 1개월 안에 시·군·구에 영업자 지위승계 신고를 해야 합니다(식품위생법 제39조). 기존 영업신고증, 양도양수를 증명하는 서류, 위생교육 이수증이 필요합니다.' },
  { q: '사업자등록은 언제 해야 하나요?', a: '사업을 시작한 날부터 20일 안에 신청해야 하고, 시작하기 전에도 신청할 수 있습니다(부가가치세법 제8조). 음식점은 영업신고를 먼저 마치고 신고증을 함께 내는 순서로 진행합니다.' },
  { q: '식품위생교육은 몇 시간인가요?', a: '카페와 음식점 같은 식품접객업을 새로 하려는 사람은 6시간입니다. 영업을 시작한 뒤에는 해마다 3시간을 받습니다(식품위생법 시행규칙 제52조).' },
];

export function guidePages(ctx) {
  const path = '/guide/';
  const title = '창업가이드 | 창업 절차 8단계, 비용·서류·신고 체크리스트 2026';
  const desc = '창업가이드가 정리한 창업 준비 순서입니다. 예산, 업종, 신규와 인수 비교, 정보공개서 14일, 상가 임대차, 위생교육과 영업신고, 사업자등록까지 8단계로 확인하세요.';
  const td = rows => rows.map(r => `<tr><th scope="row">${esc(r[0])}</th>${r.slice(1).map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('');
  const tbl = (head, rows) => `<div class="tbl-wrap"><table class="tbl cost-tbl guide-tbl"><thead><tr>${head.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${td(rows)}</tbody></table></div>`;
  const body = `<div class="wrap">${breadcrumb([{ name: '홈', href: '/' }, { name: '창업 절차', href: path }])}
  <article class="cost" style="padding-top:6px"><p class="eyebrow">창업 준비 순서</p><h1 class="h1">창업가이드, <span class="hl">창업 절차 8단계</span></h1>
    <p class="cost-meta">법령 확인일 <time datetime="${CHECKED}">2026년 12월 29일</time> · 정리 ${esc(SITE.name)}</p>
    <div class="summary-box" style="margin-top:16px"><p style="font-weight:700;margin:0">창업은 예산, 업종, 신규·인수 결정, 정보공개서 검토, 점포 확인, 계약, 신고, 개점 준비 순서로 진행합니다. 프랜차이즈는 정보공개서를 받고 14일을 기다려야 하고, 음식점을 인수했다면 1개월 안에 지위승계 신고를 해야 합니다.</p></div>
    <ol class="guide-toc">${STEPS.map((s, i) => `<li><a href="#${s.id}"><b>${i + 1}</b>${esc(s.h)}</a></li>`).join('')}</ol>
    ${STEPS.map((s, i) => `<section class="cost-sec" id="${s.id}"><h2 class="h2">${i + 1}. ${esc(s.h)}</h2><p><b>${esc(s.s)}</b></p>${s.table ? tbl(['구분', '신규 창업', '매장 인수'], TABLE) : `<ul class="cost-list" style="margin-top:12px">${s.ul.map(x => `<li>${esc(x)}</li>`).join('')}</ul>`}${s.p ? `<p>${s.p()}</p>` : ''}${s.src ? `<p class="cost-note">근거: ${s.src()}</p>` : ''}</section>`).join('')}
    <section class="cost-sec" id="docs"><h2 class="h2">단계별로 챙길 서류</h2>${tbl(['언제', '서류'], DOCS)}<p class="cost-note">업종과 지역에 따라 서류가 더 필요할 수 있으니 시·군·구 위생과와 세무서에 미리 확인하세요.</p></section>
    <section class="cost-sec"><h2 class="h2">창업가이드에서 바로 찾아보기</h2><div class="chips">${[['/listings/', `매장 ${ctx.listings.length.toLocaleString('ko-KR')}건 검색`], ['/items/', '창업 아이템 비교'], ['/startup/', '창업 매장 전체보기'], ['/cost/', '프랜차이즈 창업비용 비교'], ['/cost/cafe/', '카페 창업비용'], ['/cost/burger/', '햄버거 창업비용'], ['/cafe/', '카페 창업'], ['/chicken/', '치킨집 창업'], ['/transfer/', '양도양수 창업'], ['/theme/senior/', '시니어창업'], ['/faq/', '자주 묻는 질문'], ['/about/', '창업가이드 회사 소개']].map(([h, t]) => `<a class="chip" href="${u(h)}">${esc(t)}</a>`).join('')}</div></section>
    <p class="cost-note">이 페이지는 일반적인 절차를 정리한 안내입니다. 계약과 세금은 상황에 따라 달라지므로 변호사, 가맹거래사, 세무사와 상의하세요.</p>
    <div class="hub-lead">${leadForm({ title: '지금 어느 단계인지 알려주시면 이어서 도와드립니다' })}</div>
  </article><section class="sec sec--tight">${faqBlock(FAQ_G)}</section></div>${ctaBand()}`;
  const ld = [{ '@context': 'https://schema.org', '@type': 'Article', headline: '창업가이드: 창업 절차 8단계와 비용·서류·신고 체크리스트', description: desc, datePublished: CHECKED, dateModified: CHECKED, inLanguage: 'ko-KR', mainEntityOfPage: abs(path), image: abs('/img/og/main.jpg'), author: { '@type': 'Organization', name: SITE.name, url: abs('/') }, publisher: { '@id': abs('/#org') }, about: ['창업 절차', '양도양수 창업', '프랜차이즈 창업'], citation: Object.values(L).map(n => `https://www.law.go.kr/법령/${n}`) }];
  return [{ path, priority: 0.9, changefreq: 'monthly', html: layout({ title, desc, path, active: 'guide', type: 'article', keywords: ['창업가이드', '창업 가이드', '창업 절차', '창업 준비', '창업 순서', '창업 서류'], ld, body }) }];
}

// 홈 하단: 창업가이드가 어떤 곳인지와 주요 안내 페이지
export function guideHome() {
  const cards = [['/guide/', '창업 절차 8단계', '예산부터 정보공개서, 임대차, 신고까지 준비 순서'], ['/cost/', '프랜차이즈 창업비용', '브랜드별 신규 비용·가맹비·평균매출 비교표'], ['/cost/cafe/', '카페 창업비용', '저가 커피 4개 브랜드와 투썸플레이스 비교'], ['/transfer/', '양도양수 창업', '운영 중인 매장을 인수하는 방법과 매장 목록']];
  return `<section class="sec sec--tight" id="about-guide"><div class="wrap"><div class="sec__head"><div><span class="eyebrow">창업가이드 안내</span><h2 class="h2">창업가이드는 <span class="hl">이런 곳</span>입니다</h2></div><a class="more" href="${u('/about/')}">회사 소개 ${ICONS.arrow}</a></div>
    <p class="guide-intro">창업가이드는 서울·경기·인천의 운영 중인 매장을 인수하려는 분과 넘기려는 분을 연결하는 양도양수 창업 정보 사이트입니다. 매장마다 월매출과 창업비용을 공개하고, 2014년부터 창업 컨설팅을 해 온 회사가 상담부터 인수까지 함께합니다.</p>
    <div class="guide-cards">${cards.map(([h, t, d]) => `<a href="${u(h)}"><b>${esc(t)}</b><span>${esc(d)}</span></a>`).join('')}</div></div></section>`;
}
