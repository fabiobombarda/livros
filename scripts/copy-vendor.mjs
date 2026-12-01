// Copia para web/public/vendor o Paged.js e as fontes usadas na prévia (iframe isolado).
import fs from 'node:fs'; import path from 'node:path';
const nm = path.resolve('node_modules'); const out = path.resolve('web/public/vendor'); fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
fs.copyFileSync(path.join(nm, 'pagedjs/dist/paged.polyfill.min.js'), path.join(out, 'paged.polyfill.min.js'));
const F = [
  ['Source Serif 4', '@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2', '200 900', 'normal'],
  ['Source Serif 4', '@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-italic.woff2', '200 900', 'italic'],
  ['Inter', '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', '100 900', 'normal'],
  ['Inter', '@fontsource-variable/inter/files/inter-latin-wght-italic.woff2', '100 900', 'italic'],
  ...['400', '600', '700'].flatMap((w) => [['EB Garamond', `@fontsource/eb-garamond/files/eb-garamond-latin-${w}-normal.woff2`, w, 'normal'], ['EB Garamond', `@fontsource/eb-garamond/files/eb-garamond-latin-${w}-italic.woff2`, w, 'italic']]),
  ...['400', '700'].flatMap((w) => [['Libre Baskerville', `@fontsource/libre-baskerville/files/libre-baskerville-latin-${w}-normal.woff2`, w, 'normal'], ['Libre Baskerville', `@fontsource/libre-baskerville/files/libre-baskerville-latin-${w}-italic.woff2`, w, 'italic']]),
  ...['400', '700'].flatMap((w) => [['Carlito', `@fontsource/carlito/files/carlito-latin-${w}-normal.woff2`, w, 'normal'], ['Carlito', `@fontsource/carlito/files/carlito-latin-${w}-italic.woff2`, w, 'italic']]),
];
let css = '';
for (const [fam, rel, w, st] of F) { const f = path.basename(rel); fs.copyFileSync(path.join(nm, rel), path.join(out, 'fonts', f)); css += `@font-face{font-family:'${fam}';src:url(/vendor/fonts/${f}) format('woff2');font-weight:${w};font-style:${st};font-display:block}\n`; }
fs.writeFileSync(path.join(out, 'fonts.css'), css);
console.log('vendor ok:', F.length, 'fontes');
