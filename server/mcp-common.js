// Base dos conectores (MCP, transporte HTTP "streamable", sem sessão).
import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { tokenUser } from './auth.js';
import { HttpError } from './service.js';

export function mountMcp(app, route, scope, info, register) {
  const handler = async (req, res) => {
    const user = tokenUser(req, scope);
    if (!user) return res.status(401).json({ jsonrpc: '2.0', error: { code: -32001, message: 'Chave do conector inválida ou revogada.' }, id: null });
    const server = new McpServer({ name: info.name, version: '1.0.0' }, { instructions: info.instructions });
    register(server, user, req);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => { transport.close(); server.close(); });
    try { await server.connect(transport); await transport.handleRequest(req, res, req.body); }
    catch (e) { console.error(`[mcp ${route}]`, e); if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: 'Erro interno' }, id: null }); }
  };
  app.post(route, express.json({ limit: '60mb' }), handler);
  app.get(route, (req, res) => res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Use POST.' }, id: null }));
  app.delete(route, (req, res) => res.status(405).end());
}

// Resposta padrão das ferramentas; erros de permissão viram mensagem legível (não exceção).
export const tool = (fn) => async (args) => {
  try {
    const r = await fn(args || {});
    return { content: [{ type: 'text', text: typeof r === 'string' ? r : JSON.stringify(r, null, 2) }] };
  } catch (e) {
    const msg = e instanceof HttpError ? e.message : (e?.message || String(e));
    if (!(e instanceof HttpError)) console.error('[mcp tool]', e);
    return { isError: true, content: [{ type: 'text', text: `Erro: ${msg}` }] };
  }
};
