// Conector "Livros" para o Claude: ler, revisar e editar os livros com as mesmas permissões de um participante.
import { z } from 'zod';
import { mountMcp, tool } from './mcp-common.js';
import * as S from './service.js';
import { stripTags } from './html.js';

const INSTRUCTIONS = `Plataforma "Livros — Improbabilis Labs". Livros escritos a várias mãos, divididos em seções e capítulos (HTML).
Regras: só altere conteúdo quando o usuário pedir. Toda alteração vira uma versão restaurável em nome deste participante.
Para editar, leia o capítulo antes (ler_capitulo) e envie o "rev" recebido; se outra pessoa salvou no meio tempo, a gravação é recusada e você deve reler.
Prefira substituir_trecho para mudanças pontuais (preserva tabelas e cores). Use salvar_capitulo só para reescritas completas, mantendo o HTML existente (tabelas com style, cores, listas).`;

export function mountBooksMcp(app) {
  mountMcp(app, '/mcp', 'books', { name: 'livros-improbabilis', instructions: INSTRUCTIONS }, (srv, user) => {
    const reg = (name, description, inputSchema, fn, annotations = {}) => srv.registerTool(name, { description, inputSchema, annotations }, tool(fn));
    const ro = { readOnlyHint: true };
    // chave em nome de uma pessoa (não do participante do Claude): registra como se fosse ela, sem marca de conector
    const VIA = user.is_bot ? 'claude' : 'web'; const P = user.is_bot ? 'Claude: ' : '';

    reg('listar_livros', 'Lista os livros a que este participante tem acesso, com o papel em cada um.', {}, () => S.listBooks(user).map((b) => ({ id: b.id, titulo: b.title, papel: b.role, capitulos: b.chapters, palavras: b.words, ultima_edicao: b.last_edit })), ro);

    reg('estrutura_do_livro', 'Mostra seções e capítulos do livro (ids, títulos, dados do capítulo, subtítulos, permissão de edição).', { book_id: z.number().int() }, ({ book_id }) => {
      const b = S.getBook(user, book_id);
      return { id: b.id, titulo: b.title, seu_papel: b.role, organizador: b.owner?.name, participantes: b.members.map((m) => `${m.name} (${m.role})`),
        itens: b.nodes.map((n) => ({ id: n.id, tipo: n.kind === 'part' ? 'seção' : 'capítulo', secao_id: n.parent_id, rotulo: n.label, titulo: n.title, dados: n.meta, subtitulos: n.headings.map((h) => (h.level === 3 ? '  ' : '') + h.text), palavras: n.word_count, rev: n.rev, pode_editar: n.canEdit })) };
    }, ro);

    reg('ler_capitulo', 'Lê um capítulo. formato "html" (padrão, necessário para editar) ou "texto" (leitura corrida). Retorna o rev atual.', { chapter_id: z.number().int(), formato: z.enum(['html', 'texto']).optional() }, ({ chapter_id, formato = 'html' }) => {
      const n = S.getNode(user, chapter_id);
      return { id: n.id, titulo: n.title, rev: n.rev, dados: n.meta, pode_editar: n.canEdit, atualizado_por: n.updated_by_name, atualizado_em: n.updated_at, conteudo: formato === 'texto' ? stripTags(n.content).replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n') : n.content };
    }, ro);

    reg('buscar', 'Procura um texto em todo o livro (ignora acentos e maiúsculas).', { book_id: z.number().int(), texto: z.string().min(2) }, ({ book_id, texto }) => S.search(user, book_id, texto, 100), ro);

    reg('substituir_trecho', 'Troca um trecho exato do HTML do capítulo por outro (mudança pontual). Falha se o trecho não existir ou aparecer mais de uma vez, a menos que todas=true.',
      { chapter_id: z.number().int(), procurar: z.string().min(1), substituir: z.string(), rev: z.number().int(), todas: z.boolean().optional(), resumo: z.string().describe('O que mudou, em poucas palavras (aparece no histórico).') },
      ({ chapter_id, procurar, substituir, rev, todas = false, resumo }) => {
        const n = S.getNode(user, chapter_id);
        // modo lote (para clientes que não enxergam substituir_varios_trechos): procurar="@@lote" e substituir = JSON [{procurar, substituir, todas?}]
        if (procurar === '@@lote') {
          let trocas; try { trocas = JSON.parse(substituir); } catch { throw new Error('Lote inválido: substituir deve ser um JSON [{procurar, substituir}].'); }
          if (!Array.isArray(trocas) || !trocas.length) throw new Error('Lote vazio.');
          let html = n.content; const falhas = [];
          trocas.forEach((t, i) => {
            const c = t && t.procurar ? html.split(t.procurar).length - 1 : 0;
            if (!c || (c > 1 && !t.todas)) { falhas.push({ troca: i, encontrado: c, inicio: String(t?.procurar || '').slice(0, 80) }); return; }
            html = t.todas ? html.split(t.procurar).join(t.substituir ?? '') : html.replace(t.procurar, () => t.substituir ?? '');
          });
          if (falhas.length) throw new Error('Nada foi gravado. Trocas que falharam: ' + JSON.stringify(falhas));
          const r = S.saveNode(user, chapter_id, { content: html, rev, explicit: true, label: `${P}${resumo}`, merge: true }, VIA);
          return { ok: true, trocas: trocas.length, novo_rev: r.rev };
        }
        const count = n.content.split(procurar).length - 1;
        if (!count) throw new Error('Trecho não encontrado no HTML atual. Releia o capítulo.');
        if (count > 1 && !todas) throw new Error(`O trecho aparece ${count} vezes. Use um trecho maior ou todas=true.`);
        const html = todas ? n.content.split(procurar).join(substituir) : n.content.replace(procurar, () => substituir);
        const r = S.saveNode(user, chapter_id, { content: html, rev, explicit: true, label: `${P}${resumo}`, merge: true }, VIA);
        return { ok: true, substituicoes: todas ? count : 1, novo_rev: r.rev };
      });

    reg('substituir_varios_trechos', 'Várias trocas pontuais no mesmo capítulo, aplicadas em ordem e gravadas como uma única versão. Cada "procurar" deve aparecer exatamente uma vez no HTML (no momento em que for aplicado). Se alguma falhar, nada é gravado.',
      { chapter_id: z.number().int(), rev: z.number().int(), resumo: z.string(), trocas: z.array(z.object({ procurar: z.string().min(1), substituir: z.string() })).min(1).max(400) },
      ({ chapter_id, rev, resumo, trocas }) => {
        const n = S.getNode(user, chapter_id); let html = n.content; const falhas = [];
        trocas.forEach((t, i) => { const c = html.split(t.procurar).length - 1; if (c !== 1) falhas.push({ troca: i, encontrado: c, inicio: t.procurar.slice(0, 80) }); else html = html.replace(t.procurar, () => t.substituir); });
        if (falhas.length) throw new Error('Nada foi gravado. Trocas que falharam: ' + JSON.stringify(falhas));
        const r = S.saveNode(user, chapter_id, { content: html, rev, explicit: true, label: `${P}${resumo}` }, VIA);
        return { ok: true, trocas: trocas.length, novo_rev: r.rev };
      });

    reg('salvar_capitulo', 'Substitui todo o conteúdo HTML (e opcionalmente o título) do capítulo. Use para reescritas completas. Para só renomear, envie html vazio ("") com o titulo novo: o conteúdo fica como está.',
      { chapter_id: z.number().int(), html: z.string(), rev: z.number().int(), titulo: z.string().optional(), resumo: z.string() },
      ({ chapter_id, html, rev, titulo, resumo }) => {
        // html vazio nunca apaga o capítulo: com título, é só renomear; sem título, é erro
        if (!html.trim() && !titulo?.trim()) throw new Error('HTML vazio. Para só renomear, envie também o titulo.');
        const r = S.saveNode(user, chapter_id, { content: html.trim() ? html : undefined, title: titulo, rev, explicit: true, label: `${P}${resumo}`, merge: true }, VIA); return { ok: true, novo_rev: r.rev, titulo: r.title };
      });

    reg('criar_capitulo', 'Cria um capítulo (ou seção, tipo="part") no livro.',
      { book_id: z.number().int(), titulo: z.string(), html: z.string().optional(), tipo: z.enum(['chapter', 'part']).optional(), secao_id: z.number().int().optional(), apos_id: z.number().int().optional() },
      ({ book_id, titulo, html = '', tipo = 'chapter', secao_id = null, apos_id = null }) => { const n = S.createNode(user, book_id, { kind: tipo, title: titulo, content: html, parent_id: secao_id, after: apos_id }, VIA); return { ok: true, id: n.id }; });

    reg('dados_do_capitulo', 'Altera os dados de um capítulo: code (ex. UTI-POP-001), version, elaborated, next_review, authors, reviewers, hide_meta, hide_band.',
      { chapter_id: z.number().int(), dados: z.record(z.string(), z.any()), rev: z.number().int().optional() },
      ({ chapter_id, dados, rev }) => { const r = S.saveNode(user, chapter_id, { meta: dados, rev, explicit: true, label: `${P}dados do capítulo` }, VIA); return { ok: true, dados: r.meta, novo_rev: r.rev }; });

    reg('dados_em_lote', 'Altera dados em vários capítulos de uma vez (todos, se chapter_ids vazio). Só organizador. Ex.: set={"version":"3.1"}.',
      { book_id: z.number().int(), set: z.record(z.string(), z.any()).optional(), unset: z.array(z.string()).optional(), chapter_ids: z.array(z.number().int()).optional() },
      ({ book_id, set = {}, unset = [], chapter_ids = [] }) => S.bulkMeta(user, book_id, { set, unset, nodeIds: chapter_ids }));

    reg('deixar_nota', 'Deixa uma nota na margem do capítulo para os autores (não altera o texto).', { chapter_id: z.number().int(), texto: z.string(), trecho: z.string().optional() },
      ({ chapter_id, texto, trecho }) => { const r = S.addNote(user, chapter_id, { body: texto, quote: trecho }, VIA); return { ok: true, id: r.id }; });
    reg('listar_notas', 'Lista as notas de um capítulo.', { chapter_id: z.number().int() }, ({ chapter_id }) => S.listNotes(user, chapter_id).map((x) => ({ id: x.id, autor: x.author, trecho: x.quote, texto: x.body, resolvida: !!x.resolved, em: x.created_at })), ro);
    reg('resolver_nota', 'Marca uma nota como resolvida (ou reabre).', { note_id: z.number().int(), resolvida: z.boolean() }, ({ note_id, resolvida }) => { S.updateNote(user, note_id, { resolved: resolvida }); return { ok: true }; });

    reg('versoes', 'Lista o histórico de versões salvas de um capítulo.', { chapter_id: z.number().int() }, ({ chapter_id }) => S.listVersions(user, chapter_id), ro);
    reg('ler_versao', 'Lê o conteúdo de uma versão antiga.', { version_id: z.number().int(), formato: z.enum(['html', 'texto']).optional() }, ({ version_id, formato = 'html' }) => { const v = S.getVersion(user, version_id); return { ...v, content: formato === 'texto' ? stripTags(v.content) : v.content }; }, ro);
    reg('restaurar_versao', 'Traz uma versão antiga de volta como a versão atual (nada é apagado).', { version_id: z.number().int() }, ({ version_id }) => { const r = S.restoreVersion(user, version_id, VIA); return { ok: true, novo_rev: r.rev }; });

    reg('indice_remissivo', 'Lista os termos do índice remissivo do livro.', { book_id: z.number().int() }, ({ book_id }) => S.listTerms(user, book_id), ro);
    reg('atualizar_indice', 'Adiciona/atualiza termos do índice remissivo. Cada termo: {term, aliases?:[], see?, mode?: auto|manual|off}. substituir=true apaga os demais. Só organizador.',
      { book_id: z.number().int(), termos: z.array(z.object({ term: z.string(), aliases: z.array(z.string()).optional(), see: z.string().optional(), mode: z.enum(['auto', 'manual', 'off']).optional() })), substituir: z.boolean().optional() },
      ({ book_id, termos, substituir = false }) => ({ total: S.saveTerms(user, book_id, termos, substituir).length }));

    reg('configuracoes_do_livro', 'Lê (sem "alterar") ou altera as configurações de diagramação do livro (formato, fonte, cabeçalho, rodapé, linha de dados, cores da faixa). Alterar: só organizador.',
      { book_id: z.number().int(), alterar: z.record(z.string(), z.any()).optional() },
      ({ book_id, alterar }) => (alterar ? S.updateBook(user, book_id, { settings: alterar }).settings : S.getBook(user, book_id).settings));

    reg('registro_de_atividade', 'Mostra quem entrou, salvou ou anotou no livro (só organizador).', { book_id: z.number().int(), limite: z.number().int().optional() },
      ({ book_id, limite = 50 }) => S.activity(user, { bookId: book_id, limit: limite }).map((a) => ({ quando: a.created_at, quem: a.user_name, acao: a.action, capitulo: a.node_title, detalhe: a.detail, via: a.via })), ro);

  });
}
