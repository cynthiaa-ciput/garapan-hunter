const http = require('http'); const fs = require('fs'); const path = require('path');
const store = require('./store'); const conn = require('./connectors');
const { scoreOpportunity, buildQueries } = require('./score');
const PORT = process.env.PORT || 8080;
const json = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
const readBody = (req) => new Promise(r => { let d = ''; req.on('data', c => d += c); req.on('end', () => { try { r(JSON.parse(d || '{}')); } catch { r({}); } }); });

async function hunt() {
  const profile = store.getProfile();
  const queries = buildQueries(profile);
  const found = []; const errors = [];
  for (const q of queries) {
    try {
      const res = await conn.tavilySearch(q);
      const results = res?.results || res?.result?.results || [];
      for (const r of results) {
        if (!r.url || !r.title) continue;
        const prize = /[$]([\d,]{3,})/.exec(`${r.title} ${r.content || ''}`);
        const opp = { title: r.title, url: r.url, summary: (r.content || '').slice(0, 500),
          prizeUsd: prize ? Number(prize[1].replace(/,/g, '')) : null, source: 'tavily' };
        const s = scoreOpportunity(profile, opp);
        const saved = store.upsertOpp({ ...opp, score: s.total, parts: s.parts });
        found.push({ ...opp, score: s.total, parts: s.parts, matched: s.matched, ...saved });
      }
    } catch (e) { errors.push(`${q}: ${e.message}`); }
  }
  // Memory: remember this hunt in Pinecone (best-effort, never blocks the hunt).
  let memory = 'skipped';
  try {
    const records = found.slice(0, 10).map((o, i) => ({ _id: `opp-${Date.now()}-${i}`,
      chunk_text: `${o.title}. ${o.summary}`, kind: 'opportunity', url: o.url }));
    if (records.length) { await conn.pineconeUpsert(records); memory = `upserted ${records.length}`; }
  } catch (e) { memory = `error: ${e.message}`; }
  store.addMemory('hunt', `Hunt ${new Date().toISOString()}: ${found.length} candidates, memory ${memory}`);
  return { queries, found: found.sort((a, b) => b.score - a.score), errors, memory };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/health') return json(res, 200, { ok: true, app: 'garapan-hunter', time: new Date().toISOString() });
    if (url.pathname === '/api/connectors') return json(res, 200, await conn.health());
    if (url.pathname === '/api/profile' && req.method === 'GET') return json(res, 200, store.getProfile());
    if (url.pathname === '/api/profile' && req.method === 'POST') {
      const p = await readBody(req); store.setProfile(p); store.addMemory('profile', JSON.stringify(p));
      let memory = 'skipped';
      try { await conn.pineconeUpsert([{ _id: `profile-${Date.now()}`, kind: 'profile',
        chunk_text: `Developer profile: skills ${(p.skills || []).join(', ')}; interests ${(p.interests || []).join(', ')}; country ${p.country}; ${p.hoursPerWeek}h/week; avoids ${(p.avoid || []).join(', ')}` }]);
        memory = 'saved to Pinecone'; } catch (e) { memory = `error: ${e.message}`; }
      return json(res, 200, { ok: true, memory });
    }
    if (url.pathname === '/api/hunt' && req.method === 'POST') return json(res, 200, await hunt());
    if (url.pathname === '/api/opportunities') return json(res, 200, store.listOpps());
    if (url.pathname === '/api/memory') return json(res, 200, store.listMemory());
    const m = url.pathname.match(/^\/api\/opportunities\/(\d+)\/(save|reject|plan)$/);
    if (m && req.method === 'POST') {
      const opp = store.getOpp(Number(m[1])); if (!opp) return json(res, 404, { error: 'not found' });
      if (m[2] !== 'plan') { store.setStatus(opp.id, m[2] === 'save' ? 'saved' : 'rejected');
        store.addMemory(m[2], `${m[2]}: ${opp.title} ${opp.url}`);
        try { await conn.pineconeUpsert([{ _id: `${m[2]}-${opp.id}-${Date.now()}`, kind: m[2], url: opp.url,
          chunk_text: `${m[2] === 'save' ? 'Saved' : 'Rejected'} opportunity: ${opp.title}. ${opp.summary || ''}` }]); } catch {}
        return json(res, 200, { ok: true }); }
      const profile = store.getProfile();
      const body = `## Garapan plan\n\n**Opportunity:** ${opp.title}\n**Source:** ${opp.url}\n**Score:** ${opp.score}/100\n\n${opp.summary || ''}\n\n### Checklist\n- [ ] Read official rules and eligibility\n- [ ] Confirm deadline and timezone\n- [ ] Scope a demo that fits ${profile.hoursPerWeek || 10}h/week\n- [ ] Build MVP\n- [ ] Record demo and submit before deadline\n\n_Created by Garapan Hunter on a Fly.io Sprite via the GitHub connector._`;
      const issue = await conn.githubCreateIssue(profile.repo, `[Garapan] ${opp.title}`.slice(0, 120), body);
      store.setStatus(opp.id, 'planned', issue.html_url);
      store.addMemory('plan', `GitHub plan ${issue.html_url} for ${opp.title}`);
      return json(res, 200, { ok: true, issue_url: issue.html_url });
    }
    if (url.pathname === '/' || url.pathname === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html')));
    }
    return json(res, 404, { error: 'not found' });
  } catch (e) { return json(res, 500, { error: e.message }); }
});
server.listen(PORT, () => console.log(`garapan-hunter listening on ${PORT}`));
