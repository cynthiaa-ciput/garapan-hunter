// SQLite on the Sprite disk: profile, opportunities, decisions survive restarts.
const fs = require('fs'); const path = require('path');
const { DatabaseSync } = require('node:sqlite');
const dir = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(dir, { recursive: true });
const db = new DatabaseSync(path.join(dir, 'garapan.db'));
db.exec(`CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS opportunities(id INTEGER PRIMARY KEY, url TEXT UNIQUE, title TEXT,
 summary TEXT, score INTEGER, parts TEXT, status TEXT DEFAULT 'new', source TEXT,
 created_at TEXT DEFAULT CURRENT_TIMESTAMP, issue_url TEXT);
CREATE TABLE IF NOT EXISTS memory(id INTEGER PRIMARY KEY, kind TEXT, text TEXT,
 created_at TEXT DEFAULT CURRENT_TIMESTAMP);`);
const getProfile = () => { const r = db.prepare("SELECT v FROM kv WHERE k='profile'").get();
  return r ? JSON.parse(r.v) : { name: 'Ciput', country: 'Indonesia', skills: ['TypeScript', 'Node.js'],
    interests: ['AI agents', 'hackathon'], hoursPerWeek: 10, avoid: ['paid entry'], repo: 'cynthiaa-ciput/garapan-hunter' }; };
const setProfile = (p) => db.prepare("INSERT INTO kv(k,v) VALUES('profile',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v").run(JSON.stringify(p));
function upsertOpp(o) {
  const seen = db.prepare('SELECT id,status FROM opportunities WHERE url=?').get(o.url);
  if (seen) return { ...seen, seenBefore: true };
  const r = db.prepare('INSERT INTO opportunities(url,title,summary,score,parts,source) VALUES(?,?,?,?,?,?)')
    .run(o.url, o.title, o.summary || '', o.score, JSON.stringify(o.parts || {}), o.source || 'tavily');
  return { id: Number(r.lastInsertRowid), status: 'new', seenBefore: false };
}
const listOpps = () => db.prepare('SELECT * FROM opportunities ORDER BY score DESC, id DESC LIMIT 50').all()
  .map(o => ({ ...o, parts: JSON.parse(o.parts || '{}') }));
const setStatus = (id, status, issueUrl) => db.prepare('UPDATE opportunities SET status=?, issue_url=COALESCE(?,issue_url) WHERE id=?').run(status, issueUrl || null, id);
const getOpp = (id) => db.prepare('SELECT * FROM opportunities WHERE id=?').get(id);
const addMemory = (kind, text) => db.prepare('INSERT INTO memory(kind,text) VALUES(?,?)').run(kind, text);
const listMemory = () => db.prepare('SELECT * FROM memory ORDER BY id DESC LIMIT 30').all();
module.exports = { getProfile, setProfile, upsertOpp, listOpps, setStatus, getOpp, addMemory, listMemory };
