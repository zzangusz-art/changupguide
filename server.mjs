// 창업가이드 서버 — 의존성 0 (node:http + node:sqlite). 정적 사이트(dist) 서빙 + 관리자 API + 통화 알림 문자 + 자동 재빌드
// 실행: node server.mjs            (API + dist 서빙, DB: data/app.db)
//      node server.mjs --static   (dist만 서빙 — 미리보기용)
// env: PORT, SITE_URL, SITE_BASE, DATA_DIR(기본 ./data), ADMIN_PASSWORD(최초 admin 비밀번호), SMS_PROVIDER(none|aligo|solapi), 제공자별 키
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const STATIC_ONLY = process.argv.includes('--static');
const PORT = Number(process.env.PORT || 8787);
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const DIST = path.join(ROOT, 'dist');
const PHOTO_DIR = path.join(DATA_DIR, 'photos'); // 업로드 사진 (Railway Volume 안)
// 운영 데이터는 전부 DATA_DIR(볼륨) 안에만 둠 — 코드 배포(이미지 교체)로 지워지지 않도록
const EXPORT_DIR = path.join(DATA_DIR, 'export'); // DB → 빌드용 JSON
const POSTS_DIR = path.join(DATA_DIR, 'posts'); // 인사이트 글 (관리자 생성·수정분 보존)
const BK_DIR = path.join(DATA_DIR, 'backups'); // 자동 백업
const BUILD_ENV = { CU_DATA_DIR: EXPORT_DIR, CU_POSTS_DIR: POSTS_DIR };
const ON_RAILWAY = !!(process.env.RAILWAY_ENVIRONMENT_NAME || process.env.RAILWAY_SERVICE_ID);
const VOLUME = process.env.RAILWAY_VOLUME_MOUNT_PATH ? path.resolve(process.env.RAILWAY_VOLUME_MOUNT_PATH) : '';
const PERSISTENT = !ON_RAILWAY || (!!VOLUME && (DATA_DIR + path.sep).startsWith(VOLUME + path.sep) || DATA_DIR === VOLUME);
if (!PERSISTENT) console.log(`[storage] 경고: DATA_DIR(${DATA_DIR})이 Railway 볼륨(${VOLUME || '없음'}) 밖입니다 — 재배포 시 데이터가 사라집니다!`);
const BASE = process.env.SITE_BASE ? '/' + String(process.env.SITE_BASE).replace(/^[A-Za-z]:.*?[\\/]([^\\/]+)$/, '$1').replace(/^\/+|\/+$/g, '') : '';
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.ico': 'image/x-icon', '.xml': 'application/xml; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.woff2': 'font/woff2' };

// ---------- DB ----------
let db = null, sqlite = null;
if (!STATIC_ONLY) {
  sqlite = await import('node:sqlite');
  fs.mkdirSync(DATA_DIR, { recursive: true }); fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });
  db = new sqlite.DatabaseSync(path.join(DATA_DIR, 'app.db'));
  db.exec(`PRAGMA journal_mode=WAL;
  CREATE TABLE IF NOT EXISTS agents(id TEXT PRIMARY KEY, name TEXT, role TEXT, mobile TEXT, tel TEXT, kakao TEXT, email TEXT, photo TEXT, intro TEXT, active INTEGER DEFAULT 1, isAdmin INTEGER DEFAULT 0, pass TEXT, createdAt TEXT, updatedAt TEXT);
  CREATE TABLE IF NOT EXISTS listings(id TEXT PRIMARY KEY, data TEXT, agentId TEXT, status TEXT, updatedAt TEXT, updatedBy TEXT);
  CREATE TABLE IF NOT EXISTS photos(id TEXT PRIMARY KEY, file TEXT, thumb TEXT, name TEXT, agentId TEXT, tags TEXT, w INTEGER, h INTEGER, size INTEGER, createdAt TEXT);
  CREATE TABLE IF NOT EXISTS inquiries(id TEXT PRIMARY KEY, type TEXT, name TEXT, phone TEXT, message TEXT, listingId TEXT, agentId TEXT, data TEXT, status TEXT, note TEXT, createdAt TEXT, updatedAt TEXT);
  CREATE TABLE IF NOT EXISTS calls(id TEXT PRIMARY KEY, listingId TEXT, agentId TEXT, phone TEXT, title TEXT, url TEXT, ua TEXT, smsStatus TEXT, smsDetail TEXT, createdAt TEXT);
  CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY, fromId TEXT, toId TEXT, listingId TEXT, body TEXT, readAt TEXT, createdAt TEXT);
  CREATE TABLE IF NOT EXISTS notices(id TEXT PRIMARY KEY, title TEXT, body TEXT, authorId TEXT, createdAt TEXT);
  CREATE TABLE IF NOT EXISTS notice_reads(noticeId TEXT, agentId TEXT, readAt TEXT, PRIMARY KEY(noticeId, agentId));
  CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, agentId TEXT, createdAt TEXT, lastAt TEXT);
  CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS locks(listingId TEXT PRIMARY KEY, agentId TEXT, at TEXT);
  CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT, agentId TEXT, action TEXT, target TEXT, detail TEXT, at TEXT);
  CREATE TABLE IF NOT EXISTS brands(slug TEXT PRIMARY KEY, data TEXT, updatedAt TEXT);
  CREATE TABLE IF NOT EXISTS listing_history(id INTEGER PRIMARY KEY AUTOINCREMENT, listingId TEXT, data TEXT, action TEXT, byId TEXT, at TEXT);
  CREATE INDEX IF NOT EXISTS ix_history ON listing_history(listingId, id);
  CREATE TABLE IF NOT EXISTS visits(id INTEGER PRIMARY KEY AUTOINCREMENT, day TEXT, at TEXT, vid TEXT, path TEXT, ref TEXT, src TEXT, device TEXT, staff INTEGER DEFAULT 0);
  CREATE INDEX IF NOT EXISTS ix_visits_day ON visits(day, vid);`);
  db.exec('PRAGMA busy_timeout=5000;');
}
const now = () => new Date().toISOString();
const STARTED_AT = new Date().toISOString();
// 예상 못한 오류 하나로 서버 전체가 꺼지지 않도록: 기록만 하고 계속 운영 (꺼지면 Railway 재시작 반복 → 사이트 502)
let lastError = null;
for (const ev of ['uncaughtException', 'unhandledRejection']) process.on(ev, e => { lastError = { at: new Date().toISOString(), ev, msg: String(e && e.message || e).slice(0, 300) }; console.log(`[error] ${ev}`, e && e.stack || e); });
// 볼륨 남은 용량 (MB). 가득 차면 DB 쓰기가 실패해 서버가 멈추므로 백업 정리에 사용
const diskFreeMB = () => { try { const s = fs.statfsSync(DATA_DIR); return Math.round(s.bavail * s.bsize / 1048576); } catch { return null; } };
const uid = (p = '') => p + crypto.randomBytes(8).toString('hex');
const hashPw = pw => { const salt = crypto.randomBytes(16).toString('hex'); return salt + ':' + crypto.scryptSync(pw, salt, 32).toString('hex'); };
const checkPw = (pw, h) => { if (!h) return false; const [salt, k] = h.split(':'); return crypto.timingSafeEqual(Buffer.from(k, 'hex'), crypto.scryptSync(pw, salt, 32)); };
const q = (sql, ...p) => db.prepare(sql).all(...p);
const q1 = (sql, ...p) => db.prepare(sql).get(...p);
const run = (sql, ...p) => db.prepare(sql).run(...p);
const setting = k => { const r = q1('SELECT value FROM settings WHERE key=?', k); return r ? JSON.parse(r.value) : null; };
const setSetting = (k, v) => run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, JSON.stringify(v));
const audit = (agentId, action, target, detail = '') => run('INSERT INTO audit(agentId,action,target,detail,at) VALUES(?,?,?,?,?)', agentId, action, String(target), typeof detail === 'string' ? detail : JSON.stringify(detail), now());
// 관리자 비밀번호 재설정: Railway 변수 ADMIN_RESET_PASSWORD 에 새 비밀번호를 넣고 재배포하면 admin 비밀번호가 그 값으로 바뀜.
// 같은 값으로는 한 번만 적용(이후 내 정보에서 바꾼 비밀번호를 되돌리지 않음). 적용 후 변수는 지워도 됨.
function adminReset() {
  const pw = String(process.env.ADMIN_RESET_PASSWORD || ''); if (pw.length < 8) { if (pw) console.log('[admin-reset] 8자 이상이어야 합니다 — 적용 안 함'); return; }
  const tag = crypto.createHash('sha256').update('cu-reset:' + pw).digest('hex').slice(0, 24); if (setting('adminResetApplied') === tag) return;
  if (!q1("SELECT 1 FROM agents WHERE id='admin'")) { const t = now(); run('INSERT INTO agents(id,name,role,mobile,tel,kakao,email,photo,intro,active,isAdmin,pass,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', 'admin', '총괄 관리자', '대표', '', '', '', '', '', '', 1, 1, hashPw(pw), t, t); }
  else run("UPDATE agents SET pass=?, active=1, isAdmin=1, updatedAt=? WHERE id='admin'", hashPw(pw), now());
  run("DELETE FROM sessions WHERE agentId='admin'"); setSetting('adminResetApplied', tag); audit('system', 'password_reset', 'admin', 'ADMIN_RESET_PASSWORD');
  console.log('[admin-reset] admin 비밀번호를 ADMIN_RESET_PASSWORD 값으로 바꿨습니다.');
}
// 사이트 정보·추적 ID: DB에 아직 없으면 저장소의 src/data/site.json 값으로 시작
function seedSite() { const f = path.join(ROOT, 'src/data/site.json'); if (!setting('site') && fs.existsSync(f)) try { setSetting('site', JSON.parse(fs.readFileSync(f, 'utf-8'))); } catch {} } // 헬퍼(q, q1, run) 정의 뒤에 시드

function seedIfEmpty() {
  if (q1('SELECT COUNT(*) c FROM agents').c > 0) return;
  const t = now();
  // 외부(창업미디어) 수집 담당자(legacy)는 계정을 만들지 않음 — 연락처·소속 검증 전이므로
  const agents = (fs.existsSync(path.join(ROOT, 'src/data/agents.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/agents.json'), 'utf-8')) : []).filter(a => !a.legacy);
  const defaultPw = process.env.ADMIN_PASSWORD || crypto.randomBytes(6).toString('base64url');
  run('INSERT INTO agents(id,name,role,mobile,tel,kakao,email,photo,intro,active,isAdmin,pass,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', 'admin', '총괄 관리자', '대표', process.env.ADMIN_MOBILE || '', '', '', '', '', '', 1, 1, hashPw(defaultPw), t, t);
  for (const a of agents) run('INSERT OR IGNORE INTO agents(id,name,role,mobile,tel,kakao,email,photo,intro,active,isAdmin,pass,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', a.id, a.name, a.role, a.mobile, a.tel, a.kakao, a.email, a.photo, a.intro, a.active ? 1 : 0, 0, hashPw(defaultPw), t, t);
  const listings = fs.existsSync(path.join(ROOT, 'src/data/listings.json')) ? JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/listings.json'), 'utf-8')) : [];
  const ins = db.prepare('INSERT OR IGNORE INTO listings(id,data,agentId,status,updatedAt,updatedBy) VALUES(?,?,?,?,?,?)');
  const ownIds = new Set(agents.map(a => a.id));
  for (const l of listings) {
    if (l.agentId && !ownIds.has(l.agentId)) { l.legacyAgent = { id: l.agentId, name: l.agentName, phone: l.agentPhone }; l.agentId = ''; l.agentName = ''; l.agentPhone = ''; }
    ins.run(l.id, JSON.stringify(l), l.agentId, l.status, l.updatedAt || t, 'import');
  }
  setSetting('sms', { provider: process.env.SMS_PROVIDER || 'none', sender: process.env.SMS_SENDER || '', aligoKey: process.env.ALIGO_KEY || '', aligoUser: process.env.ALIGO_USER || '', solapiKey: process.env.SOLAPI_KEY || '', solapiSecret: process.env.SOLAPI_SECRET || '' });
  console.log(`[seed] agents ${agents.length + 1}, listings ${listings.length}. admin 초기 비밀번호: ${defaultPw} — 로그인 후 내 정보에서 바로 변경하세요.`);
}

// ---------- 저장소 → DB 동기화 (개발자가 저장소에 추가한 새 항목만, 직원이 고친 값은 절대 덮어쓰지 않음) ----------
// 한 번 가져온 번호·주소는 repoSeen 에 기록 → 관리자가 지운 항목이 배포 때 되살아나지 않음
function syncFromRepo() {
  try {
    const seen = setting('repoSeen') || { listings: [], brands: [], posts: [] }; const S = k => new Set(seen[k] || []); const add = { listings: 0, brands: 0, posts: 0, siteKeys: 0 };
    const rf = f => { const x = path.join(ROOT, f); return fs.existsSync(x) ? JSON.parse(fs.readFileSync(x, 'utf-8')) : null; };
    const sl = S('listings'); for (const l of rf('src/data/listings.json') || []) { const id = String(l.id); if (sl.has(id)) continue; sl.add(id); if (!q1('SELECT 1 FROM listings WHERE id=?', id)) { run('INSERT INTO listings(id,data,agentId,status,updatedAt,updatedBy) VALUES(?,?,?,?,?,?)', id, JSON.stringify({ ...l, id }), l.agentId || '', l.status || 'active', l.updatedAt || now(), 'repo'); add.listings++; } }
    const sb = S('brands'); for (const b of rf('src/data/brands.json') || []) { if (!b.slug || sb.has(b.slug)) continue; sb.add(b.slug); if (!q1('SELECT 1 FROM brands WHERE slug=?', b.slug)) { run('INSERT INTO brands(slug,data,updatedAt) VALUES(?,?,?)', b.slug, JSON.stringify(b), b.updatedAt || now()); add.brands++; } }
    const site = setting('site'); const rs = rf('src/data/site.json'); if (site && rs) { for (const [k, v] of Object.entries(rs)) if (typeof v === 'string' && v && !site[k]) { site[k] = v; add.siteKeys++; } if (add.siteKeys) setSetting('site', site); }
    const sp = S('posts'); const pdir = path.join(ROOT, 'content/posts'); fs.mkdirSync(POSTS_DIR, { recursive: true });
    if (fs.existsSync(pdir)) for (const f of fs.readdirSync(pdir).filter(f => f.endsWith('.json'))) { if (sp.has(f)) continue; sp.add(f); if (!fs.existsSync(path.join(POSTS_DIR, f))) { fs.copyFileSync(path.join(pdir, f), path.join(POSTS_DIR, f)); add.posts++; } }
    setSetting('repoSeen', { listings: [...sl], brands: [...sb], posts: [...sp] });
    console.log(`[sync] 저장소 → DB 새 항목: 매장 ${add.listings}, 브랜드 ${add.brands}, 글 ${add.posts}, 사이트 설정 ${add.siteKeys}`);
  } catch (e) { console.log('[sync] skip', e.message); }
}

// ---------- 사진 폴더(브랜드별) 칸 추가 — 기존 사진은 첫 태그(브랜드)를 폴더로 ----------
function migratePhotoFolder() {
  try {
    if (!q('PRAGMA table_info(photos)').some(c => c.name === 'folder')) db.exec('ALTER TABLE photos ADD COLUMN folder TEXT');
    for (const r of q('SELECT id,tags FROM photos WHERE folder IS NULL')) { let t = []; try { t = JSON.parse(r.tags || '[]'); } catch {} run('UPDATE photos SET folder=? WHERE id=?', String(t[0] || '').slice(0, 40), r.id); }
  } catch (e) { console.log('[photos] folder migrate skip', e.message); }
}

// ---------- 1회 용어 정리 2: 운영 데이터 안의 '권리금' → '창업비용' (2026-11-16 업체 요청 — 매장 제목·설명·브랜드·공지·글) ----------
function migrateWords2() {
  if (setting('wordMigration2') >= 2) return;
  try {
    const OLD = '권리금'; const fx = t => String(t).split(OLD).join('창업비용'); const like = `%${OLD}%`; let n = 0;
    for (const r of q('SELECT id,data FROM listings WHERE data LIKE ?', like)) { run('UPDATE listings SET data=? WHERE id=?', fx(r.data), r.id); n++; }
    for (const r of q('SELECT slug,data FROM brands WHERE data LIKE ?', like)) { run('UPDATE brands SET data=? WHERE slug=?', fx(r.data), r.slug); n++; }
    for (const r of q('SELECT id,title,body FROM notices WHERE title LIKE ? OR body LIKE ?', like, like)) { run('UPDATE notices SET title=?,body=? WHERE id=?', fx(r.title), fx(r.body), r.id); n++; }
    if (fs.existsSync(POSTS_DIR)) for (const f of fs.readdirSync(POSTS_DIR).filter(f => f.endsWith('.json'))) { const x = path.join(POSTS_DIR, f); const t = fs.readFileSync(x, 'utf-8'); if (t.includes(OLD)) { fs.writeFileSync(x, fx(t)); n++; } }
    setSetting('wordMigration2', 2); audit('system', 'word_migration', '권리금→창업비용', String(n)); console.log(`[migrate] 권리금 → 창업비용 ${n}건`);
  } catch (e) { console.log('[migrate2] skip', e.message); }
}

// ---------- 1회 용어 정리: 운영 데이터 안의 '매물' → '매장' (2026-11-12 업체 요청) ----------
function migrateWords() {
  if (setting('wordMigration') >= 1) return;
  try {
    const fx = t => String(t).replace(/매물로/g, '매장으로').replace(/매물/g, '매장'); let n = 0;
    for (const r of q("SELECT id,data FROM listings WHERE data LIKE '%매물%'")) { run('UPDATE listings SET data=? WHERE id=?', fx(r.data), r.id); n++; }
    for (const r of q("SELECT slug,data FROM brands WHERE data LIKE '%매물%'")) { run('UPDATE brands SET data=? WHERE slug=?', fx(r.data), r.slug); n++; }
    for (const r of q("SELECT id,title,body FROM notices WHERE title LIKE '%매물%' OR body LIKE '%매물%'")) { run('UPDATE notices SET title=?,body=? WHERE id=?', fx(r.title), fx(r.body), r.id); n++; }
    if (fs.existsSync(POSTS_DIR)) for (const f of fs.readdirSync(POSTS_DIR).filter(f => f.endsWith('.json'))) { const x = path.join(POSTS_DIR, f); const t = fs.readFileSync(x, 'utf-8'); if (t.includes('매물')) { fs.writeFileSync(x, fx(t)); n++; } }
    setSetting('wordMigration', 1); audit('system', 'word_migration', '매물→매장', String(n)); console.log(`[migrate] '매물' → '매장' ${n}건`);
  } catch (e) { console.log('[migrate] skip', e.message); }
}

// ---------- 매장 변경 이력 (수정·삭제·일괄변경 직전 상태를 보관, 매장당 최근 60개) ----------
function snap(listingId, data, action, byId) {
  run('INSERT INTO listing_history(listingId,data,action,byId,at) VALUES(?,?,?,?,?)', String(listingId), typeof data === 'string' ? data : JSON.stringify(data), action, byId || '', now());
  run('DELETE FROM listing_history WHERE listingId=? AND id NOT IN (SELECT id FROM listing_history WHERE listingId=? ORDER BY id DESC LIMIT 60)', String(listingId), String(listingId));
}
// 동시 수정 자동 합치기: 내가 바꾼 칸만 최신본 위에 적용. 같은 칸을 둘 다 다르게 바꿨을 때만 충돌
const MERGE_SKIP = new Set(['id', 'createdAt', 'createdBy', 'updatedAt', 'updatedBy', 'source', 'legacyAgent', 'agentName', 'agentPhone', 'clientKey']);
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
function merge3(base, mine, theirs) {
  const out = { ...theirs }, conflicts = [], applied = [];
  for (const k of new Set([...Object.keys(base), ...Object.keys(mine)])) {
    if (MERGE_SKIP.has(k) || same(mine[k], base[k])) continue;
    applied.push(k);
    if (same(theirs[k], base[k]) || same(theirs[k], mine[k])) { out[k] = mine[k]; continue; }
    if ((k === 'images' || k === 'tags') && Array.isArray(mine[k]) && Array.isArray(theirs[k])) { const rm = (base[k] || []).filter(x => !mine[k].includes(x)); out[k] = [...mine[k], ...theirs[k].filter(x => !mine[k].includes(x) && !rm.includes(x))]; continue; }
    if (k === 'title' && !mine.titleManual) { out[k] = mine[k]; continue; }
    conflicts.push(k);
  }
  const theirChanged = Object.keys(theirs).filter(k => !MERGE_SKIP.has(k) && !same(theirs[k], base[k]));
  return { out, conflicts, applied, theirChanged };
}

// ---------- 자동 백업 (볼륨 안 backups/ 에 gzip JSON) — 부팅 때, 변경이 있으면 1시간마다, 매일 1회, 복원 직전 ----------
const BACKUP_TABLES = ['agents', 'listings', 'listing_history', 'brands', 'photos', 'inquiries', 'calls', 'messages', 'notices', 'notice_reads', 'settings', 'audit'];
const KEEP = { boot: 5, hourly: 24, daily: 30, prerestore: 10, manual: 20 };
// 볼륨이 부족하면 오래된 자동 백업부터 지워 공간 확보 (수동·복원 직전 백업은 3개까지는 남김)
function pruneBackups(minFreeMB) {
  if (!fs.existsSync(BK_DIR)) return; const free = diskFreeMB(); if (free == null || free >= minFreeMB) return;
  const files = fs.readdirSync(BK_DIR).filter(f => f.endsWith('.json.gz')).sort((a, b) => fs.statSync(path.join(BK_DIR, a)).mtimeMs - fs.statSync(path.join(BK_DIR, b)).mtimeMs);
  const byTag = {}; for (const f of files) (byTag[f.split('-')[0]] ||= []).push(f); let n = 0;
  for (const tag of ['boot', 'hourly', 'daily', 'manual', 'prerestore']) for (const f of (byTag[tag] || []).slice(0, Math.max(0, (byTag[tag] || []).length - 3))) { if ((diskFreeMB() ?? Infinity) >= minFreeMB) break; try { fs.unlinkSync(path.join(BK_DIR, f)); n++; } catch {} }
  console.log(`[backup] 볼륨 공간 부족(${free}MB) — 오래된 백업 ${n}개 정리, 남은 용량 ${diskFreeMB()}MB`);
}
const kst = () => new Date(Date.now() + 9 * 3600e3).toISOString();
function dumpAll() {
  const posts = fs.existsSync(POSTS_DIR) ? fs.readdirSync(POSTS_DIR).filter(f => f.endsWith('.json')).map(f => { try { return { file: f, data: JSON.parse(fs.readFileSync(path.join(POSTS_DIR, f), 'utf-8')) }; } catch { return null; } }).filter(Boolean) : [];
  return { app: 'changupguide', version: 2, at: now(), tables: Object.fromEntries(BACKUP_TABLES.map(t => [t, q(`SELECT * FROM ${t}`)])), posts };
}
function snapshotBackup(tag) {
  try {
    if (!db || !q1('SELECT COUNT(*) c FROM agents').c) return null;
    pruneBackups(500); const free = diskFreeMB(); if (free != null && free < 150) { console.log(`[backup] 볼륨 남은 용량 ${free}MB — 이번 백업은 건너뜀`); setSetting('lastBackup', { at: now(), ok: false, error: `볼륨 공간 부족 (${free}MB)` }); return null; }
    fs.mkdirSync(BK_DIR, { recursive: true }); const name = `${tag}-${kst().slice(0, 16).replace(/[-:]/g, '').replace('T', '-')}.json.gz`;
    fs.writeFileSync(path.join(BK_DIR, name), zlib.gzipSync(JSON.stringify(dumpAll())));
    const mine = fs.readdirSync(BK_DIR).filter(f => f.startsWith(tag + '-')).sort(); for (const f of mine.slice(0, Math.max(0, mine.length - (KEEP[tag] || 10)))) fs.unlinkSync(path.join(BK_DIR, f));
    setSetting('lastBackup', { at: now(), name, ok: true }); return name;
  } catch (e) { console.log('[backup] FAIL', e.message); try { setSetting('lastBackup', { at: now(), ok: false, error: e.message }); } catch {} return null; }
}
function periodicBackup() {
  const files = fs.existsSync(BK_DIR) ? fs.readdirSync(BK_DIR) : []; const day = kst().slice(0, 10).replace(/-/g, '');
  if (!files.some(f => f.startsWith(`daily-${day}`))) snapshotBackup('daily');
  const lastAudit = (q1('SELECT MAX(id) m FROM audit') || {}).m || 0; const st = setting('hourlyMark') || {};
  if (lastAudit > (st.audit || 0) && Date.now() - (st.t || 0) > 55 * 60 * 1000) { if (snapshotBackup('hourly')) setSetting('hourlyMark', { audit: lastAudit, t: Date.now() }); }
}
const backupKey = () => process.env.BACKUP_KEY || setting('backupKey') || (() => { const k = crypto.randomBytes(18).toString('base64url'); setSetting('backupKey', k); return k; })();
function restoreTables(tables, mode, me, posts) {
  const allow = { agents: 'id', listings: 'id', listing_history: null, brands: 'slug', photos: 'id', inquiries: 'id', calls: 'id', messages: 'id', notices: 'id', notice_reads: null, settings: 'key', audit: null };
  const cnt = {}; db.exec('BEGIN');
  try {
    for (const [t, rows] of Object.entries(tables)) {
      if (!(t in allow) || !Array.isArray(rows)) continue; if (mode === 'replace' && t !== 'agents') db.exec(`DELETE FROM ${t}`);
      const cols = q(`PRAGMA table_info(${t})`).map(c => c.name).filter(c => !((t === 'audit' || t === 'listing_history') && c === 'id')); let n = 0;
      for (const r of rows) { if (t === 'listings' && mode === 'merge') { const cur = q1('SELECT data FROM listings WHERE id=?', String(r.id)); if (cur && cur.data !== r.data) snap(r.id, cur.data, 'restore', me.id); } const use = cols.filter(c => c in r); if (!use.length) continue; run(`INSERT OR REPLACE INTO ${t}(${use.join(',')}) VALUES(${use.map(() => '?').join(',')})`, ...use.map(c => r[c] == null ? null : typeof r[c] === 'object' ? JSON.stringify(r[c]) : r[c])); n++; }
      cnt[t] = n;
    }
    if (!q1('SELECT 1 FROM agents WHERE id=? AND isAdmin=1 AND active=1', me.id)) throw new Error('복원 후 현재 관리자 계정이 사라지거나 비활성화됩니다. 백업 파일을 확인하세요.');
    db.exec('COMMIT');
  } catch (e) { db.exec('ROLLBACK'); throw e; }
  if (Array.isArray(posts)) { fs.mkdirSync(POSTS_DIR, { recursive: true }); for (const p of posts) if (p && /^[^/\\]+\.json$/.test(p.file || '')) fs.writeFileSync(path.join(POSTS_DIR, p.file), JSON.stringify(p.data, null, 1)); cnt.posts = posts.length; }
  return cnt;
}

function seedBrands() {
  if (q1('SELECT COUNT(*) c FROM brands').c > 0) return;
  const f = path.join(ROOT, 'src/data/brands.json'); if (!fs.existsSync(f)) return;
  const ins = db.prepare('INSERT OR IGNORE INTO brands(slug,data,updatedAt) VALUES(?,?,?)');
  for (const b of JSON.parse(fs.readFileSync(f, 'utf-8'))) ins.run(b.slug, JSON.stringify(b), b.updatedAt || now());
}

// 시작 순서 (아래 상수 정의 뒤에 실행): 부팅 백업 → 시드 → 저장소 새 항목 동기화 → 비밀번호 재설정 → 재빌드, 이후 20분마다 백업 점검
if (db) { setTimeout(guideTick, 20000); setInterval(guideTick, 5 * 60 * 1000); }
// 서버가 먼저 응답을 시작한 뒤(아래 listen) 무거운 시작 작업을 실행 — 배포 직후 502 시간을 줄임
function boot() {
  if (!db) return;
  for (const [n, f] of [['backup', () => snapshotBackup('boot')], ['seed', seedIfEmpty], ['brands', seedBrands], ['site', seedSite], ['sync', syncFromRepo], ['words', migrateWords], ['words2', migrateWords2], ['covers', migrateGuideCovers], ['folder', migratePhotoFolder], ['admin', adminReset], ['visits', pruneVisits]]) { try { f(); } catch (e) { console.log(`[boot] ${n} 실패 — 건너뜀:`, e.message); } }
  setTimeout(() => rebuild(), 1500); setInterval(() => { try { periodicBackup(); } catch (e) { console.log('[backup] 점검 실패', e.message); } }, 20 * 60 * 1000);
  console.log(`[boot] 시작 작업 완료 · 볼륨 남은 용량 ${diskFreeMB()}MB`);
}

// 이미 발행된 가이드 글의 썸네일을 무료 사진으로 교체 (img/og/… 그림 카드 → img/blog/…)
function migrateGuideCovers() {
  if (setting('guideCovers') >= 1) return;
  try {
    const C = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/blog-covers.json'), 'utf-8')); let n = 0;
    if (fs.existsSync(POSTS_DIR)) for (const f of fs.readdirSync(POSTS_DIR).filter(f => f.endsWith('.json'))) {
      const x = path.join(POSTS_DIR, f); const p = JSON.parse(fs.readFileSync(x, 'utf-8')); if (p.generator !== 'guide-v1' || !String(p.cover || '').startsWith('img/og/')) continue;
      const k = String(p.guideKey || '').startsWith('kw:') ? p.guideKey.replace(':', '-') : String(p.guideKey || '').split(':')[0]; if (!C[k]) continue;
      p.cover = C[k].file; fs.writeFileSync(x, JSON.stringify(p, null, 1)); n++;
    }
    setSetting('guideCovers', 1); console.log(`[migrate] 블로그 썸네일 교체 ${n}편`);
  } catch (e) { console.log('[migrate] covers skip', e.message); }
}

// ---------- 창업 인사이트 자동 발행: 하루 3편 (KST 09:05 메가커피 · 13:05 써브웨이 · 18:05 롯데리아, 구·시 지역별 — src/data/guide-brands.json), 처음 한 번 6편 ----------
// 운영(Railway)에서만 동작. 로컬에서 시험하려면 AUTO_POSTS=1
let guideBusy = false;
function runGuides(args, why) {
  return new Promise(res => { if (guideBusy) return res(1); guideBusy = true; exportData();
    const ch = spawn(process.execPath, [path.join(ROOT, 'tools/make_guides.mjs'), ...args], { cwd: ROOT, env: { ...process.env, ...BUILD_ENV }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; ch.stdout.on('data', d => out += d); ch.stderr.on('data', d => out += d);
    ch.on('error', e => { guideBusy = false; console.log('[guides] 실행 실패', e.message); res(1); });
    ch.on('close', code => { guideBusy = false; console.log(`[guides] ${why}: ${out.trim().split(String.fromCharCode(10)).slice(-3).join(' / ')}`); try { audit('system', 'post_auto', why, out.trim().split(String.fromCharCode(10)).filter(x => x.startsWith('발행:')).join(' | ').slice(0, 900)); } catch {} if (code === 0) scheduleRebuild(1500); res(code); });
  });
}
function guideTick() {
  if (!(ON_RAILWAY || process.env.AUTO_POSTS === '1') || process.env.AUTO_POSTS === '0') return;
  const k = new Date(Date.now() + 9 * 3600e3); const day = k.toISOString().slice(0, 10); const hm = k.getUTCHours() * 60 + k.getUTCMinutes();
  const SLOTS = [9 * 60 + 5, 13 * 60 + 5, 18 * 60 + 5]; const st = setting('guideRuns') || {};
  if (!st.initial) { setSetting('guideRuns', { initial: day, [day]: [0, 1, 2] }); runGuides(['--count', '6', '--date', day, '--now'], '첫 발행 6편'); return; }
  const done = st[day] || []; const i = SLOTS.findIndex((t, n) => hm >= t && !done.includes(n)); if (i < 0) return;
  const keep = Object.fromEntries(Object.entries(st).filter(([d]) => d === 'initial' || d >= new Date(Date.now() - 7 * 864e5 + 9 * 3600e3).toISOString().slice(0, 10)));
  setSetting('guideRuns', { ...keep, [day]: [...done, i] }); runGuides(['--count', '1', '--slot', String(i), '--date', day], `${['오전', '오후', '저녁'][i]} 발행`);
}

// ---------- 데이터 내보내기 + 재빌드 ----------
let rebuildTimer = null, building = false, pending = false;
function exportData() {
  const listings = q('SELECT data FROM listings').map(r => JSON.parse(r.data));
  const agents = q('SELECT * FROM agents').map(a => ({ id: a.id, name: a.name, role: a.role, mobile: a.mobile, tel: a.tel, kakao: a.kakao, email: a.email, photo: a.photo, intro: a.intro, active: !!a.active, isAdmin: !!a.isAdmin, listingCount: 0 })).filter(a => !a.isAdmin || a.id !== 'admin');
  for (const a of agents) a.listingCount = listings.filter(l => l.agentId === a.id && l.status === 'active').length;
  // 저장소(src/data)는 건드리지 않음 — 로컬 테스트 데이터가 커밋되어 운영에 섞이는 것을 막기 위해
  fs.mkdirSync(EXPORT_DIR, { recursive: true }); fs.mkdirSync(POSTS_DIR, { recursive: true });
  const wj = (f, v) => { const t = path.join(EXPORT_DIR, f + '.tmp'); fs.writeFileSync(t, JSON.stringify(v, null, 1)); fs.renameSync(t, path.join(EXPORT_DIR, f)); };
  wj('listings.json', listings);
  wj('agents.json', agents.sort((a, b) => b.listingCount - a.listingCount));
  const repoSite = path.join(ROOT, 'src/data/site.json'); wj('site.json', setting('site') || (fs.existsSync(repoSite) ? JSON.parse(fs.readFileSync(repoSite, 'utf-8')) : {}));
  wj('brands.json', q('SELECT data FROM brands').map(r => JSON.parse(r.data)).sort((a, b) => (b.sampleCount || 0) - (a.sampleCount || 0)));
}
function scheduleRebuild(delay = 8000) { clearTimeout(rebuildTimer); rebuildTimer = setTimeout(rebuild, delay); }
function rebuild() {
  if (building) { pending = true; return; }
  building = true; try { exportData(); } catch (e) { building = false; console.log('[build] 데이터 내보내기 실패', e.message); return; }
  const t = Date.now();
  // API 주소: 따로 지정하지 않으면 같은 서버(BASE 또는 '/') — 비어 있으면 사이트 폼·통화 알림·방문 집계가 데모 모드로 빠짐
  const child = spawn(process.execPath, [path.join(ROOT, 'build.mjs')], { cwd: ROOT, env: { ...process.env, ...BUILD_ENV, API_URL: process.env.API_URL || BASE || '/' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = ''; child.stdout.on('data', d => out += d); child.stderr.on('data', d => out += d);
  child.on('error', e => { building = false; console.log('[build] 실행 실패', e.message); });
  child.on('close', code => { building = false; setSetting('lastBuild', { at: now(), ok: code === 0, ms: Date.now() - t, log: out.slice(-2000) }); console.log(`[build] ${code === 0 ? 'ok' : 'FAIL'} ${Date.now() - t}ms`); if (code === 0) setTimeout(pingIndexNow, 5000); if (pending) { pending = false; rebuild(); } });
}

// ---------- IndexNow: 사이트가 다시 만들어지면 네이버·빙에 바뀐 주소 알림 ----------
let lastPing = 0;
async function pingIndexNow() {
  try {
    const site = (process.env.SITE_URL || '').replace(/\/$/, ''); if (!/^https:\/\//.test(site) || /railway\.app|github\.io|localhost/.test(site) || process.env.NOINDEX === '1') return;
    if (Date.now() - lastPing < 30 * 60 * 1000) return; lastPing = Date.now();
    const key = (fs.readFileSync(path.join(ROOT, 'src/data.mjs'), 'utf-8').match(/indexNowKey:\s*'([0-9a-f]{32})'/) || [])[1]; if (!key) return;
    // 새로 생겼거나 lastmod 가 바뀐 주소만 알림 (매번 전체를 보내면 검색엔진이 무시하거나 제한할 수 있음)
    const sm = fs.readFileSync(path.join(DIST, 'sitemap-1.xml'), 'utf-8');
    const cur = Object.fromEntries([...sm.matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]*)<\/lastmod>)?/g)].map(m => [m[1], m[2] || '']));
    const sent = setting('indexnowSent') || {}; const urls = Object.keys(cur).filter(u => sent[u] !== cur[u]).slice(0, 10000);
    if (!urls.length) return console.log('[indexnow] 바뀐 주소 없음');
    const host = new URL(site).host; const body = JSON.stringify({ host, key, keyLocation: `${site}/${key}.txt`, urlList: urls }); let ok = false;
    for (const ep of ['https://searchadvisor.naver.com/indexnow', 'https://api.indexnow.org/indexnow']) { const r = await fetch(ep, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body }).catch(e => ({ status: String(e) })); if (r.status === 200 || r.status === 202) ok = true; console.log(`[indexnow] ${ep} ${r.status} (${urls.length} urls)`); }
    if (ok) setSetting('indexnowSent', cur);
  } catch (e) { console.log('[indexnow] skip', e.message); }
}

// ---------- SMS ----------
// 담당자 없는 문의를 받을 사람: 직책이 '대표'인 관리자, 없으면 다른 관리자 (휴대폰 번호가 있는 계정만)
const chief = () => q("SELECT * FROM agents WHERE active=1 AND isAdmin=1 ORDER BY (TRIM(role)='대표') DESC, createdAt").find(a => /^01[016789]\d{7,8}$/.test(String(a.mobile || '').replace(/\D/g, ''))) || null;
const INQ_LABEL = { buy: '창업 의뢰', sell: '양도 의뢰', call: '전화 요청' }; const INQ_TITLE = '창업가이드 문의 알림';
// 문자 서비스가 보는 서버 IP (IP 미등록 오류가 났을 때만 확인)
const serverIp = async () => { try { const t = (await (await fetch('https://api.ipify.org', { signal: AbortSignal.timeout(4000) })).text()).trim(); return /^[0-9a-f.:]{7,45}$/i.test(t) ? t : '확인 실패'; } catch { return '확인 실패'; } };
async function sendSms(to, text, title = '창업가이드 통화 알림') {
  const cfg = setting('sms') || { provider: 'none' };
  const digits = String(to || '').replace(/[^\d]/g, '');
  if (!digits) return { ok: false, detail: '휴대폰 번호 없음' };
  try {
    if (cfg.provider === 'aligo') {
      const body = new URLSearchParams({ key: cfg.aligoKey, user_id: cfg.aligoUser, sender: cfg.sender, receiver: digits, msg: text, msg_type: text.length > 45 ? 'LMS' : 'SMS', title });
      const r = await fetch('https://apis.aligo.in/send/', { method: 'POST', body, signal: AbortSignal.timeout(10000) }); const j = await r.json();
      const ipErr = /-IP$/.test(String(j.message || '')) ? ` / 이 서버의 현재 IP: ${await serverIp()} (알리고 [문자API] > [신청/인증] > 발송 서버 IP에 등록되어 있어야 합니다)` : '';
      return { ok: String(j.result_code) === '1', detail: JSON.stringify(j).slice(0, 300) + ipErr };
    }
    if (cfg.provider === 'solapi') {
      const date = now(); const salt = crypto.randomBytes(16).toString('hex');
      const sig = crypto.createHmac('sha256', cfg.solapiSecret).update(date + salt).digest('hex');
      const r = await fetch('https://api.solapi.com/messages/v4/send', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `HMAC-SHA256 apiKey=${cfg.solapiKey}, date=${date}, salt=${salt}, signature=${sig}` }, body: JSON.stringify({ message: { to: digits, from: cfg.sender.replace(/[^\d]/g, ''), text } }) });
      const j = await r.json(); return { ok: r.ok, detail: JSON.stringify(j).slice(0, 300) };
    }
    return { ok: false, detail: '문자 발송 서비스 미설정 (기록만 남김)' };
  } catch (e) { return { ok: false, detail: String(e).slice(0, 300) }; }
}

// ---------- 방문 집계 (관리자 > 방문 통계) ----------
// 사이트 페이지가 열릴 때 보내는 신호(/api/seen)를 한 줄씩 기록. 방문자 구분은 브라우저에 저장한 임의 번호(없으면 IP·브라우저 해시) — IP 원문은 저장하지 않음.
// 검색·AI 크롤러는 제외, 로그인한 직원 방문은 staff=1 로 따로 표시해 통계에서 뺌. 기준 날짜는 한국 시간.
const kstDay = (d = new Date()) => new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
const dayAdd = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * 86400e3).toISOString().slice(0, 10);
const weekStart = day => dayAdd(day, -((new Date(day + 'T00:00:00Z').getUTCDay() + 6) % 7)); // 월요일 시작
const BOT_UA = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|preview|facebookexternalhit|embedly|python|curl|wget|httpclient|java\/|go-http|axios|node-fetch|okhttp|phantom|selenium|puppeteer|playwright|scrapy|yeti|daumoa|gptbot|chatgpt-user|claude-user|perplexity|bytespider|petal/i;
const SRC_RULES = [[/(^|\.)naver\.com$/, '네이버'], [/(^|\.)google\.[a-z.]+$/, '구글'], [/(^|\.)daum\.net$|(^|\.)kakao\.com$/, '다음·카카오'], [/(^|\.)bing\.com$/, '빙'], [/(^|\.)zum\.com$/, '줌'],
  [/chatgpt\.com$|openai\.com$/, 'AI · ChatGPT'], [/perplexity\.ai$/, 'AI · Perplexity'], [/gemini\.google\.com$|bard\.google\.com$/, 'AI · Gemini'], [/copilot\.microsoft\.com$/, 'AI · Copilot'], [/claude\.ai$/, 'AI · Claude'], [/(^|\.)wrtn\.ai$/, 'AI · 뤼튼'],
  [/instagram\.com$/, 'SNS · 인스타그램'], [/facebook\.com$|fb\.com$/, 'SNS · 페이스북'], [/youtube\.com$|youtu\.be$/, 'SNS · 유튜브'], [/(^|\.)band\.us$/, 'SNS · 밴드'], [/(^|\.)t\.co$|x\.com$|twitter\.com$/, 'SNS · X']];
function visitSource(refHost, utm, siteHost) {
  if (utm) { const u = utm.toLowerCase(); for (const [re, n] of SRC_RULES) if (re.test(u) || re.test(u + '.com')) return n; return '캠페인 · ' + utm.slice(0, 30); }
  if (!refHost) return '직접 방문';
  if (refHost === siteHost || refHost === 'www.' + siteHost || 'www.' + refHost === siteHost) return ''; // 사이트 안 이동
  if (/gemini\.google\.com$/.test(refHost)) return 'AI · Gemini';
  for (const [re, n] of SRC_RULES) if (re.test(refHost)) return n;
  return '기타 · ' + refHost.replace(/^www\./, '').slice(0, 40);
}
const seenRate = new Map(); setInterval(() => seenRate.clear(), 60e3).unref();
function recordVisit(req, body, me) {
  const ua = String(req.headers['user-agent'] || ''); if (!ua || BOT_UA.test(ua)) return 'bot';
  const ip = String(req.headers['cf-connecting-ip'] || String(req.headers['x-forwarded-for'] || '').split(',')[0] || req.socket.remoteAddress || '').trim();
  const r = (seenRate.get(ip) || 0) + 1; seenRate.set(ip, r); if (r > 120) return 'rate';
  let pth = String(body.p || '/').split(/[?#]/)[0].slice(0, 200); if (BASE && pth.startsWith(BASE)) pth = pth.slice(BASE.length) || '/'; if (!pth.startsWith('/') || pth.startsWith('/admin') || pth.startsWith('/api/')) return 'skip';
  let vid = String(body.v || ''); if (!/^[a-z0-9]{12,40}$/i.test(vid)) { let salt = setting('visitSalt'); if (!salt) { salt = crypto.randomBytes(16).toString('hex'); setSetting('visitSalt', salt); } vid = 'h' + crypto.createHash('sha256').update(salt + ip + ua).digest('hex').slice(0, 24); }
  const day = kstDay(); if (q1('SELECT COUNT(*) c FROM visits WHERE day=? AND vid=?', day, vid).c >= 500) return 'cap';
  let refHost = ''; try { refHost = body.r ? new URL(String(body.r)).hostname.toLowerCase() : ''; } catch {}
  let siteHost = ''; try { siteHost = new URL(process.env.SITE_URL || 'http://' + (req.headers.host || '')).hostname.toLowerCase().replace(/^www\./, ''); } catch {}
  const src = visitSource(refHost, String(body.u || '').replace(/[^\w.\-가-힣]/g, '').slice(0, 40), siteHost);
  const device = /iPad|Tablet/i.test(ua) ? 'tablet' : /Mobi|Android|iPhone/i.test(ua) ? 'mobile' : 'desktop';
  // Claude 앱 내장 브라우저(세느루 점검용, UA "Claude/x.y")는 직원 방문과 같이 통계에서 제외
  run('INSERT INTO visits(day,at,vid,path,ref,src,device,staff) VALUES(?,?,?,?,?,?,?,?)', day, now(), vid, pth, src ? refHost.slice(0, 80) : '', src, device, me || /\bClaude\/\d/.test(ua) ? 1 : 0);
  return 'ok';
}
function pruneVisits() {
  // 1회: 2026-11-25 세느루 점검 중 들어간 방문(점검용 브라우저 1대)을 직원 방문으로 표시
  if (!setting('visitsFix1125')) { const n = run("UPDATE visits SET staff=1 WHERE vid='6e625264f65b4d8bbf388c554d41141e'").changes; setSetting('visitsFix1125', true); console.log(`[visits] 점검용 방문 ${n}줄 직원 방문으로 표시`); } const n = run('DELETE FROM visits WHERE day < ?', dayAdd(kstDay(), -800)).changes; if (n) console.log(`[visits] 800일 지난 방문 기록 ${n}줄 정리`); }
// 자체 집계 시작(2026-11-24) 전 기록: GA4에서 옮긴 날짜별 합계(src/data/visits-ga4.json, 한국 접속 기준). 그 날짜들은 이 값으로 채움
let GA_HIST = null;
function gaHist() { if (!GA_HIST) { try { GA_HIST = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/visits-ga4.json'), 'utf-8')); } catch { GA_HIST = { days: {} }; } } return GA_HIST; }
const gaDay = d => { const h = gaHist(); const x = h.days && h.days[d]; return x && (!h.until || d <= h.until) ? x.kr : null; };
function gaSum(a, b) { let visitors = 0, views = 0, newV = 0, n = 0; for (const [d, x] of Object.entries(gaHist().days || {})) if (d >= a && d <= b) { const g = gaDay(d); if (g) { visitors += g.visitors; views += g.views; newV += g.new; n++; } } return { visitors, views, new: newV, days: n }; }
function visitStats(sp) {
  const today = kstDay(); const unit = ['day', 'week', 'month'].includes(sp.get('unit')) ? sp.get('unit') : 'day';
  const isDay = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(Date.parse(s));
  let to = isDay(sp.get('to')) ? sp.get('to') : today; if (to > today) to = today;
  let from = isDay(sp.get('from')) ? sp.get('from') : unit === 'day' ? dayAdd(to, -29) : unit === 'week' ? dayAdd(weekStart(to), -7 * 11) : to.slice(0, 5) + '01-01';
  if (unit === 'month' && !isDay(sp.get('from'))) from = dayAdd(to.slice(0, 7) + '-01', -335).slice(0, 7) + '-01';
  if (from > to) [from, to] = [to, from]; if (from < dayAdd(to, -800)) from = dayAdd(to, -800);
  const key = d => unit === 'day' ? d : unit === 'week' ? weekStart(d) : d.slice(0, 7);
  const label = k => unit === 'day' ? k : unit === 'week' ? `${k} ~ ${dayAdd(k, 6)}` : k;
  // 기간 안의 모든 칸(방문 0인 날 포함)을 순서대로
  const keys = []; for (let d = from; d <= to; d = dayAdd(d, 1)) { const k = key(d); if (keys[keys.length - 1] !== k) keys.push(k); }
  const rows = q('SELECT day, vid, COUNT(*) n FROM visits WHERE day>=? AND day<=? AND staff=0 GROUP BY day, vid', from, to);
  const first = new Map(q('SELECT vid, MIN(day) d FROM visits WHERE staff=0 AND vid IN (SELECT DISTINCT vid FROM visits WHERE day>=? AND day<=? AND staff=0) GROUP BY vid', from, to).map(r => [r.vid, r.d]));
  const B = new Map(keys.map(k => [k, { vids: new Set(), fresh: new Set(), views: 0 }])); const all = new Set(); let views = 0;
  for (const r of rows) { const b = B.get(key(r.day)); if (!b) continue; b.vids.add(r.vid); b.views += r.n; if (first.get(r.vid) === r.day) b.fresh.add(r.vid); all.add(r.vid); views += r.n; }
  // GA4 기록 날짜는 그 값을 더함 (주간·월간 칸에서는 일별 합)
  let gaV = 0, gaPV = 0; for (let d = from; d <= to; d = dayAdd(d, 1)) { const g = gaDay(d); if (!g) continue; const b = B.get(key(d)); if (!b) continue; b.ga = (b.ga || 0) + 1; b.gaV = (b.gaV || 0) + g.visitors; b.gaN = (b.gaN || 0) + g.new; b.gaPV = (b.gaPV || 0) + g.views; gaV += g.visitors; gaPV += g.views; }
  const series = keys.map(k => { const b = B.get(k); return { key: k, label: label(k), start: unit === 'month' ? k + '-01' : k, visitors: b.vids.size + (b.gaV || 0), newVisitors: b.fresh.size + (b.gaN || 0), views: b.views + (b.gaPV || 0), ga: b.ga ? (b.ga > 1 || b.vids.size ? 'sum' : 'day') : '' }; });
  const span = (a, b) => { const r = q1('SELECT COUNT(DISTINCT vid) v, COUNT(*) n FROM visits WHERE day>=? AND day<=? AND staff=0', a, b); const g = gaSum(a, b); return { visitors: r.v + g.visitors, views: r.n + g.views, ga: g.days > 0 }; };
  const ws = weekStart(today), ms = today.slice(0, 8) + '01', elapsed = Math.round((Date.parse(today) - Date.parse(ws)) / 86400e3);
  const lastMs = dayAdd(ms, -1).slice(0, 8) + '01', lastMe = dayAdd(ms, -1), lastSame = dayAdd(lastMs, Number(today.slice(8)) - 1);
  const summary = {
    today: { ...span(today, today), prev: span(dayAdd(today, -1), dayAdd(today, -1)), prevLabel: '어제' },
    week: { ...span(ws, today), prev: span(dayAdd(ws, -7), dayAdd(ws, -7 + elapsed)), prevLabel: '지난주 같은 기간' },
    month: { ...span(ms, today), prev: span(lastMs, lastSame < lastMe ? lastSame : lastMe), prevLabel: '지난달 같은 기간' },
    total: span('0000-01-01', today),
  };
  const W = 'day>=? AND day<=? AND staff=0';
  return {
    unit, from, to, today, series, totals: { visitors: all.size + gaV, views: views + gaPV, ga: gaV + gaPV > 0 }, summary, gaUntil: gaHist().until || null,
    pages: q(`SELECT path, COUNT(*) views, COUNT(DISTINCT vid) visitors FROM visits WHERE ${W} GROUP BY path ORDER BY views DESC LIMIT 20`, from, to),
    sources: q(`SELECT src, COUNT(*) n, COUNT(DISTINCT vid) visitors FROM visits WHERE ${W} AND src!='' GROUP BY src ORDER BY n DESC LIMIT 20`, from, to),
    devices: q(`SELECT device, COUNT(DISTINCT vid) visitors FROM visits WHERE ${W} GROUP BY device`, from, to),
    staffViews: q1('SELECT COUNT(*) c FROM visits WHERE day>=? AND day<=? AND staff=1', from, to).c,
    since: (q1('SELECT MIN(day) d FROM visits') || {}).d || null, gaSince: Object.keys(gaHist().days || {}).sort()[0] || null,
  };
}

// ---------- HTTP 유틸 ----------
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
const readBody = req => new Promise((resolve, reject) => { let b = ''; req.on('data', c => { b += c; if (b.length > 25e6) { reject(new Error('too large')); req.destroy(); } }); req.on('end', () => { try { resolve(b ? JSON.parse(b) : {}); } catch { resolve({}); } }); req.on('error', reject); });
const cookies = req => Object.fromEntries((req.headers.cookie || '').split(';').map(c => c.trim().split('=')).filter(c => c[0]));
function user(req) { const t = cookies(req).cu_sess || (req.headers.authorization || '').replace('Bearer ', ''); if (!t) return null; const s = q1('SELECT * FROM sessions WHERE token=?', t); if (!s) return null; run('UPDATE sessions SET lastAt=? WHERE token=?', now(), t); const a = q1('SELECT * FROM agents WHERE id=? AND active=1', s.agentId); return a ? { ...a, isAdmin: !!a.isAdmin, pass: undefined } : null; }
const pub = a => a && ({ id: a.id, name: a.name, role: a.role, mobile: a.mobile, tel: a.tel, kakao: a.kakao, email: a.email, photo: a.photo, intro: a.intro, active: !!a.active, isAdmin: !!a.isAdmin, createdAt: a.createdAt, updatedAt: a.updatedAt });
const fixWords = l => { for (const k of ['title', 'summary', 'description', 'titleRaw']) if (typeof l[k] === 'string') l[k] = l[k].split('권리금').join('창업비용').replace(/매물로/g, '매장으로').replace(/매물/g, '매장'); return l; };
const canEdit = (u, l) => u.isAdmin || l.agentId === u.id || (l.createdBy === u.id && !l.agentId);

// ---------- 통화 알림 ----------
// 아이폰은 확인 창에서 [통화]를 눌러야 화면이 넘어가므로 짧게, 안드로이드는 번호판만 열리므로 걸지 않고 돌아올 시간을 둔다(밀리초)
const CALL_WAIT = { ios: Number(process.env.CALL_WAIT_IOS || 3000), android: Number(process.env.CALL_WAIT_ANDROID || 15000) };
async function settleCall(id) {
  try {
    const c = q1("SELECT * FROM calls WHERE id=? AND smsStatus='pending'", id); if (!c) return;
    run("UPDATE calls SET smsStatus='sending' WHERE id=?", id);
    const site = (process.env.SITE_URL || '').replace(/\/$/, '');
    const when = new Date(c.createdAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', hour12: false, month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    const known = c.listingId && q1('SELECT 1 FROM listings WHERE id=?', c.listingId);
    const text = known ? `[창업가이드] 고객이 아래 매장을 보고 전화를 걸었습니다.\n\nNo.${c.listingId} ${c.title}\n${site}${BASE}/listing/${c.listingId}/\n\n${when}` : `[창업가이드] 고객이 담당자 페이지를 보고 전화를 걸었습니다.\n${when}`;
    // 같은 기기가 1분 안에 같은 매장으로 다시 걸면 문자는 한 번만
    const again = q1("SELECT 1 FROM calls WHERE id!=? AND agentId=? AND listingId=? AND ua=? AND smsStatus='sent' AND createdAt>?", id, c.agentId, c.listingId, c.ua, new Date(new Date(c.createdAt).getTime() - 60000).toISOString());
    const sms = again ? { ok: true, detail: '1분 안에 다시 걸어 문자는 한 번만 보냄' } : c.phone ? await sendSms(c.phone, text) : { ok: false, detail: '담당자 없음' };
    run('UPDATE calls SET smsStatus=?, smsDetail=? WHERE id=?', sms.ok ? 'sent' : 'failed', sms.detail, id);
  } catch (e) { console.log('[call] 통화 알림 실패', e.message); try { run("UPDATE calls SET smsStatus='failed', smsDetail=? WHERE id=?", String(e.message).slice(0, 200), id); } catch {} }
}
// 확인하는 사이 서버가 다시 켜졌으면: 10분 안의 것만 이어서 보내고 나머지는 닫음
function resumeCalls() {
  run("UPDATE calls SET smsStatus='failed', smsDetail='서버 재시작으로 확인하지 못함' WHERE smsStatus='sending' OR (smsStatus='pending' AND createdAt<?)", new Date(Date.now() - 600000).toISOString());
  for (const c of q("SELECT id FROM calls WHERE smsStatus='pending'")) setTimeout(() => settleCall(c.id), CALL_WAIT.android);
}

// ---------- 라우팅 ----------
async function api(req, res, url) {
  const p = url.pathname.replace(/^\/api/, ''); const m = req.method; const me = user(req);
  const need = () => { if (!me) { json(res, 401, { error: '로그인이 필요합니다' }); return false; } return true; };
  const needAdmin = () => { if (!me || !me.isAdmin) { json(res, 403, { error: '관리자 권한이 필요합니다' }); return false; } return true; };
  const body = m === 'POST' || m === 'PUT' ? await readBody(req) : {};

  // --- 공개 ---
  // 전화 연결: 고객이 전화 앱으로 넘어가면(leave) 대기로 적고, 기다리는 동안 돌아오면(back) 통화로 이어지지 않은 것으로 보고 문자를 보내지 않음
  if (p === '/call-events' && m === 'POST') {
    const cid = /^c[a-z0-9]{10,40}$/.test(String(body.cid || '')) ? String(body.cid) : '';
    if (body.ev === 'back') { if (cid) run("UPDATE calls SET smsStatus='canceled', smsDetail='전화를 걸지 않고 돌아와 문자를 보내지 않음' WHERE id=? AND smsStatus='pending'", cid); return json(res, 200, { ok: true }); }
    const id = cid || uid('c'); if (q1('SELECT 1 FROM calls WHERE id=?', id)) return json(res, 200, { ok: true });
    const l = body.listingId ? q1('SELECT data FROM listings WHERE id=?', String(body.listingId)) : null; const ld = l ? JSON.parse(l.data) : null;
    const agent = q1('SELECT * FROM agents WHERE id=?', body.agentId || (ld && ld.agentId) || '') || (ld ? q1('SELECT * FROM agents WHERE mobile=?', ld.agentPhone) : null);
    run('INSERT INTO calls(id,listingId,agentId,phone,title,url,ua,smsStatus,smsDetail,createdAt) VALUES(?,?,?,?,?,?,?,?,?,?)', id, String(body.listingId || '').slice(0, 20), agent ? agent.id : '', agent ? agent.mobile : '', String(ld ? ld.title : (body.title || '')).slice(0, 200), String(body.url || '').slice(0, 300), String(body.ua || '').slice(0, 200), 'pending', '통화로 이어지는지 확인 중', now());
    setTimeout(() => settleCall(id), body.ios === true ? CALL_WAIT.ios : CALL_WAIT.android);
    return json(res, 200, { ok: true });
  }
  if (p === '/seen' && m === 'POST') { try { recordVisit(req, body, me); } catch (e) { console.log('[visits] 기록 실패', e.message); } res.writeHead(204, { 'Cache-Control': 'no-store' }); return res.end(); }
  if (p === '/visits' && m === 'GET') { if (!needAdmin()) return; return json(res, 200, visitStats(url.searchParams)); }
  if (p === '/inquiries' && m === 'POST') {
    const l = body.listingId ? q1('SELECT data FROM listings WHERE id=?', String(body.listingId)) : null; const ld = l ? JSON.parse(l.data) : null;
    const agentId = body.agentId || (ld && ld.agentId) || '';
    body.message = [String(body.message || '').trim(), body.region && `희망지역 ${body.region}`, (body.brand || body.brandWish) && `브랜드 ${body.brand || body.brandWish}`, body.interest].filter(Boolean).map(String).join(' / '); // 창업 문의 양식의 지역·브랜드·관심 조건을 문자와 문의함 내용으로
    const id = uid('i'); const t = now();
    run('INSERT INTO inquiries(id,type,name,phone,message,listingId,agentId,data,status,note,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', id, body.type || 'sms', String(body.name || '').slice(0, 40), String(body.phone || '').slice(0, 20), String(body.message || '').slice(0, 1000), body.listingId || '', agentId, JSON.stringify(body).slice(0, 4000), 'new', '', t, t);
    const agent = agentId ? q1('SELECT * FROM agents WHERE id=?', agentId) : null;
    const site = (process.env.SITE_URL || '').replace(/\/$/, '');
    const boss = chief(), to = agent || boss, who = agent ? '담당자' : '대표';
    const smsText = body.type === 'call' // PC에서 전화 연결을 누른 고객: 매장 정보와 링크를 함께, 바로 전화하도록
      ? `[창업가이드] ${agent ? '' : '(담당자 없음) '}PC에서 전화 연결을 요청한 고객입니다. 지금 전화해 주세요.\n\n${body.name} ${body.phone}${ld ? `\n\nNo.${ld.id} ${ld.title}\n${site}${BASE}/listing/${ld.id}/` : ''}`
      : `[창업가이드] ${agent ? '' : '담당자 없는 '}새 ${INQ_LABEL[body.type] || '문자 상담'}: ${body.name} ${body.phone}${ld ? ` / No.${ld.id} ${ld.title}` : ''} / ${String(body.message || '').slice(0, 60)} → ${site}${BASE}/admin/`;
    if (to) sendSms(to.mobile, smsText, INQ_TITLE).then(r => run('UPDATE inquiries SET note=? WHERE id=?', r.ok ? who + ' 문자 발송됨' : who + ' 문자 미발송: ' + r.detail, id));
    if (agent && boss && boss.id !== agent.id && setting('notifyAdmin')) sendSms(boss.mobile, `[창업가이드] 새 ${INQ_LABEL[body.type] || '문자 상담'} ${body.name} ${body.phone} (담당 ${agent.name})`, INQ_TITLE);
    return json(res, 200, { ok: true, id });
  }
  if (p === '/auth/login' && m === 'POST') {
    const a = q1('SELECT * FROM agents WHERE id=? AND active=1', String(body.id || '').trim());
    if (!a || !checkPw(String(body.password || ''), a.pass)) { audit(body.id, 'login_fail', ''); return json(res, 401, { error: '아이디 또는 비밀번호가 올바르지 않습니다' }); }
    const token = uid('s'); run('INSERT INTO sessions(token,agentId,createdAt,lastAt) VALUES(?,?,?,?)', token, a.id, now(), now()); audit(a.id, 'login', '');
    res.setHeader('Set-Cookie', `cu_sess=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 86400}${process.env.SITE_URL?.startsWith('https') ? '; Secure' : ''}`);
    return json(res, 200, { user: pub(a), token });
  }
  if (p === '/auth/logout' && m === 'POST') { const t = cookies(req).cu_sess; if (t) run('DELETE FROM sessions WHERE token=?', t); res.setHeader('Set-Cookie', 'cu_sess=; Path=/; Max-Age=0'); return json(res, 200, { ok: true }); }
  if (p === '/me') { if (!need()) return; const unread = q1('SELECT COUNT(*) c FROM messages WHERE toId=? AND readAt IS NULL', me.id).c + q1('SELECT COUNT(*) c FROM notices n WHERE NOT EXISTS(SELECT 1 FROM notice_reads r WHERE r.noticeId=n.id AND r.agentId=?)', me.id).c; return json(res, 200, { user: pub(me), unread, demo: false }); }

  // --- 매장 ---
  if (p === '/listings' && m === 'GET') { if (!need()) return; const rows = q('SELECT data, updatedBy FROM listings ORDER BY updatedAt DESC').map(r => ({ ...JSON.parse(r.data), updatedBy: r.updatedBy })); return json(res, 200, { items: rows }); }
  if (p === '/listings' && m === 'POST') {
    if (!need()) return; const l = fixWords(body.listing || body); const t = now();
    // 네트워크 재시도로 같은 등록이 두 번 들어오면 처음 것을 돌려줌
    if (l.clientKey && /^[\w-]{8,64}$/.test(l.clientKey)) { const ex = q1('SELECT data FROM listings WHERE data LIKE ?', `%"clientKey":"${l.clientKey}"%`); if (ex) return json(res, 200, { item: JSON.parse(ex.data), duplicateOf: null, repeated: true }); } else delete l.clientKey;
    l.id = l.id && !q1('SELECT 1 FROM listings WHERE id=?', String(l.id)) ? String(l.id) : String(Math.max(800000, ...q('SELECT id FROM listings').map(r => Number(r.id) || 0)) + 1);
    if (!me.isAdmin || !l.agentId) l.agentId = me.id;
    const ag = q1('SELECT * FROM agents WHERE id=?', l.agentId); if (ag) { l.agentName = ag.name; l.agentPhone = ag.mobile; }
    l.createdAt = t; l.updatedAt = t; l.status = l.status || 'active'; l.createdBy = me.id; l.source = 'own'; if (!me.isAdmin) delete l.verified;
    // 중복 경고: 같은 담당자·같은 지역·브랜드·창업비용
    const dup = q('SELECT data FROM listings WHERE agentId=? AND status!=?', l.agentId, 'archived').map(r => JSON.parse(r.data)).find(x => x.sido === l.sido && x.gugun === l.gugun && (x.brand || x.kind2) === (l.brand || l.kind2) && x.premium === l.premium && x.sales === l.sales);
    run('INSERT INTO listings(id,data,agentId,status,updatedAt,updatedBy) VALUES(?,?,?,?,?,?)', l.id, JSON.stringify(l), l.agentId, l.status, t, me.id); audit(me.id, 'listing_create', l.id, l.title); scheduleRebuild();
    return json(res, 200, { item: l, duplicateOf: dup ? dup.id : null });
  }
  // --- 일괄 변경 (관리자): 담당자·상태·검증 ---
  if (p === '/listings/bulk' && m === 'POST') {
    if (!needAdmin()) return; const ids = (body.ids || []).map(String).slice(0, 2000); const patch = body.patch || {}; let n = 0;
    const ag = patch.agentId ? q1('SELECT * FROM agents WHERE id=?', patch.agentId) : null; if (patch.agentId && !ag) return json(res, 400, { error: '없는 담당자' });
    for (const id of ids) {
      const row = q1('SELECT data FROM listings WHERE id=?', id); if (!row) continue; const l = JSON.parse(row.data);
      snap(id, row.data, 'bulk', me.id);
      if (ag) { l.agentId = ag.id; l.agentName = ag.name; l.agentPhone = ag.mobile; }
      if (patch.status && ['active', 'held', 'done', 'archived'].includes(patch.status)) l.status = patch.status;
      if (patch.verified != null) l.verified = !!patch.verified;
      l.updatedAt = now(); run('UPDATE listings SET data=?,agentId=?,status=?,updatedAt=?,updatedBy=? WHERE id=?', JSON.stringify(l), l.agentId, l.status, l.updatedAt, me.id, id); n++;
    }
    if (ag) run('INSERT INTO messages(id,fromId,toId,listingId,body,readAt,createdAt) VALUES(?,?,?,?,?,?,?)', uid('m'), me.id, ag.id, '', `매장 ${n}건이 ${ag.name}님 담당으로 배정되었습니다.`, null, now());
    audit(me.id, 'listing_bulk', ids.length, patch); scheduleRebuild(); return json(res, 200, { ok: true, n });
  }
  let mm;
  if ((mm = p.match(/^\/listings\/([^/]+)$/))) {
    if (!need()) return; const row = q1('SELECT * FROM listings WHERE id=?', mm[1]); if (!row) return json(res, 404, { error: '없는 매장' }); const cur = JSON.parse(row.data);
    if (m === 'GET') { const lock = q1('SELECT * FROM locks WHERE listingId=? AND agentId!=? AND at>?', mm[1], me.id, new Date(Date.now() - 120000).toISOString()); return json(res, 200, { item: cur, lock: lock ? { agentId: lock.agentId, name: (q1('SELECT name FROM agents WHERE id=?', lock.agentId) || {}).name, at: lock.at } : null }); }
    if (!canEdit(me, cur)) return json(res, 403, { error: '본인 담당 매장만 수정할 수 있습니다. 담당자 변경은 관리자에게 요청하세요.' });
    if (m === 'PUT') {
      let l = fixWords(body.listing || body); let merged = null;
      if (body.baseUpdatedAt && body.baseUpdatedAt !== cur.updatedAt) {
        const by = (q1('SELECT name FROM agents WHERE id=?', row.updatedBy) || {}).name || row.updatedBy;
        const baseItem = body.baseItem && typeof body.baseItem === 'object' && body.baseItem.updatedAt === body.baseUpdatedAt ? body.baseItem : null;
        if (!baseItem) return json(res, 409, { error: `${by}님이 먼저 수정했습니다. 새로고침 후 다시 시도하세요.`, current: cur, by });
        const r = merge3(baseItem, l, cur);
        if (r.conflicts.length && !body.force) return json(res, 409, { error: `${by}님이 같은 항목을 먼저 고쳤습니다.`, conflicts: r.conflicts.map(k => ({ key: k, mine: l[k], theirs: cur[k] })), current: cur, by });
        if (body.force) for (const k of r.conflicts) r.out[k] = l[k];
        l = r.out; merged = { by, theirFields: r.theirChanged, forced: body.force ? r.conflicts : [] };
      }
      if (!me.isAdmin) l.agentId = cur.agentId; const ag = q1('SELECT * FROM agents WHERE id=?', l.agentId); if (ag) { l.agentName = ag.name; l.agentPhone = ag.mobile; }
      l.id = cur.id; l.createdAt = cur.createdAt; l.createdBy = cur.createdBy; l.source = cur.source; l.legacyAgent = cur.legacyAgent; if (!me.isAdmin) l.verified = cur.verified; l.updatedAt = now();
      l.clientKey = cur.clientKey; snap(cur.id, row.data, 'update', me.id);
      run('UPDATE listings SET data=?,agentId=?,status=?,updatedAt=?,updatedBy=? WHERE id=?', JSON.stringify(l), l.agentId, l.status, l.updatedAt, me.id, l.id); run('DELETE FROM locks WHERE listingId=?', l.id); audit(me.id, merged ? 'listing_merge' : 'listing_update', l.id, merged ? `${l.title} (+${merged.by})` : l.title); scheduleRebuild();
      return json(res, 200, { item: l, merged });
    }
    if (m === 'DELETE') { snap(cur.id, row.data, 'archive', me.id); cur.status = 'archived'; cur.updatedAt = now(); run('UPDATE listings SET data=?,status=?,updatedAt=?,updatedBy=? WHERE id=?', JSON.stringify(cur), 'archived', cur.updatedAt, me.id, cur.id); audit(me.id, 'listing_archive', cur.id); scheduleRebuild(); return json(res, 200, { ok: true }); }
  }
  if ((mm = p.match(/^\/listings\/([^/]+)\/history$/)) && m === 'GET') {
    if (!need()) return; const row = q1('SELECT * FROM listings WHERE id=?', mm[1]); if (!row) return json(res, 404, { error: '없는 매장' });
    const hs = q('SELECT * FROM listing_history WHERE listingId=? ORDER BY id DESC LIMIT 60', mm[1]); let next = JSON.parse(row.data); const names = Object.fromEntries(q('SELECT id,name FROM agents').map(a => [a.id, a.name]));
    const items = hs.map(h => { const d = JSON.parse(h.data); const changed = [...new Set([...Object.keys(d), ...Object.keys(next)])].filter(k => !MERGE_SKIP.has(k) && !same(d[k], next[k])); const it = { id: h.id, action: h.action, by: names[h.byId] || h.byId, at: h.at, savedAt: d.updatedAt, changed, before: Object.fromEntries(changed.map(k => [k, d[k]])), after: Object.fromEntries(changed.map(k => [k, next[k]])) }; next = d; return it; });
    return json(res, 200, { items, current: { updatedAt: row.updatedAt, by: names[row.updatedBy] || row.updatedBy } });
  }
  if ((mm = p.match(/^\/listings\/([^/]+)\/history\/(\d+)\/restore$/)) && m === 'POST') {
    if (!need()) return; const row = q1('SELECT * FROM listings WHERE id=?', mm[1]); if (!row) return json(res, 404, { error: '없는 매장' }); const cur = JSON.parse(row.data); if (!canEdit(me, cur)) return json(res, 403, { error: '본인 담당 매장만 되돌릴 수 있습니다' });
    const h = q1('SELECT * FROM listing_history WHERE id=? AND listingId=?', Number(mm[2]), mm[1]); if (!h) return json(res, 404, { error: '없는 이력' });
    const l = JSON.parse(h.data); if (!me.isAdmin) { l.agentId = cur.agentId; l.verified = cur.verified; } const ag = q1('SELECT * FROM agents WHERE id=?', l.agentId); if (ag) { l.agentName = ag.name; l.agentPhone = ag.mobile; }
    Object.assign(l, { id: cur.id, createdAt: cur.createdAt, createdBy: cur.createdBy, source: cur.source, legacyAgent: cur.legacyAgent, clientKey: cur.clientKey, updatedAt: now() });
    snap(cur.id, row.data, 'revert', me.id); run('UPDATE listings SET data=?,agentId=?,status=?,updatedAt=?,updatedBy=? WHERE id=?', JSON.stringify(l), l.agentId, l.status, l.updatedAt, me.id, l.id); audit(me.id, 'listing_revert', l.id, `이력 #${h.id}`); scheduleRebuild(); return json(res, 200, { item: l });
  }
  if ((mm = p.match(/^\/listings\/([^/]+)\/lock$/)) && m === 'POST') { if (!need()) return; run('INSERT INTO locks(listingId,agentId,at) VALUES(?,?,?) ON CONFLICT(listingId) DO UPDATE SET agentId=excluded.agentId, at=excluded.at', mm[1], me.id, now()); return json(res, 200, { ok: true }); }

  // --- 사진 폴더 (브랜드별) — 빈 폴더도 저장, 이름 바꾸기·삭제(사진은 미분류로)·여러 장 이동 ---
  const fname = v => String(v ?? '').trim().replace(/[<>"'`\/\\|]/g, '').replace(/\s+/g, ' ').slice(0, 40);
  const savedFolders = () => (setting('photoFolders') || []).filter(Boolean);
  if (p === '/photo-folders' && m === 'GET') { if (!need()) return; const cnt = Object.fromEntries(q("SELECT IFNULL(folder,'') f, COUNT(*) n FROM photos GROUP BY IFNULL(folder,'')").map(r => [r.f, r.n])); const names = [...new Set([...savedFolders(), ...Object.keys(cnt).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'ko')); return json(res, 200, { items: names.map(n => ({ name: n, n: cnt[n] || 0 })), none: cnt[''] || 0 }); }
  if (p === '/photo-folders' && m === 'POST') { if (!need()) return; const n = fname(body.name); if (!n) return json(res, 400, { error: '폴더 이름을 입력하세요' }); const sv = savedFolders(); if (sv.includes(n) || q1('SELECT 1 FROM photos WHERE folder=? LIMIT 1', n)) return json(res, 400, { error: `"${n}" 폴더가 이미 있습니다` }); setSetting('photoFolders', [...sv, n]); audit(me.id, 'folder_create', n); return json(res, 200, { ok: true, name: n }); }
  if ((mm = p.match(/^\/photo-folders\/(.+)$/)) && (m === 'PUT' || m === 'DELETE')) {
    if (!need()) return; const from = fname(decodeURIComponent(mm[1])); if (!from) return json(res, 400, { error: '폴더 이름이 없습니다' });
    if (m === 'PUT') { const to = fname(body.name); if (!to) return json(res, 400, { error: '새 이름을 입력하세요' }); if (to !== from && (savedFolders().includes(to) || q1('SELECT 1 FROM photos WHERE folder=? LIMIT 1', to)) && !body.merge) return json(res, 409, { error: `"${to}" 폴더가 이미 있습니다. 합칠까요?`, exists: true });
      const n = run('UPDATE photos SET folder=? WHERE folder=?', to, from).changes; setSetting('photoFolders', [...new Set(savedFolders().map(x => x === from ? to : x).concat(to))]); audit(me.id, 'folder_rename', from, `→${to} (${n}장)`); return json(res, 200, { ok: true, name: to, moved: n }); }
    const n = run("UPDATE photos SET folder='' WHERE folder=?", from).changes; setSetting('photoFolders', savedFolders().filter(x => x !== from)); audit(me.id, 'folder_delete', from, `${n}장 → 미분류`); return json(res, 200, { ok: true, moved: n });
  }
  if (p === '/photos/move' && m === 'POST') { if (!need()) return; const ids = (body.ids || []).map(String).slice(0, 1000); const to = fname(body.folder); let n = 0; for (const id of ids) n += run('UPDATE photos SET folder=? WHERE id=?', to, id).changes; if (to && !savedFolders().includes(to)) setSetting('photoFolders', [...savedFolders(), to]); audit(me.id, 'photo_move', `${n}장`, to || '미분류'); return json(res, 200, { ok: true, n, folder: to }); }

  // --- 사진 ---
  if (p === '/photos' && m === 'GET') { if (!need()) return; return json(res, 200, { items: q('SELECT * FROM photos ORDER BY createdAt DESC').map(r => ({ ...r, tags: JSON.parse(r.tags || '[]') })) }); }
  if (p === '/photos' && m === 'POST') {
    if (!need()) return; const { name, data, tags = [], w, h } = body; const folder = String(body.folder || '').trim().replace(/[<>"'`]/g, '').slice(0, 40); const mt = String(data || '').match(/^data:(image\/(jpeg|png|webp|gif));base64,(.+)$/); if (!mt) return json(res, 400, { error: '이미지 데이터가 올바르지 않습니다' });
    const buf = Buffer.from(mt[3], 'base64'); if (buf.length > 8e6) return json(res, 400, { error: '8MB 이하로 올려주세요' });
    const id = uid('p'); const ext = mt[2] === 'jpeg' ? 'jpg' : mt[2]; const file = `photos/u_${id}.${ext}`;
    fs.mkdirSync(path.join(PHOTO_DIR, 'thumb'), { recursive: true }); fs.writeFileSync(path.join(PHOTO_DIR, `u_${id}.${ext}`), buf);
    // 썸네일: 클라이언트가 보낸 thumb(data URL) 우선, 없으면 원본 복사
    const th = String(body.thumb || '').match(/^data:image\/(jpeg|png|webp);base64,(.+)$/); fs.writeFileSync(path.join(PHOTO_DIR, 'thumb', `u_${id}.${ext}`), th ? Buffer.from(th[2], 'base64') : buf);
    run('INSERT INTO photos(id,file,thumb,name,agentId,tags,w,h,size,createdAt,folder) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id, file, file.replace('photos/', 'photos/thumb/'), String(name || '').slice(0, 80), me.id, JSON.stringify(tags), w || 0, h || 0, buf.length, now(), folder); audit(me.id, 'photo_upload', id, name);
    return json(res, 200, { item: { id, file, thumb: file.replace('photos/', 'photos/thumb/'), name, agentId: me.id, tags, folder, createdAt: now() } });
  }
  if ((mm = p.match(/^\/photos\/([^/]+)$/)) && m === 'PUT') { if (!need()) return; const ph = q1('SELECT * FROM photos WHERE id=?', mm[1]); if (!ph) return json(res, 404, { error: '없는 사진' }); const folder = String(body.folder ?? ph.folder ?? '').trim().replace(/[<>"'`]/g, '').slice(0, 40); run('UPDATE photos SET folder=? WHERE id=?', folder, mm[1]); audit(me.id, 'photo_move', mm[1], folder); return json(res, 200, { ok: true, folder }); }
  if ((mm = p.match(/^\/photos\/([^/]+)$/)) && m === 'DELETE') { if (!need()) return; const ph = q1('SELECT * FROM photos WHERE id=?', mm[1]); if (!ph) return json(res, 404, {}); if (!me.isAdmin && ph.agentId !== me.id) return json(res, 403, { error: '본인이 올린 사진만 삭제할 수 있습니다' }); const used = q('SELECT id FROM listings WHERE data LIKE ?', `%${ph.file}%`); if (used.length) return json(res, 400, { error: `매장 ${used.map(u => u.id).join(', ')}에서 사용 중입니다 (삭제됨 매장 포함 — 복구 대비 보관)` }); run('DELETE FROM photos WHERE id=?', mm[1]); audit(me.id, 'photo_delete', mm[1], ph.file); for (const f of [ph.file, ph.thumb]) { const x = path.join(PHOTO_DIR, String(f).replace(/^photos\//, '')); if (x.startsWith(PHOTO_DIR)) try { fs.unlinkSync(x); } catch {} } return json(res, 200, { ok: true }); }

  // --- 담당자 ---
  if (p === '/agents' && m === 'GET') { if (!need()) return; return json(res, 200, { items: q('SELECT * FROM agents ORDER BY isAdmin DESC, name').map(pub) }); }
  if (p === '/agents' && m === 'POST') { if (!needAdmin()) return; const a = body; if (!a.id || !/^[a-z0-9_]{3,20}$/i.test(a.id)) return json(res, 400, { error: '아이디는 영문·숫자 3~20자' }); if (q1('SELECT 1 FROM agents WHERE id=?', a.id)) return json(res, 400, { error: '이미 있는 아이디' }); const t = now(); run('INSERT INTO agents(id,name,role,mobile,tel,kakao,email,photo,intro,active,isAdmin,pass,createdAt,updatedAt) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', a.id, a.name, a.role || '창업전문가', a.mobile, a.tel || '', a.kakao || '', a.email || '', a.photo || '', a.intro || '', 1, a.isAdmin ? 1 : 0, hashPw(a.password || 'changeme1234'), t, t); audit(me.id, 'agent_create', a.id); scheduleRebuild(); return json(res, 200, { item: pub(q1('SELECT * FROM agents WHERE id=?', a.id)) }); }
  if ((mm = p.match(/^\/agents\/([^/]+)$/)) && m === 'PUT') {
    if (!need()) return; const id = mm[1]; if (!me.isAdmin && me.id !== id) return json(res, 403, { error: '본인 정보만 수정할 수 있습니다' }); const a = body; const cur = q1('SELECT * FROM agents WHERE id=?', id); if (!cur) return json(res, 404, {});
    if (a.password) { if (!me.isAdmin && !checkPw(String(a.currentPassword || ''), cur.pass)) return json(res, 400, { error: '현재 비밀번호가 올바르지 않습니다' }); run('UPDATE agents SET pass=? WHERE id=?', hashPw(a.password), id); audit(me.id, 'password_change', id); }
    run('UPDATE agents SET name=?,role=?,mobile=?,tel=?,kakao=?,email=?,photo=?,intro=?,active=?,isAdmin=?,updatedAt=? WHERE id=?', a.name ?? cur.name, a.role ?? cur.role, a.mobile ?? cur.mobile, a.tel ?? cur.tel, a.kakao ?? cur.kakao, a.email ?? cur.email, a.photo ?? cur.photo, a.intro ?? cur.intro, me.isAdmin && a.active != null ? (a.active ? 1 : 0) : cur.active, me.isAdmin && a.isAdmin != null ? (a.isAdmin ? 1 : 0) : cur.isAdmin, now(), id);
    // 담당자 이름·번호 변경 → 매장에 반영
    const ag = q1('SELECT * FROM agents WHERE id=?', id); for (const r of q('SELECT id,data FROM listings WHERE agentId=?', id)) { const l = JSON.parse(r.data); l.agentName = ag.name; l.agentPhone = ag.mobile; run('UPDATE listings SET data=? WHERE id=?', JSON.stringify(l), r.id); }
    audit(me.id, 'agent_update', id); scheduleRebuild(); return json(res, 200, { item: pub(ag) });
  }
  if ((mm = p.match(/^\/listings\/([^/]+)\/reassign$/)) && m === 'POST') { if (!needAdmin()) return; const row = q1('SELECT * FROM listings WHERE id=?', mm[1]); if (!row) return json(res, 404, {}); const l = JSON.parse(row.data); const ag = q1('SELECT * FROM agents WHERE id=?', body.agentId); if (!ag) return json(res, 400, { error: '없는 담당자' }); snap(l.id, row.data, 'reassign', me.id); const prev = l.agentId; l.agentId = ag.id; l.agentName = ag.name; l.agentPhone = ag.mobile; l.updatedAt = now(); run('UPDATE listings SET data=?,agentId=?,updatedAt=?,updatedBy=? WHERE id=?', JSON.stringify(l), ag.id, l.updatedAt, me.id, l.id); run('INSERT INTO messages(id,fromId,toId,listingId,body,readAt,createdAt) VALUES(?,?,?,?,?,?,?)', uid('m'), me.id, ag.id, l.id, `매장 No.${l.id} (${l.title}) 담당이 ${prev}에서 ${ag.name}님으로 변경되었습니다.`, null, now()); if (prev && prev !== ag.id) run('INSERT INTO messages(id,fromId,toId,listingId,body,readAt,createdAt) VALUES(?,?,?,?,?,?,?)', uid('m'), me.id, prev, l.id, `매장 No.${l.id} (${l.title}) 담당이 ${ag.name}님으로 이관되었습니다.`, null, now()); audit(me.id, 'listing_reassign', l.id, `${prev}→${ag.id}`); scheduleRebuild(); return json(res, 200, { item: l }); }

  if ((mm = p.match(/^\/agents\/([^/]+)\/transfer$/)) && m === 'POST') {
    if (!needAdmin()) return; const from = mm[1]; const to = q1('SELECT * FROM agents WHERE id=?', String(body.toId || '')); if (!to) return json(res, 400, { error: '이관받을 직원을 선택하세요' });
    const rows = q("SELECT data FROM listings WHERE agentId=? AND status!='archived'", from); for (const r of rows) { const l = JSON.parse(r.data); snap(l.id, r.data, 'transfer', me.id); l.agentId = to.id; l.agentName = to.name; l.agentPhone = to.mobile; l.updatedAt = now(); run('UPDATE listings SET data=?,agentId=?,updatedAt=?,updatedBy=? WHERE id=?', JSON.stringify(l), to.id, l.updatedAt, me.id, l.id); }
    run("UPDATE inquiries SET agentId=? WHERE agentId=? AND status IN ('new','contacted')", to.id, from);
    run('INSERT INTO messages(id,fromId,toId,listingId,body,readAt,createdAt) VALUES(?,?,?,?,?,?,?)', uid('m'), me.id, to.id, '', `${from} 직원의 매장 ${rows.length}건과 진행 중 문의가 ${to.name}님에게 이관되었습니다.`, null, now());
    audit(me.id, 'agent_transfer', from, `→${to.id} ${rows.length}건`); scheduleRebuild(); return json(res, 200, { ok: true, n: rows.length });
  }

  // --- 브랜드 관리 ---
  if (p === '/brands' && m === 'GET') { if (!need()) return; return json(res, 200, { items: q('SELECT data FROM brands').map(r => JSON.parse(r.data)) }); }
  if ((p === '/brands' && m === 'POST') || ((mm = p.match(/^\/brands\/([^/]+)$/)) && m === 'PUT')) {
    if (!needAdmin()) return; const b = body.brand || body; const slug = m === 'PUT' ? decodeURIComponent(mm[1]) : String(b.slug || '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '');
    if (!slug) return json(res, 400, { error: '영문 주소(slug)를 입력하세요' }); if (m === 'POST' && q1('SELECT 1 FROM brands WHERE slug=?', slug)) return json(res, 400, { error: '이미 있는 브랜드 주소' });
    const cur = m === 'PUT' ? JSON.parse((q1('SELECT data FROM brands WHERE slug=?', slug) || { data: '{}' }).data) : {};
    const it = { ...cur, ...b, slug, updatedAt: now(), updatedBy: me.id }; if (!it.name) return json(res, 400, { error: '브랜드명을 입력하세요' }); run('INSERT INTO brands(slug,data,updatedAt) VALUES(?,?,?) ON CONFLICT(slug) DO UPDATE SET data=excluded.data, updatedAt=excluded.updatedAt', slug, JSON.stringify(it), it.updatedAt);
    audit(me.id, m === 'POST' ? 'brand_create' : 'brand_update', slug, b.name); scheduleRebuild(); return json(res, 200, { item: it });
  }
  if ((mm = p.match(/^\/brands\/([^/]+)$/)) && m === 'DELETE') { if (!needAdmin()) return; run('DELETE FROM brands WHERE slug=?', decodeURIComponent(mm[1])); audit(me.id, 'brand_delete', mm[1]); scheduleRebuild(); return json(res, 200, { ok: true }); }

  // --- 백업·복원 (관리자) ---
  if (p === '/backup' && m === 'GET') {
    const keyOk = req.headers['x-backup-key'] && crypto.createHash('sha256').update(String(req.headers['x-backup-key'])).digest('hex') === crypto.createHash('sha256').update(backupKey()).digest('hex');
    if (!keyOk && !needAdmin()) return; const dump = dumpAll();
    audit(me ? me.id : 'pc-backup', 'backup', ''); res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="changupguide-backup-${now().slice(0, 10)}.json"`, 'Cache-Control': 'no-store' }); return res.end(JSON.stringify(dump));
  }
  if (p === '/restore' && m === 'POST') {
    if (!needAdmin()) return; const d = body.backup || body; const mode = body.mode === 'replace' ? 'replace' : 'merge';
    // 매장 JSON 배열만 올린 경우: 매장 불러오기(같은 번호는 덮어씀)
    const tables = Array.isArray(d) ? { listings: d.map(l => ({ id: String(l.id), data: JSON.stringify({ source: 'import', ...l, id: String(l.id) }), agentId: l.agentId || '', status: l.status || 'active', updatedAt: l.updatedAt || now(), updatedBy: me.id })) } : d.tables;
    if (!tables || typeof tables !== 'object') return json(res, 400, { error: '백업 파일 형식이 아닙니다' });
    const pre = snapshotBackup('prerestore'); let cnt;
    try { cnt = restoreTables(tables, mode, me, Array.isArray(d) ? null : d.posts); } catch (e) { return json(res, 400, { error: String(e.message || e) }); }
    audit(me.id, 'restore', mode, { ...cnt, pre }); scheduleRebuild(100); return json(res, 200, { ok: true, counts: cnt, pre });
  }
  if (p === '/backups' && m === 'GET') {
    if (!needAdmin()) return; const files = fs.existsSync(BK_DIR) ? fs.readdirSync(BK_DIR).filter(f => f.endsWith('.json.gz')).map(f => { const st = fs.statSync(path.join(BK_DIR, f)); return { name: f, size: st.size, at: st.mtime.toISOString(), kind: f.split('-')[0] }; }).sort((a, b) => b.at.localeCompare(a.at)) : [];
    let dbBytes = 0; try { dbBytes = fs.statSync(path.join(DATA_DIR, 'app.db')).size; } catch {}
    return json(res, 200, { items: files, storage: { persistent: PERSISTENT, railway: ON_RAILWAY, volume: VOLUME, dataDir: DATA_DIR, dbBytes, lastBackup: setting('lastBackup') }, backupKey: process.env.BACKUP_KEY ? '(Railway 변수 BACKUP_KEY 사용 중)' : backupKey() });
  }
  if (p === '/backups' && m === 'POST') { if (!needAdmin()) return; const name = snapshotBackup('manual'); audit(me.id, 'backup_snapshot', name || 'fail'); return name ? json(res, 200, { ok: true, name }) : json(res, 500, { error: '백업을 만들지 못했습니다' }); }
  if ((mm = p.match(/^\/backups\/([\w.-]+\.json\.gz)$/)) && m === 'GET') {
    if (!needAdmin()) return; const f = path.join(BK_DIR, mm[1]); if (!fs.existsSync(f)) return json(res, 404, { error: '없는 백업' });
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="changupguide-${mm[1].replace('.json.gz', '')}.json"`, 'Cache-Control': 'no-store' }); return res.end(zlib.gunzipSync(fs.readFileSync(f)));
  }
  if ((mm = p.match(/^\/backups\/([\w.-]+\.json\.gz)\/restore$/)) && m === 'POST') {
    if (!needAdmin()) return; const f = path.join(BK_DIR, mm[1]); if (!fs.existsSync(f)) return json(res, 404, { error: '없는 백업' });
    const d = JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString('utf-8')); const pre = snapshotBackup('prerestore'); let cnt;
    try { cnt = restoreTables(d.tables || {}, body.mode === 'merge' ? 'merge' : 'replace', me, d.posts); } catch (e) { return json(res, 400, { error: String(e.message || e) }); }
    audit(me.id, 'restore', mm[1], { ...cnt, pre }); scheduleRebuild(100); return json(res, 200, { ok: true, counts: cnt, pre });
  }

  // --- 문의·통화 ---
  if (p === '/inquiries' && m === 'GET') { if (!need()) return; const rows = me.isAdmin ? q('SELECT * FROM inquiries ORDER BY createdAt DESC LIMIT 500') : q('SELECT * FROM inquiries WHERE agentId=? OR agentId=\'\' ORDER BY createdAt DESC LIMIT 300', me.id); return json(res, 200, { items: rows.map(r => ({ ...r, data: JSON.parse(r.data || '{}') })) }); }
  if ((mm = p.match(/^\/inquiries\/([^/]+)$/)) && m === 'PUT') { if (!need()) return; const cur = q1('SELECT * FROM inquiries WHERE id=?', mm[1]); if (!cur) return json(res, 404, {}); if (!me.isAdmin && cur.agentId && cur.agentId !== me.id) return json(res, 403, { error: '담당 문의만 처리할 수 있습니다' }); run('UPDATE inquiries SET status=?,note=?,agentId=?,updatedAt=? WHERE id=?', body.status || cur.status, body.note ?? cur.note, me.isAdmin && body.agentId != null ? body.agentId : (cur.agentId || me.id), now(), mm[1]); audit(me.id, 'inquiry_update', mm[1], body.status);
    // 관리자가 담당자를 새로 배정하면 그 직원에게 문자 (본인 배정, 완료·스팸 처리한 문의는 제외)
    let sms = null; const next = q1('SELECT * FROM inquiries WHERE id=?', mm[1]);
    if (me.isAdmin && next.agentId && next.agentId !== cur.agentId && next.agentId !== me.id && ['new', 'contacted'].includes(next.status)) { const ag = q1('SELECT * FROM agents WHERE id=? AND active=1', next.agentId); if (ag) { const r = await sendSms(ag.mobile, `[창업가이드] 문의 담당자로 배정되었습니다. ${INQ_LABEL[cur.type] || '문자 상담'}: ${cur.name} ${cur.phone}${cur.listingId ? ` / No.${cur.listingId}` : ''} / ${String(cur.message || '').slice(0, 60)} → ${(process.env.SITE_URL || '').replace(/\/$/, '')}${BASE}/admin/`, INQ_TITLE); sms = { ok: r.ok, name: ag.name, detail: r.detail }; } }
    return json(res, 200, { ok: true, sms }); }
  if (p === '/calls' && m === 'GET') { if (!need()) return; return json(res, 200, { items: me.isAdmin ? q('SELECT * FROM calls ORDER BY createdAt DESC LIMIT 500') : q('SELECT * FROM calls WHERE agentId=? ORDER BY createdAt DESC LIMIT 300', me.id) }); }

  // --- 메시지·공지 (양방향 소통) ---
  if (p === '/messages' && m === 'GET') { if (!need()) return; const rows = q('SELECT * FROM messages WHERE fromId=? OR toId=? OR (toId=\'*\') ORDER BY createdAt DESC LIMIT 500', me.id, me.id); run('UPDATE messages SET readAt=? WHERE toId=? AND readAt IS NULL', now(), me.id); return json(res, 200, { items: rows }); }
  if (p === '/messages' && m === 'POST') { if (!need()) return; const to = String(body.toId || ''); if (!to) return json(res, 400, { error: '받는 사람' }); if (to === '*' && !me.isAdmin) return json(res, 403, { error: '전체 메시지는 관리자만' }); const id = uid('m'); run('INSERT INTO messages(id,fromId,toId,listingId,body,readAt,createdAt) VALUES(?,?,?,?,?,?,?)', id, me.id, to, body.listingId || '', String(body.body || '').slice(0, 2000), null, now()); const ag = to !== '*' ? q1('SELECT * FROM agents WHERE id=?', to) : null; if (ag && body.sms) sendSms(ag.mobile, `[창업가이드 관리자] ${me.name}: ${String(body.body).slice(0, 70)}`); return json(res, 200, { ok: true, id }); }
  if (p === '/notices' && m === 'GET') { if (!need()) return; const rows = q('SELECT n.*, (SELECT COUNT(*) FROM notice_reads r WHERE r.noticeId=n.id) reads, EXISTS(SELECT 1 FROM notice_reads r WHERE r.noticeId=n.id AND r.agentId=?) readByMe FROM notices n ORDER BY createdAt DESC LIMIT 100', me.id); return json(res, 200, { items: rows }); }
  if (p === '/notices' && m === 'POST') { if (!needAdmin()) return; const id = uid('n'); run('INSERT INTO notices(id,title,body,authorId,createdAt) VALUES(?,?,?,?,?)', id, String(body.title || '').slice(0, 100), String(body.body || '').slice(0, 4000), me.id, now()); if (body.sms) for (const a of q('SELECT * FROM agents WHERE active=1 AND isAdmin=0')) sendSms(a.mobile, `[창업가이드 공지] ${body.title}`); return json(res, 200, { ok: true, id }); }
  if ((mm = p.match(/^\/notices\/([^/]+)\/read$/)) && m === 'POST') { if (!need()) return; run('INSERT OR IGNORE INTO notice_reads(noticeId,agentId,readAt) VALUES(?,?,?)', mm[1], me.id, now()); return json(res, 200, { ok: true }); }

  // --- 글 발행 ---
  if (p === '/posts' && m === 'GET') { if (!need()) return; const dir = POSTS_DIR; const items = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => { const p2 = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf-8')); return { slug: p2.slug, title: p2.title, date: p2.date, status: p2.status, listingId: p2.listingId, category: p2.category }; }).sort((a, b) => b.date.localeCompare(a.date)) : []; return json(res, 200, { items }); }
  if (p === '/posts/generate' && m === 'POST') { if (!needAdmin()) return; exportData(); const child = spawn(process.execPath, [path.join(ROOT, 'tools/make_guides.mjs'), '--count', String(Math.min(6, Number(body.count) || 3)), '--now'], { cwd: ROOT, env: { ...process.env, ...BUILD_ENV }, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; child.stdout.on('data', d => out += d); child.stderr.on('data', d => out += d); child.on('close', code => { scheduleRebuild(1000); json(res, 200, { ok: code === 0, log: out }); }); return; }
  if ((mm = p.match(/^\/posts\/([^/]+)$/)) && m === 'PUT') { if (!needAdmin()) return; if (!/^[^/\\.][^/\\]*$/.test(mm[1])) return json(res, 400, {}); const f = path.join(POSTS_DIR, decodeURIComponent(mm[1]) + '.json'); if (!fs.existsSync(f)) return json(res, 404, {}); const p2 = JSON.parse(fs.readFileSync(f, 'utf-8')); Object.assign(p2, { title: body.title ?? p2.title, status: body.status ?? p2.status, body: body.body ?? p2.body, desc: body.desc ?? p2.desc, updated: now() }); fs.writeFileSync(f, JSON.stringify(p2, null, 1)); scheduleRebuild(); return json(res, 200, { ok: true }); }

  // --- 설정·운영 ---
  if (p === '/settings' && m === 'GET') { if (!needAdmin()) return; const s = setting('sms') || {}; return json(res, 200, { sms: { ...s, aligoKey: s.aligoKey ? '••••' + String(s.aligoKey).slice(-4) : '', solapiSecret: s.solapiSecret ? '••••' : '' }, notifyAdmin: !!setting('notifyAdmin'), site: setting('site') || {}, lastBuild: setting('lastBuild'), siteUrl: process.env.SITE_URL || '', base: BASE }); }
  if (p === '/settings' && m === 'PUT') { if (!needAdmin()) return; if (body.sms) { const cur = setting('sms') || {}; const s = { ...cur, ...body.sms }; if (String(body.sms.aligoKey || '').startsWith('••••')) s.aligoKey = cur.aligoKey; if (String(body.sms.solapiSecret || '').startsWith('••••')) s.solapiSecret = cur.solapiSecret; setSetting('sms', s); } if (body.notifyAdmin != null) setSetting('notifyAdmin', !!body.notifyAdmin); if (body.site) { const cur = setting('site') || {}; const v = {}; for (const k of ['phone', 'email', 'hours', 'gaId', 'gtmId', 'naverWa', 'clarityId', 'googleVerification', 'naverVerification', 'bingVerification']) v[k] = String(body.site[k] ?? cur[k] ?? '').trim().replace(/[<>"'`]/g, '').slice(0, 120); setSetting('site', v); scheduleRebuild(); } audit(me.id, 'settings', ''); return json(res, 200, { ok: true }); }
  if (p === '/settings/test-sms' && m === 'POST') { if (!needAdmin()) return; const to = String(body.to || me.mobile || '').replace(/\D/g, ''); if (!/^01[016789]\d{7,8}$/.test(to)) return json(res, 400, { error: '받을 휴대폰 번호를 확인하세요' }); const r = await sendSms(to, '[창업가이드] 문자 발송 테스트입니다.'); return json(res, 200, r); }
  if (p === '/rebuild' && m === 'POST') { if (!needAdmin()) return; scheduleRebuild(100); return json(res, 200, { ok: true }); }
  if (p === '/audit' && m === 'GET') { if (!needAdmin()) return; return json(res, 200, { items: q('SELECT * FROM audit ORDER BY id DESC LIMIT 300') }); }
  if (p === '/stats' && m === 'GET') { if (!need()) return; const mine = me.isAdmin ? '' : ` AND agentId='${me.id.replace(/'/g, '')}'`; return json(res, 200, { listings: q1(`SELECT COUNT(*) c FROM listings WHERE status='active'${mine}`).c, held: q1(`SELECT COUNT(*) c FROM listings WHERE status='held'${mine}`).c, newInquiries: q1(`SELECT COUNT(*) c FROM inquiries WHERE status='new'${me.isAdmin ? '' : ` AND (agentId='${me.id.replace(/'/g, '')}' OR agentId='')`}`).c, callsToday: q1(`SELECT COUNT(*) c FROM calls WHERE createdAt>=?${mine}`, new Date(Date.now() - 86400000).toISOString()).c, lastBuild: setting('lastBuild'), storage: me.isAdmin ? { persistent: PERSISTENT, lastBackup: setting('lastBackup') } : undefined, visits: me.isAdmin ? (() => { const d = kstDay(), y = dayAdd(d, -1); const c = x => { const r = q1('SELECT COUNT(DISTINCT vid) v, COUNT(*) n FROM visits WHERE day=? AND staff=0', x); const g = gaDay(x); return g ? { v: r.v + g.visitors, n: r.n + g.views } : r; }; return { today: c(d), yesterday: c(y) }; })() : undefined }); }
  json(res, 404, { error: 'not found' });
}

// ---------- 정적 ----------
let _rd = { mtime: 0, map: {} };
function urlRedirects() { try { const f = path.join(DIST, 'redirects.json'); const mt = fs.statSync(f).mtimeMs; if (mt !== _rd.mtime) _rd = { mtime: mt, map: JSON.parse(fs.readFileSync(f, 'utf-8')) }; } catch {} return _rd.map; }
function serveStatic(req, res, url) {
  let p; try { p = decodeURIComponent(url.pathname); } catch { res.writeHead(400); return res.end(); }
  if (BASE && p.startsWith(BASE)) p = p.slice(BASE.length) || '/';
  if (p.includes('..')) { res.writeHead(400); return res.end(); }
  // 하이픈 있던 옛 허브 주소(/brand/mega-coffee/ 등) → 새 주소로 영구 이동 (표는 빌드가 dist/redirects.json 으로 만든다)
  { const rd = urlRedirects(); for (const o in rd) if (p === o.slice(0, -1) || p.startsWith(o)) { res.writeHead(301, { Location: BASE + rd[o] + p.slice(o.length) + url.search, 'Cache-Control': 'public, max-age=86400' }); return res.end(); } }
  let file = path.join(DIST, p);
  if (p.endsWith('/')) file = path.join(file, 'index.html');
  else if (!path.extname(file) && fs.existsSync(path.join(file, 'index.html'))) { res.writeHead(301, { Location: BASE + p + '/' + url.search }); return res.end(); }
  if ((!fs.existsSync(file) || fs.statSync(file).isDirectory()) && p.startsWith('/photos/')) { const up = path.join(PHOTO_DIR, p.slice('/photos/'.length)); if (up.startsWith(PHOTO_DIR) && fs.existsSync(up) && fs.statSync(up).isFile()) file = up; }
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { file = path.join(DIST, '404.html'); res.statusCode = 404; }
  const ext = path.extname(file).toLowerCase();
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
  res.setHeader('Cache-Control', ['.html', '.json', '.xml', '.txt'].includes(ext) || p.startsWith('/admin/') ? 'no-cache' : 'public, max-age=86400');
  // 파일을 못 읽어도(사이트 교체 순간 등) 서버가 꺼지지 않게 오류를 처리
  const st = fs.createReadStream(file);
  st.on('error', () => { if (!res.headersSent) { res.writeHead(res.statusCode === 404 ? 404 : 503, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '5' }); res.end('<!doctype html><meta charset="utf-8"><meta http-equiv="refresh" content="5"><title>창업가이드</title><p style="font-family:sans-serif;padding:40px;text-align:center">페이지를 준비하고 있습니다. 잠시 후 자동으로 다시 열립니다.</p>'); } else res.destroy(); });
  st.pipe(res);
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  // 상태 확인 (Railway 헬스체크·외부 감시용): 켜진 시각과 마지막 사이트 반영 결과
  // www 없는 주소(changupguide.co.kr)로 들어오면 www 주소로 영구 이동 — 같은 페이지가 두 주소로 색인되지 않게
  const host = String(req.headers.host || '').toLowerCase().split(':')[0]; const siteHost = (() => { try { return new URL(process.env.SITE_URL || '').hostname; } catch { return ''; } })();
  if (siteHost.startsWith('www.') && host === siteHost.slice(4)) { res.writeHead(301, { Location: `https://${siteHost}${req.url}`, 'Cache-Control': 'public, max-age=86400' }); return res.end(); }
  if (url.pathname === '/healthz') { let lb = null; try { lb = db ? setting('lastBuild') : null; } catch {} return json(res, 200, { ok: true, commit: (process.env.RAILWAY_GIT_COMMIT_SHA || '').slice(0, 7) || null, startedAt: STARTED_AT, uptimeSec: Math.round(process.uptime()), build: lb ? { at: lb.at, ok: lb.ok } : null, diskFreeMB: diskFreeMB(), rssMB: Math.round(process.memoryUsage().rss / 1048576), lastError }); }
  const apiPath = BASE && url.pathname.startsWith(BASE + '/api') ? url.pathname.slice(BASE.length) : url.pathname;
  if (apiPath.startsWith('/api/')) {
    if (STATIC_ONLY) return json(res, 503, { error: 'static preview — API 없음' });
    res.setHeader('Access-Control-Allow-Origin', req.headers.origin || '*'); res.setHeader('Access-Control-Allow-Credentials', 'true'); res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization'); res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
    if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
    try { await api(req, res, new URL(apiPath + url.search, 'http://x')); } catch (e) { console.error(e); json(res, 500, { error: String(e.message || e) }); }
    return;
  }
  serveStatic(req, res, url);
}
// 요청 하나에서 오류가 나도 응답만 실패로 돌려주고 서버는 계속 운영
const server = http.createServer((req, res) => { handle(req, res).catch(e => { console.log('[error] request', req.method, String(req.url).slice(0, 200), e && e.stack || e); try { if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end(); } catch {} }); });
server.listen(PORT, () => { console.log(`창업가이드 ${STATIC_ONLY ? '정적 미리보기' : 'API+정적'} 서버: http://localhost:${PORT}${BASE}/  (dist: ${fs.existsSync(DIST) ? 'ok' : '없음 — node build.mjs 먼저'})`); setTimeout(boot, 300); if (!STATIC_ONLY) try { resumeCalls(); } catch (e) { console.log('[call]', e.message); } });
for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => { console.log(`[server] ${sig} — DB 정리 후 종료`); server.close(); try { if (db) { db.exec('PRAGMA wal_checkpoint(TRUNCATE)'); db.close(); } } catch {} process.exit(0); });
