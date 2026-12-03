import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { apply } from '../core.js';

let tool, listTool;
const config = {};
apply({ tools: { register(definition) {
  if (definition.name === 'ragflow_agentic_chat') tool = definition;
  else listTool = definition;
} } }, config);

async function withRagflow(t, handler) {
  const server = createServer((req, res) => {
    if (req.method === 'GET') {
      return send(res, { code: 0, data: { chats: [{ id: 'configured-chat', dataset_ids: ['dataset-a'] }, { id: 'other-chat', dataset_ids: ['dataset-b'] }].filter(chat => chat.id === new URL(req.url, 'http://localhost').searchParams.get('id')) } });
    }
    return handler(req, res);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  return `http://127.0.0.1:${server.address().port}/ragflow/`;
}

function send(response, payload) {
  response.writeHead(200, { 'content-type': 'application/json' });
  response.end(JSON.stringify(payload));
}

function configure(t, baseUrl, timeout = '300') {
  Object.assign(config, {
    baseUrl, apiKey: 'test-key', timeoutSeconds: Number(timeout),
    knowledgeBases: [{ alias: 'quality', description: 'Quality documents', chatId: 'configured-chat', datasetIds: ['dataset-a'] }],
  });
  t.after(() => { for (const key of Object.keys(config)) delete config[key]; });
}

function execute(question, signal = new AbortController().signal) {
  return tool.execute({ question }, { signal });
}

test('calls the configured Agentic Chat and resolves position and opaque ID citations', async t => {
  let request;
  const url = await withRagflow(t, async (req, res) => {
    const buffers = [];
    for await (const buffer of req) buffers.push(buffer);
    request = { method: req.method, path: req.url, auth: req.headers.authorization, body: JSON.parse(Buffer.concat(buffers)) };
    send(res, { code: 0, data: {
      answer: '<think>internal text</think>先读文档乙 [ID:1234567890123456]，再读文档甲 [ID:0] [ID:0]。',
      reference: { chunks: [
        { id: 'abcdef1234567890', docnm_kwd: '文档甲', doc_id: 'a', content_with_weight: '摘录甲' },
        { chunk_id: '1234567890123456', document_name: '文档乙', document_id: 'b', content: '摘录乙', url: 'https://example.com/b' },
      ] },
    } });
  });
  configure(t, url);

  const result = await execute('  比较两份文档  ');
  assert.equal(tool.name, 'ragflow_agentic_chat');
  assert.deepEqual(request, {
    method: 'POST', path: '/ragflow/api/v1/chat/completions', auth: 'Bearer test-key',
    body: {
      chat_id: 'configured-chat', messages: [{ role: 'user', content: '比较两份文档' }],
      reasoning: 5, store_history_messages: false, stream: false,
    },
  });
  assert.deepEqual(result, {
    knowledge_base: 'quality',
    answer: '先读文档乙 [ID:1234567890123456]，再读文档甲 [ID:0] [ID:0]。',
    citations: [
      { marker: '[ID:1234567890123456]', document: '文档乙', document_id: 'b', url: 'https://example.com/b', excerpt: '摘录乙' },
      { marker: '[ID:0]', document: '文档甲', document_id: 'a', url: '', excerpt: '摘录甲' },
    ],
  });
});

test('reports application and pipeline errors without returning raw server diagnostics', async t => {
  let requests = 0;
  const url = await withRagflow(t, (_req, res) => {
    if (++requests === 1) send(res, { code: 102, message: 'private diagnostics' });
    else send(res, { code: 0, data: { answer: '**ERROR** private diagnostics' } });
  });
  configure(t, url);
  await assert.rejects(execute('   '), /non-empty/);
  await assert.rejects(execute('request error'), { message: /^RAGFlow rejected the request \(code 102\)/ });
  await assert.rejects(execute('pipeline error'), { message: /^RAGFlow did not produce a final answer/ });
  assert.equal(requests, 2);
});

test('propagates DSH cancellation and limits the time spent waiting for RAGFlow', async t => {
  let accept;
  const accepted = new Promise(resolve => { accept = resolve; });
  const url = await withRagflow(t, () => accept());
  configure(t, url, '1');
  const controller = new AbortController();
  const result = execute('cancel this request', controller.signal);
  await accepted;
  controller.abort();
  await assert.rejects(result, { name: 'AbortError' });
  await assert.rejects(execute('time out this request'), /exceeded the 1s request timeout/);
});


test('lists configured aliases only, uses selected Chat, and refuses arbitrary inputs', async t => {
  let posts = 0;
  const url = await withRagflow(t, async (req, res) => {
    posts++;
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks));
    assert.equal(body.chat_id, 'other-chat');
    assert.equal(body.reasoning, 5);
    send(res, { code: 0, data: { answer: 'ok' } });
  });
  configure(t, url);
  config.knowledgeBases.push({ alias: 'process', description: 'Process docs', chatId: 'other-chat', datasetIds: ['dataset-b'] });
  const listed = await listTool.execute({});
  assert.deepEqual(listed, { knowledge_bases: [
    { alias: 'quality', description: 'Quality documents' },
    { alias: 'process', description: 'Process docs' },
  ] });
  await assert.rejects(execute('ambiguous'), /configured knowledge_base/);
  const signal = new AbortController().signal;
  await assert.rejects(tool.execute({ question: 'x', knowledge_base: 'unlisted' }, { signal }), /configured knowledge_base/);
  await assert.rejects(tool.execute({ question: 'x', knowledge_base: 'quality', chat_id: 'other-chat' }, { signal }), /Only question/);
  assert.equal(posts, 0);
  assert.equal((await tool.execute({ question: 'x', knowledge_base: 'process' }, { signal })).knowledge_base, 'process');
  assert.equal(posts, 1);
});

test('blocks changed Chat bindings and empty whitelist before the completion request', async t => {
  let posts = 0;
  const url = await withRagflow(t, (_req, res) => { posts++; send(res, { code: 0, data: { answer: 'unexpected' } }); });
  configure(t, url);
  config.knowledgeBases[0].datasetIds = ['unexpected-dataset'];
  await assert.rejects(execute('x'), /dataset binding does not match/);
  config.knowledgeBases = [];
  await assert.rejects(execute('x'), /No knowledge bases configured/);
  assert.equal(posts, 0);
});

test('reads volatile configuration for each new call and rejects duplicate aliases', async t => {
  const url = await withRagflow(t, (_req, res) => send(res, { code: 0, data: { answer: 'ok' } }));
  configure(t, url);
  const entries = config.knowledgeBases;
  config.knowledgeBases = { get: () => entries };
  assert.equal((await execute('x')).knowledge_base, 'quality');
  entries.push({ ...entries[0] });
  await assert.rejects(execute('x'), /unique alias/);
  entries.length = 0;
  assert.deepEqual(await listTool.execute({}), { knowledge_bases: [] });
  await assert.rejects(execute('x'), /No knowledge bases configured/);
});
