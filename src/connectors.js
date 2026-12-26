// Sprites connector gateway client. Credentials live in the Fly.io org,
// never on this Sprite: we only discover gateway_base_url per provider.
const GATEWAY_LIST = process.env.GATEWAY_LIST_URL || 'http://sprite.internal/v1/gateway/list';
let cache = null, cacheAt = 0;

async function discover() {
  if (cache && Date.now() - cacheAt < 60_000) return cache;
  const res = await fetch(GATEWAY_LIST, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`gateway list ${res.status}`);
  const data = await res.json();
  cache = {};
  for (const c of data.connections || []) cache[c.provider] = c;
  cacheAt = Date.now();
  return cache;
}
async function base(provider) {
  const conns = await discover();
  if (!conns[provider]) throw new Error(`connector ${provider} not granted to this sprite`);
  return conns[provider].gateway_base_url;
}
async function call(provider, path, opts = {}) {
  const url = (await base(provider)) + path;
  const res = await fetch(url, { ...opts, signal: AbortSignal.timeout(opts.timeout || 30000),
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  if (!res.ok) throw new Error(`${provider} ${path} -> ${res.status}: ${String(text).slice(0, 300)}`);
  return { status: res.status, body, headers: res.headers };
}

// --- GitHub ---
const githubUser = () => call('github', '/user').then(r => r.body);
const githubCreateIssue = (repo, title, body) =>
  call('github', `/repos/${repo}/issues`, { method: 'POST', body: JSON.stringify({ title, body }) }).then(r => r.body);

// --- Pinecone (integrated-embedding index, text in / text out) ---
const PINECONE_INDEX = process.env.PINECONE_INDEX || 'garapan-memory-docs';
const pineconeHeaders = { 'x-pinecone-api-version': '2026-10' };
const pineconeIndexes = () => call('pinecone', '/indexes', { headers: pineconeHeaders }).then(r => r.body);
async function pineconeUpsert(records, namespace = 'demo') {
  // Data-plane via gateway index path (see connector usage snippet).
  const documents = records.map(r => ({ _id: r._id, body: r.body || r.chunk_text, kind: r.kind, url: r.url }));
  return call('pinecone', `/indexes/${PINECONE_INDEX}/namespaces/${namespace}/documents/upsert`,
    { method: 'POST', headers: pineconeHeaders, body: JSON.stringify({ documents }) }).then(r => r.body);
}
async function pineconeSearch(text, namespace = 'demo', topK = 5) {
  return call('pinecone', `/indexes/${PINECONE_INDEX}/namespaces/${namespace}/documents/search`,
    { method: 'POST', headers: pineconeHeaders,
      body: JSON.stringify({ score_by: [{ fields: ['body'], query: text, type: 'embed' }], top_k: topK }) }).then(r => r.body);
}

// --- Tavily via its hosted MCP connector ---
function parseMcp(text) {
  const lines = text.split('\n').filter(l => l.startsWith('data:'));
  const last = lines.length ? lines[lines.length - 1].slice(5).trim() : text;
  return JSON.parse(last);
}
async function tavilyCall(tool, args) {
  const url = (await base('tavily_mcp')) + '/mcp';
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' };
  const init = await fetch(url, { method: 'POST', headers, signal: AbortSignal.timeout(20000),
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize',
      params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'garapan-hunter', version: '0.1.0' } } }) });
  if (!init.ok) throw new Error(`tavily mcp init ${init.status}`);
  const session = init.headers.get('mcp-session-id');
  await init.text();
  const h2 = session ? { ...headers, 'mcp-session-id': session } : headers;
  await fetch(url, { method: 'POST', headers: h2, signal: AbortSignal.timeout(10000),
    body: JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) }).then(r => r.text()).catch(() => {});
  const res = await fetch(url, { method: 'POST', headers: h2, signal: AbortSignal.timeout(60000),
    body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: tool, arguments: args } }) });
  const text = await res.text();
  if (!res.ok) throw new Error(`tavily mcp ${tool} ${res.status}: ${text.slice(0, 300)}`);
  const msg = parseMcp(text);
  if (msg.error) throw new Error(`tavily mcp error: ${JSON.stringify(msg.error).slice(0, 300)}`);
  const content = msg.result?.content?.find(c => c.type === 'text')?.text;
  try { return JSON.parse(content); } catch { return content; }
}
const tavilySearch = (query) => tavilyCall('tavily_search',
  { query, max_results: 5, search_depth: 'basic' });

async function health() {
  const out = {};
  try { const c = await discover(); out.discovered = Object.keys(c); }
  catch (e) { return { gateway: `error: ${e.message}` }; }
  for (const [name, fn] of [['github', async () => (await githubUser()).login],
      ['pinecone', async () => (await pineconeIndexes()).indexes?.map(i => i.name).join(',')],
      ['tavily_mcp', async () => 'mcp-ready']]) {
    try { out[name] = { ok: true, detail: await fn() }; }
    catch (e) { out[name] = { ok: false, detail: e.message }; }
  }
  return out;
}
module.exports = { discover, githubUser, githubCreateIssue, pineconeIndexes,
  pineconeUpsert, pineconeSearch, tavilySearch, health, PINECONE_INDEX };
