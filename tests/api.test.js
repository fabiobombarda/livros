// Testes automáticos da API e dos conectores. Rodam num banco temporário: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'livros-test-'));
process.env.DATA_DIR = tmp; process.env.NO_LISTEN = '1';
const { app } = await import('../server/index.js');
let server, base;
before(() => new Promise((r) => { server = app.listen(0, () => { base = `http://127.0.0.1:${server.address().port}`; r(); }); }));
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

function client() {
  let cookie = '';
  const call = async (method, url, body, headers = {}) => {
    const r = await fetch(base + url, { method, headers: { 'content-type': 'application/json', cookie, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    return { status: r.status, body: j };
  };
  return { get: (u) => call('GET', u), post: (u, b) => call('POST', u, b ?? {}), put: (u, b) => call('PUT', u, b ?? {}), patch: (u, b) => call('PATCH', u, b ?? {}), del: (u) => call('DELETE', u) };
}
async function mcp(route, token, name, args = {}) {
  const r = await fetch(base + route, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const j = await r.json(); if (j.error) return { error: j.error, status: r.status };
  const txt = j.result.content[0].text; let data; try { data = JSON.parse(txt); } catch { data = txt; }
  return { isError: !!j.result.isError, data };
}

const admin = client(), ana = client(), leitor = client();
const S = {};

test('configuração inicial e login', async () => {
  assert.equal((await admin.get('/api/setup')).body.needed, true);
  assert.equal((await admin.post('/api/setup', { name: 'Fábio', email: 'fabio@ex.com', password: 'senha-forte-1' })).status, 200);
  assert.equal((await admin.post('/api/setup', { name: 'X', email: 'x@ex.com', password: 'senha-forte-1' })).status, 403);
  assert.equal((await admin.get('/api/me')).body.user.is_admin, true);
  const bad = client(); assert.equal((await bad.post('/api/login', { email: 'fabio@ex.com', password: 'errada' })).status, 401);
});

test('participantes, livro e permissões', async () => {
  S.ana = (await admin.post('/api/users', { name: 'Ana', email: 'ana@ex.com', password: 'senha-da-ana' })).body;
  S.leitor = (await admin.post('/api/users', { name: 'Leo', email: 'leo@ex.com', password: 'senha-do-leo' })).body;
  assert.equal((await ana.post('/api/login', { email: 'ana@ex.com', password: 'senha-da-ana' })).status, 200);
  assert.equal((await leitor.post('/api/login', { email: 'leo@ex.com', password: 'senha-do-leo' })).status, 200);
  assert.equal((await ana.post('/api/users', { name: 'Z', email: 'z@ex.com', password: '12345678' })).status, 403, 'autor não cria usuários');
  S.book = (await admin.post('/api/books', { title: 'Manual de Rotinas' })).body;
  S.part = (await admin.post(`/api/books/${S.book.id}/nodes`, { kind: 'part', title: 'Seção A' })).body;
  S.c1 = (await admin.post(`/api/books/${S.book.id}/nodes`, { title: 'Sepse', parent_id: S.part.id, content: '<p>Texto inicial</p><script>alert(1)</script>' })).body;
  S.c2 = (await admin.post(`/api/books/${S.book.id}/nodes`, { title: 'Choque', parent_id: S.part.id })).body;
  assert.ok(!S.c1.content.includes('<script'), 'HTML limpo');
  assert.equal((await ana.get(`/api/books/${S.book.id}`)).status, 403, 'sem acesso antes de ser convidada');
  await admin.put(`/api/books/${S.book.id}/members/${S.ana.id}`, { role: 'editor_some' });
  await admin.put(`/api/books/${S.book.id}/members/${S.ana.id}/chapters`, { nodeIds: [S.c1.id] });
  await admin.put(`/api/books/${S.book.id}/members/${S.leitor.id}`, { role: 'viewer' });
  const b = (await ana.get(`/api/books/${S.book.id}`)).body;
  assert.equal(b.nodes.find((n) => n.id === S.c1.id).canEdit, true);
  assert.equal(b.nodes.find((n) => n.id === S.c2.id).canEdit, false);
  assert.equal((await ana.put(`/api/nodes/${S.c2.id}`, { content: '<p>x</p>', rev: 1 })).status, 403);
  assert.equal((await ana.put(`/api/nodes/${S.c1.id}`, { meta: { hide_meta: true }, rev: 1 })).status, 403, 'autora não mexe nos dados do capítulo');
  assert.equal((await leitor.put(`/api/nodes/${S.c1.id}`, { content: '<p>x</p>', rev: 1 })).status, 403);
  assert.equal((await leitor.get(`/api/nodes/${S.c1.id}`)).status, 200, 'leitor lê');
  assert.equal((await ana.get(`/api/books/${S.book.id}/full`)).status, 403, 'autor não baixa o livro');
  assert.equal((await admin.get(`/api/books/${S.book.id}/full`)).status, 200);
});

test('salvar, conflito e versões', async () => {
  const s1 = await ana.put(`/api/nodes/${S.c1.id}`, { content: '<p>Versão da Ana</p>', rev: 1 });
  assert.equal(s1.status, 200); assert.equal(s1.body.rev, 2);
  const conflito = await admin.put(`/api/nodes/${S.c1.id}`, { content: '<p>Fábio sem recarregar</p>', rev: 1 });
  assert.equal(conflito.status, 409); assert.equal(conflito.body.current.rev, 2);
  await ana.put(`/api/nodes/${S.c1.id}`, { content: '<p>Versão da Ana 2</p>', rev: 2 }); // junta na mesma versão automática
  await ana.put(`/api/nodes/${S.c1.id}`, { content: '<p>Versão da Ana 3</p>', rev: 3, explicit: true, label: 'Revisada' });
  const vs = (await admin.get(`/api/nodes/${S.c1.id}/versions`)).body;
  assert.equal(vs.length, 3, 'criação + automática (agrupada) + salva');
  assert.equal(vs[0].label, 'Revisada');
  assert.equal((await ana.del(`/api/versions/${vs[2].id}`)).status, 403, 'autora não apaga versões');
  const r = await admin.post(`/api/versions/${vs[2].id}/restore`);
  assert.equal(r.status, 200); assert.match(r.body.content, /Texto inicial/);
  assert.equal((await admin.del(`/api/versions/${vs[2].id}`)).status, 200, 'organizador apaga');
});

test('notas, busca, dados em lote e registro', async () => {
  assert.equal((await leitor.post(`/api/nodes/${S.c1.id}/notes`, { body: 'oi' })).status, 403);
  assert.equal((await ana.post(`/api/nodes/${S.c1.id}/notes`, { body: 'Citar diretriz', quote: 'Texto' })).status, 200);
  assert.equal((await admin.get(`/api/nodes/${S.c1.id}/notes`)).body.length, 1);
  assert.ok((await leitor.get(`/api/books/${S.book.id}/search?q=texto`)).body.length >= 1);
  const m = await admin.post(`/api/books/${S.book.id}/meta`, { set: { version: '3.1' } });
  assert.equal(m.body.updated, 2);
  assert.equal((await admin.get(`/api/nodes/${S.c2.id}`)).body.meta.version, '3.1');
  const act = (await admin.get(`/api/books/${S.book.id}/activity`)).body;
  assert.ok(act.some((a) => a.action === 'salvou versão'));
  assert.equal((await ana.get(`/api/books/${S.book.id}/activity`)).status, 403);
});

test('importação', async () => {
  const r = await admin.post(`/api/books/${S.book.id}/import`, { fileName: 'manual.docx', items: [{ kind: 'part', label: 'SEÇÃO B', title: 'Respiratório', html: '' }, { kind: 'chapter', title: 'Via aérea', html: '<table><tbody><tr><td style="background:#1F3A5F;color:#FFFFFF">X</td></tr></tbody></table>', meta: { code: 'UTI-POP-020' } }] });
  assert.equal(r.body.created, 2);
  const b = (await admin.get(`/api/books/${S.book.id}`)).body;
  const ch = b.nodes.find((n) => n.title === 'Via aérea'); const pt = b.nodes.find((n) => n.title === 'Respiratório');
  assert.equal(ch.parent_id, pt.id); assert.equal(ch.meta.code, 'UTI-POP-020');
  const full = (await admin.get(`/api/nodes/${ch.id}`)).body; assert.match(full.content, /background:#1F3A5F/i);
});

test('conectores do Claude (livros e manutenção)', async () => {
  const bot = (await admin.post('/api/users', { name: 'Claude (IA)', email: 'claude@ia', is_bot: true })).body;
  assert.equal((await ana.post('/api/tokens', { user_id: bot.id, scope: 'books' })).status, 403);
  const tb = (await admin.post('/api/tokens', { user_id: bot.id, scope: 'books' })).body.token;
  const tm = (await admin.post('/api/tokens', { user_id: bot.id, scope: 'maintenance' })).body.token;
  assert.equal((await mcp('/mcp', 'lvr_b_invalida', 'listar_livros')).status, 401);
  assert.equal((await mcp('/mcp-admin', tb, 'estado_do_sistema')).status, 401, 'chave de livros não abre a manutenção');
  assert.equal((await mcp('/mcp', tb, 'listar_livros')).data.length, 0, 'sem convite, não vê livros');
  const viaKey = await fetch(base + '/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'x-api-key': tb }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
  assert.equal(viaKey.status, 200, 'aceita x-api-key');
  await admin.put(`/api/books/${S.book.id}/members/${bot.id}`, { role: 'editor_all' });
  const est = (await mcp('/mcp', tb, 'estrutura_do_livro', { book_id: S.book.id })).data;
  assert.ok(est.itens.length >= 4);
  const cap = (await mcp('/mcp', tb, 'ler_capitulo', { chapter_id: S.c2.id })).data;
  const sub = await mcp('/mcp', tb, 'substituir_trecho', { chapter_id: S.c2.id, procurar: 'inexistente', substituir: 'x', rev: cap.rev, resumo: 't' });
  assert.equal(sub.isError, true);
  await mcp('/mcp', tb, 'salvar_capitulo', { chapter_id: S.c2.id, html: '<p>Noradrenalina 0,1 mcg/kg/min</p>', rev: cap.rev, resumo: 'texto base' });
  const c2 = (await mcp('/mcp', tb, 'ler_capitulo', { chapter_id: S.c2.id })).data;
  const ok = await mcp('/mcp', tb, 'substituir_trecho', { chapter_id: S.c2.id, procurar: '0,1 mcg', substituir: '0,05 mcg', rev: c2.rev, resumo: 'ajuste de dose' });
  assert.equal(ok.isError, false);
  const vs = (await admin.get(`/api/nodes/${S.c2.id}/versions`)).body; assert.match(vs[0].label, /^Claude: ajuste de dose/);
  const act = (await admin.get(`/api/books/${S.book.id}/activity`)).body; assert.ok(act.some((a) => a.via === 'claude'));
  const st = (await mcp('/mcp-admin', tm, 'estado_do_sistema')).data; assert.ok(st.banco_mb >= 0);
  const esc = await mcp('/mcp-admin', tm, 'escrever_arquivo', { caminho: 'data/x.txt', conteudo: 'x' }); assert.equal(esc.isError, true, 'não escreve nos dados');
  const fora = await mcp('/mcp-admin', tm, 'ler_arquivo', { caminho: '../../etc/passwd' }); assert.equal(fora.isError, true, 'não sai da pasta');
});
