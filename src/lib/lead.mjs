// 창업 문의 리드 폼: 성함·연락처·희망지역·브랜드 한 화면 (기존 /api/inquiries 로 접수, 접수 즉시 담당자·대표 문자)
// 페이지 맥락(브랜드·지역은 칸에 미리 채우고, 업종·예산·운영 방식은 interest 로 함께 접수)
import { SITE, BUDGETS } from '../data.mjs';
import { esc, u, ICONS } from './html.mjs';

export function leadForm({ preset = {}, title = '조건만 남기면 담당자가 매장을 찾아드립니다', sub = '성함과 연락처, 희망지역, 브랜드만 남기시면 담당 창업전문가가 조건에 맞는 매장을 찾아 연락드립니다. 사이트에 올리지 않은 매장도 함께 찾아 드립니다.', bare = false } = {}) {
  const P = preset;
  const region = [P.sido, P.gugun].filter(Boolean).join(' ');
  const budget = P.budget ? (BUDGETS.find(b => b.slug === P.budget) || {}).name : '';
  const interest = [P.category && `업종 ${P.category}`, budget && `예산 ${budget}`, P.style && `운영 ${P.style}`].filter(Boolean).join(' / ');
  const form = `<form class="lead__form form" data-form="buy">
      ${interest ? `<input type="hidden" name="interest" value="${esc(interest)}">` : ''}
      <div class="lead__row" style="margin-top:0"><label>성함 *<input name="name" required maxlength="20" autocomplete="name" placeholder="홍길동"></label><label>연락처 *<input name="phone" required type="tel" inputmode="tel" autocomplete="tel" placeholder="010-0000-0000"></label></div>
      <div class="lead__row"><label>희망지역<input name="region" maxlength="40" value="${esc(region)}" placeholder="예) 서울 강남구"></label><label>브랜드<input name="brand" maxlength="40" value="${esc(P.brand || '')}" autocomplete="off" placeholder="예) 메가커피"></label></div>
      <label class="check lead__agree"><input type="checkbox" name="agree" required> <span>개인정보 수집·이용에 동의합니다. (상담 목적, 1년 보관) <a href="${u('/privacy/')}" target="_blank" rel="noopener">보기</a></span></label>
      <button type="submit" class="btn btn--yellow btn--lg btn--block">${ICONS.bolt}창업 문의 보내기</button>
    </form>`;
  if (bare) return `<div class="lead lead--bare" id="lead">${form}</div>`;
  return `<section class="lead" id="lead" aria-label="창업 문의"><div class="lead__copy"><span class="eyebrow">무료 매장 찾기</span><h2 class="h2">${esc(title)}</h2><p>${esc(sub)}</p>
      <ul class="lead__points" style="margin-top:18px"><li>${ICONS.check}담당자가 조건에 맞는 매장을 추려서 제안</li><li>${ICONS.check}월매출·임대 조건 자료를 상담 때 확인</li>${SITE.phone ? `<li>${ICONS.check}급하시면 <a href="tel:${SITE.phoneTel}"><b>${esc(SITE.phone)}</b></a></li>` : `<li>${ICONS.check}접수 후 담당자가 순서대로 연락</li>`}</ul></div>
    ${form}</section>`;
}
