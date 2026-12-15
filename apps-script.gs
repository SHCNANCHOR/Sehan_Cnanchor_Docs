/**
 * 보직자 연석회의 자료 — 공동작업 저장소 (Google Apps Script)
 * MELTO님 구글 드라이브에 회차별 JSON과 완성 hwpx를 저장합니다.
 *
 * 설치: script.google.com → 새 프로젝트 → 이 코드 전체 붙여넣기 → 저장
 *   → 프로젝트 설정(톱니) → 스크립트 속성 추가: TEAM_KEY = 팀 암호(동료와 공유)
 *   → 배포 → 새 배포 → 유형 「웹 앱」 → 실행 사용자 「나」, 액세스 권한 「모든 사용자」 → 배포
 *   → 나온 웹 앱 URL(…/exec)을 회의자료 페이지 「공유 설정」에 붙여넣기
 * 코드를 고친 뒤에는 배포 → 배포 관리 → 수정(연필) → 버전 「새 버전」으로 다시 배포해야 반영됩니다.
 */
var FOLDER_NAME = '충남앵커_보직자회의자료';

function folder_() {
  var p = PropertiesService.getScriptProperties();
  var id = p.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var it = DriveApp.getFoldersByName(FOLDER_NAME);
  var f = it.hasNext() ? it.next() : DriveApp.createFolder(FOLDER_NAME);
  p.setProperty('FOLDER_ID', f.getId());
  return f;
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function checkKey_(k) {
  var key = PropertiesService.getScriptProperties().getProperty('TEAM_KEY') || '';
  if (key && k !== key) throw new Error('팀 암호가 맞지 않습니다.');
}
function fileOf_(id, create) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(id)) throw new Error('잘못된 회차');
  var name = 'meeting_' + id + '.json', it = folder_().getFilesByName(name);
  if (it.hasNext()) return it.next();
  return create ? folder_().createFile(name, '{}', 'application/json') : null;
}
function read_(id) { var f = fileOf_(id, false); return f ? JSON.parse(f.getBlob().getDataAsString('UTF-8') || '{}') : null; }
function write_(id, m) { fileOf_(id, true).setContent(JSON.stringify(m)); }

function doGet(e) {
  try {
    var q = e.parameter || {};
    checkKey_(q.key || '');
    if (q.op === 'get') return out_({ ok: true, meeting: read_(q.id) });
    // list
    var files = folder_().getFiles(), list = [];
    while (files.hasNext()) {
      var f = files.next(), n = f.getName(), mm = n.match(/^meeting_(\d{4}-\d{2}-\d{2})\.json$/);
      if (!mm) continue;
      var m = {}; try { m = JSON.parse(f.getBlob().getDataAsString('UTF-8')); } catch (x) {}
      if (m.deleted) continue;
      var ds = (m.order || []).map(function (id) { var d = (m.depts || {})[id]; return d && !d.deleted ? { title: d.title, short: d.short, done: !!d.done, by: d.by || '', updated: d.updated || 0 } : null; }).filter(Boolean);
      list.push({ id: mm[1], updated: f.getLastUpdated().getTime(), depts: ds });
    }
    list.sort(function (a, b) { return a.id < b.id ? 1 : -1; });
    return out_({ ok: true, list: list, folderUrl: folder_().getUrl() });
  } catch (err) { return out_({ ok: false, error: String(err.message || err) }); }
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var b = JSON.parse(e.postData.contents);
    checkKey_(b.key || '');
    lock.waitLock(20000);
    if (b.op === 'create') {
      var ex = read_(b.id);
      if (ex && ex.order && !ex.deleted) return out_({ ok: true, exists: true, meeting: ex });
      write_(b.id, b.meeting); return out_({ ok: true, meeting: b.meeting });
    }
    if (b.op === 'save') { // part: 'meta' | 'order' | 부서 id
      var m = read_(b.id); if (!m || !m.order) return out_({ ok: false, error: '회차가 없습니다.' });
      var cur = b.part === 'meta' ? m.meta : b.part === 'order' ? { rev: m.orderRev || 0 } : (m.depts || {})[b.part];
      var curRev = cur ? (cur.rev || 0) : 0;
      if (cur && !b.force && (b.baseRev || 0) < curRev) return out_({ ok: false, conflict: true, current: cur, meeting: m });
      var rev = curRev + 1, now = Date.now();
      if (b.part === 'meta') { b.data.rev = rev; b.data.updated = now; m.meta = b.data; }
      else if (b.part === 'order') { m.order = b.data; m.orderRev = rev; }
      else { b.data.rev = rev; b.data.updated = now; m.depts = m.depts || {}; m.depts[b.part] = b.data; if (m.order.indexOf(b.part) < 0) m.order.push(b.part); }
      write_(b.id, m);
      return out_({ ok: true, rev: rev, updated: now });
    }
    if (b.op === 'delete') { var d = read_(b.id); if (d) { d.deleted = true; write_(b.id, d); } return out_({ ok: true }); }
    if (b.op === 'file') { // 완성 hwpx 저장 (같은 이름은 새 버전으로 교체)
      var bytes = Utilities.base64Decode(b.b64), fd = folder_(), old = fd.getFilesByName(b.name);
      while (old.hasNext()) old.next().setTrashed(true);
      var f = fd.createFile(Utilities.newBlob(bytes, 'application/octet-stream', b.name));
      return out_({ ok: true, url: f.getUrl() });
    }
    return out_({ ok: false, error: '알 수 없는 요청' });
  } catch (err) { return out_({ ok: false, error: String(err.message || err) }); }
  finally { try { lock.releaseLock(); } catch (x) {} }
}
