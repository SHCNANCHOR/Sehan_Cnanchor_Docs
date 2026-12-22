/**
 * 출장 여비정산 — 거리 찾기 (Google Apps Script)
 * 출발지·도착지 이름을 받아 카카오 길찾기의 자동차 거리를 돌려줍니다. 카카오 키는 여기(스크립트 속성)에만 둡니다.
 *
 * 프로젝트 설정(톱니) → 스크립트 속성에 두 개를 추가하세요. 코드에 직접 적지 마세요.
 *   KAKAO_KEY = 카카오 REST API 키
 *   PASS      = 직접 정한 암호 (여비정산 페이지에도 같은 값을 넣음)
 * 배포 → 새 배포 → 웹 앱 → 실행 사용자 「나」, 액세스 권한 「모든 사용자」
 * 코드를 고친 뒤에는 배포 관리 → 수정(연필) → 「새 버전」으로 다시 배포해야 반영됩니다.
 */
function doPost(e) {
  try {
    var b = JSON.parse(e.postData.contents), p = PropertiesService.getScriptProperties();
    var pass = p.getProperty('PASS'), key = p.getProperty('KAKAO_KEY');
    if (!pass || !key) throw new Error('스크립트 속성 KAKAO_KEY와 PASS를 넣어 주세요.');
    if (b.pass !== pass) throw new Error('암호가 맞지 않아요.');
    if (b.op === 'ping') return out_({ ok: true });
    var from = place_(b.from, key), to = place_(b.to, key);
    var r = kakao_('https://apis-navi.kakaomobility.com/v1/directions?summary=true&origin=' + from.x + ',' + from.y + '&destination=' + to.x + ',' + to.y, key);
    var route = (r.routes || [])[0];
    if (!route || route.result_code !== 0) throw new Error((route && route.result_msg) || '자동차 길을 찾지 못했어요.');
    return out_({ ok: true, km: Math.round(route.summary.distance / 100) / 10, toll: ((route.summary.fare || {}).toll) || 0, from: from.label, to: to.label });
  } catch (err) { return out_({ ok: false, error: String(err.message || err) }); }
}
function doGet() { return out_({ ok: true, name: '여비정산 거리 찾기' }); }

function place_(q, key) {
  q = String(q || '').trim().slice(0, 100);
  if (!q) throw new Error('출발지와 도착지를 넣어 주세요.');
  var kinds = ['keyword', 'address'];
  for (var i = 0; i < kinds.length; i++) {
    var d = (kakao_('https://dapi.kakao.com/v2/local/search/' + kinds[i] + '.json?size=1&query=' + encodeURIComponent(q), key).documents || [])[0];
    if (d) return { x: d.x, y: d.y, label: d.place_name ? d.place_name + ' (' + (d.road_address_name || d.address_name) + ')' : d.address_name };
  }
  throw new Error('「' + q + '」을(를) 지도에서 찾지 못했어요. 이름을 바꾸거나 주소로 넣어 보세요.');
}
function kakao_(url, key) {
  var r = UrlFetchApp.fetch(url, { headers: { Authorization: 'KakaoAK ' + key }, muteHttpExceptions: true }), c = r.getResponseCode(), j = {};
  try { j = JSON.parse(r.getContentText()); } catch (x) {}
  if (c !== 200) throw new Error('카카오 오류 ' + c + ': ' + (j.message || j.msg || '카카오맵 사용 설정과 REST API 키를 확인해 주세요.'));
  return j;
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
