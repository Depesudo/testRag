import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { apply, chooseIntent } from '../context.js';

async function setup(t, handler, overrides = {}) {
  const calls = [];
  const server = createServer(async (req, res) => {
    const buffers = []; for await (const part of req) buffers.push(part);
    const body = buffers.length ? JSON.parse(Buffer.concat(buffers)) : undefined;
    const url = new URL(req.url, 'http://localhost');
    calls.push({ method: req.method, url, body, auth: req.headers.authorization });
    let data;
    try { data = await handler(url, body, req, res); }
    catch { res.writeHead(500); res.end(); return; }
    if (res.writableEnded || res.headersSent) return;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify({ code: 0, data }));
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); return new Promise(r => server.close(r)); });
  const config = { baseUrl: 'http://127.0.0.1:' + server.address().port + '/prefix', apiKey: 'secret-test',
    timeoutSeconds: 10, maxRequests: 20, maxConcurrent: 2, maxResults: 4, capabilityTtlSeconds: 300,
    knowledgeBases: [{ alias: 'components', description: 'ESD', chatId: 'chat-a', datasetIds: ['ds-a'], ...overrides }] };
  const tools = new Map();
  apply({ tools: { register: d => tools.set(d.name, d) } }, config);
  const run = (name, args = {}, signal = new AbortController().signal) => tools.get('ragflow_' + name).execute(args, { signal });
  return { config, tools, run, calls };
}
const pageHit = { page_type: 'concept', slug: 'esd', title: 'ESD', summary: '静电放电' };
const page = { ...pageHit, content_md_rendered: 'Wiki: ESD affects components.', source_doc_ids: ['doc-a'], source_chunk_ids: ['chunk-a'], outlinks: [] };
const chunk = { id: 'chunk-a', document_id: 'doc-a', dataset_id: 'ds-a', content: 'Original standard.', document_keyword: 'standard.pdf' };
function normal(url, body) {
  if (url.pathname.endsWith('/artifacts')) return { total: 1, items: [pageHit] };
  if (url.pathname.endsWith('/artifacts/concept/esd')) return page;
  if (url.pathname.endsWith('/retrieval')) return { chunks: [chunk] };
  if (url.pathname.endsWith('/chats')) return { chats: [{ id: 'chat-a', dataset_ids: ['ds-a'] }] };
  if (url.pathname.endsWith('/chat/completions')) return { answer: 'Agentic answer' };
  if (url.pathname.endsWith('/chunks/chunk-a')) return chunk;
  if (url.pathname.endsWith('/documents/doc-a/structure/graph')) return { total_entities: 1, templates: [{ kind: 'page_index', entities: [{ id: 'p1', name: 'Section' }], relations: [] }, { kind: 'tree', entities: [{ id: 't1', name: 'Tree' }], relations: [] }] };
  if (url.pathname.endsWith('/artifacts/structure')) return { total_entities: 1, total_relations: 1, templates: [{ entities: [{ id: 'n1', name: 'ESD' }], relations: [{ from: 'n1', to: 'n2' }] }] };
  if (url.pathname.endsWith('/artifacts/graph')) return { total_entities: 1, total_relations: 0, entities: [{ slug: 'esd', name: 'ESD' }], relations: [] };
  if (url.pathname.endsWith('/navigation')) return { total: 1, items: [{ name: 'manual', doc_id: 'doc-a' }] };
  return {};
}
test('registers context tools, lists only allowed references and rejects arbitrary dataset, host and Chat ID', async t => {
  const { tools, run, calls } = await setup(t, normal);
  assert.equal(tools.size, 10);
  const listed = await run('list_knowledge_bases');
  assert.equal(listed.knowledge_bases[0].datasets[0].dataset, 'd1');
  assert.equal(listed.knowledge_bases[0].datasets[0].capabilities.wiki, 'unknown');
  assert.ok(!JSON.stringify(listed).includes('secret-test'));
  assert.ok(!JSON.stringify(listed).includes('ds-a'));
  await assert.rejects(run('retrieve', { question: 'x', dataset: 'ds-a' }), /Dataset reference/);
  await assert.rejects(run('retrieve', { question: 'x', dataset_ids: ['other'] }), /Unexpected/);
  await assert.rejects(run('agentic_chat', { question: 'x', chat_id: 'other' }), /Unexpected/);
  await assert.rejects(run('wiki_read', { dataset: 'd1', page_type: 'concept', slug: '../secret' }), /Invalid path/);
  assert.equal(calls.length, 0);
});
test('capability inspection distinguishes empty, error and available, uses cache and refresh', async t => {
  const { run, calls } = await setup(t, (url, body, req, res) => {
    if (url.pathname.endsWith('/artifacts/structure') && url.searchParams.get('kind') === 'timeline') { res.writeHead(403); res.end(); return; }
    if (url.pathname.endsWith('/navigation')) return { total: 0, items: [] };
    return normal(url, body);
  });
  const first = await run('inspect_knowledge_base', { capabilities: ['wiki','navigation','timeline'] });
  assert.deepEqual(first.result.capabilities.map(x => x.state), ['available','unavailable','unknown']);
  assert.equal(first.metrics.requests, 3);
  const second = await run('inspect_knowledge_base', { capabilities: ['wiki','navigation','timeline'] });
  assert.equal(second.metrics.requests, 0);
  await run('inspect_knowledge_base', { capabilities: ['wiki'], refresh: true });
  assert.equal(calls.length, 4);
});
test('Wiki-first retrieves page and original evidence without Agentic on a simple concept', async t => {
  const { run, calls } = await setup(t, normal);
  const result = await run('research', { question: '静电放电是什么', intent: 'concept', keywords: ['ESD'] });
  assert.equal(result.result.strategy, 'wiki');
  assert.ok(result.result.evidence.some(e => e.kind === 'wiki_page' && e.source_chunk_ids.includes('chunk-a')));
  assert.ok(result.result.evidence.some(e => e.kind === 'source_chunk'));
  assert.ok(!result.result.agentic_attempted);
  const retrieval = calls.find(c => c.url.pathname.endsWith('/retrieval'));
  assert.deepEqual(retrieval.body.dataset_ids, ['ds-a']);
  assert.deepEqual(retrieval.body.document_ids, ['doc-a']);
  assert.equal(retrieval.body.include_knowledge_compilation, false);
});
test('Agentic combined, only, override off and model ID all respect config and binding', async t => {
  const { run, calls, config } = await setup(t, normal, { agenticMode: 'combined', agenticModelId: 'configured-model' });
  const result = await run('research', { question: '参数', intent: 'fact' });
  assert.ok(result.result.agentic_succeeded);
  assert.ok(result.result.evidence.length);
  const completion = calls.find(c => c.url.pathname.endsWith('/chat/completions'));
  assert.equal(completion.body.reasoning, 5);
  assert.equal(completion.body.llm_id, 'configured-model');
  assert.equal(completion.body.chat_id, 'chat-a');
  assert.equal(completion.body.store_history_messages, false);
  const before = calls.length;
  const only = await run('research', { question: '参数', agentic: 'only' });
  assert.equal(only.result.strategy, 'agentic');
  assert.equal(calls.length - before, 2);
  const direct = await run('research', { question: '参数', agentic: 'off' });
  assert.equal(direct.result.agentic_attempted, false);
  config.knowledgeBases[0].agenticMode = 'off';
  await assert.rejects(run('agentic_chat', { question: 'x' }), /disabled/);
  await assert.rejects(run('research', { question: 'x', agentic: 'on' }), /disabled/);
});
test('Graph, navigation, exact source and compilation scope', async t => {
  const { run, calls } = await setup(t, normal);
  assert.equal((await run('graph_explore', { keyword: 'ESD' })).result.graphs[0].templates[0].entities[0].name, 'ESD');
  assert.equal((await run('navigate', { kind: 'page_index', keyword: 'manual' })).result.navigation[0].document_structures[0].templates[0].entities.length, 1);
  assert.equal((await run('read_source', { dataset: 'd1', document_id: 'doc-a', chunk_id: 'chunk-a' })).result.evidence[0].content, 'Original standard.');
  await run('retrieve', { question: 'x', scope: 'all' });
  const retrieval = calls.find(c => c.url.pathname.endsWith('/retrieval'));
  assert.equal(retrieval.body.include_knowledge_compilation, true);
  assert.equal(retrieval.body.knowledge_compilation_scope, 'all');
  assert.ok(calls.every(c => c.auth === 'Bearer secret-test' && c.url.pathname.startsWith('/prefix/')));
});
test('empty Wiki query falls back to compiled recall, raw and conditional Agentic, never declares Wiki unavailable from a miss', async t => {
  const { run } = await setup(t, (url, body) => {
    if (url.pathname.endsWith('/artifacts')) return { total: 0, items: [] };
    if (url.pathname.endsWith('/retrieval')) return { chunks: [] };
    return normal(url, body);
  });
  const result = await run('research', { question: 'what is ESD', keywords: ['ESD'] });
  assert.ok(result.metrics.routes.includes('hybrid_compiled_dataset'));
  assert.ok(result.metrics.routes.includes('hybrid_raw'));
  assert.ok(result.result.agentic_succeeded);
  assert.equal((await run('list_knowledge_bases')).knowledge_bases[0].datasets[0].capabilities.wiki, 'unknown');
});
test('changed binding fails closed, preserves direct evidence and no completion is sent', async t => {
  const { run, calls } = await setup(t, (url, body) => url.pathname.endsWith('/chats') ? { chats: [{ id:'chat-a', dataset_ids:['foreign'] }] } : normal(url, body), { agenticMode: 'combined' });
  const result = await run('research', { question: '参数' });
  assert.equal(result.result.agentic_succeeded, false);
  assert.ok(result.result.evidence.length);
  assert.ok(result.warnings.some(x => x.includes('binding')));
  assert.ok(!calls.some(c => c.url.pathname.endsWith('/chat/completions')));
  await assert.rejects(run('agentic_chat', { question: 'x' }), /binding/);
});
test('strict budget, dataset isolation, and no implicit expansion from single dataset to full Chat', async t => {
  const { run, config, calls } = await setup(t, normal, { datasetIds: ['ds-a', 'ds-b'], agenticMode: 'combined' });
  config.maxRequests = 4;
  await assert.rejects(run('research', { question: 'x', dataset:'d1' }), /full alias/);
  const result = await run('research', { question:'x', dataset:'d1', agentic:'off', strategy:'hybrid' });
  assert.ok(result.metrics.requests <= 4);
  assert.deepEqual(calls[0].body.dataset_ids, ['ds-a']);
  const inspect = await run('inspect_knowledge_base', { refresh:true });
  assert.ok(inspect.metrics.requests <= 4);
});
test('intent rules are overridable and handle complex questions', () => {
  assert.equal(chooseIntent('比较两个技术标准'), 'comparison');
  assert.equal(chooseIntent('关系是什么'), 'relation');
  assert.equal(chooseIntent('what is ESD'), 'concept');
  assert.equal(chooseIntent('what is ESD', 'fact'), 'fact');
});

test('Tree/PageIndex use document structures, not unsupported dataset-level kinds', async t => {
  const {run, calls} = await setup(t, normal);
  const result = await run('navigate', {dataset:'d1', kind:'tree', keyword:'manual', document_id:'doc-a'});
  assert.equal(result.result.navigation[0].document_structures[0].templates[0].template_kind, 'tree');
  assert.ok(calls[0].url.pathname.endsWith('/documents/doc-a/structure/graph'));
  assert.ok(!calls.some(c => c.url.pathname.endsWith('/artifacts/structure')));
  await run('inspect_knowledge_base', {capabilities:['tree','page_index']});
  assert.ok(!calls.some(c => c.url.pathname.endsWith('/artifacts/structure')));
});
