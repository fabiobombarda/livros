// Converte o .docx numa thread separada (não trava o servidor para os outros usuários).
import { parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { importDocx } from './docx.js';
import { extractMeta, addColWidths } from './docx-post.js';

const { buf, assetsDir } = workerData;
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
const saved = [];
try {
  const res = await importDocx(Buffer.from(buf), {
    imageHandler: async (bytes, p, ext) => {
      if (!MIME[ext]) return '';
      const b = Buffer.from(bytes); const key = crypto.createHash('sha256').update(b).digest('hex').slice(0, 32) + '.' + (ext === 'jpeg' ? 'jpg' : ext);
      const f = path.join(assetsDir, key); if (!fs.existsSync(f)) fs.writeFileSync(f, b);
      saved.push({ key, mime: MIME[ext], size: b.length }); return `/assets/${key}`;
    },
  });
  const post = (list) => list && list.map(extractMeta).map((it) => ({ ...it, html: addColWidths(it.html) }));
  const splits = { h1: post(res.splits.h1), h2: post(res.splits.h2) };
  parentPort.postMessage({ ok: true, items: splits[res.split], splits, split: res.split, stats: res.stats, title: res.title, page: res.page, assets: saved });
} catch (e) { parentPort.postMessage({ ok: false, error: e.message }); }
