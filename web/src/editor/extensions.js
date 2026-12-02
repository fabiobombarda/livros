// Configuração do editor (TipTap) preservando o que vem do Word: cores de célula, bordas, cor e tamanho do texto, alinhamento.
import { Extension, Node, mergeAttributes } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import { TextStyle, Color, FontSize, FontFamily, BackgroundColor } from '@tiptap/extension-text-style';
import { Highlight } from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import { Image } from '@tiptap/extension-image';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';

const stripAlign = (s) => (s || '').replace(/text-align\s*:\s*[^;]+;?/gi, '').trim() || null;
// Guarda o "style" de blocos (fundo de parágrafo, bordas) sem conflitar com o alinhamento.
const BlockStyle = Extension.create({
  name: 'blockStyle',
  addGlobalAttributes() {
    return [{
      types: ['paragraph', 'heading'],
      attributes: { blockStyle: { default: null, parseHTML: (el) => stripAlign(el.getAttribute('style')), renderHTML: (a) => (a.blockStyle ? { style: a.blockStyle } : {}) } },
    }];
  },
});
const cellStyle = { default: null, parseHTML: (el) => el.getAttribute('style') || null, renderHTML: (a) => (a.cellStyle ? { style: a.cellStyle } : {}) };
const Cell = TableCell.extend({ addAttributes() { return { ...this.parent?.(), cellStyle }; } });
const Header = TableHeader.extend({ addAttributes() { return { ...this.parent?.(), cellStyle }; } });

export const PageBreak = Node.create({
  name: 'pageBreak', group: 'block', atom: true, selectable: true, draggable: true,
  parseHTML() { return [{ tag: 'div.page-break' }, { tag: 'div[data-type="page-break"]' }]; },
  renderHTML({ HTMLAttributes }) { return ['div', mergeAttributes(HTMLAttributes, { class: 'page-break', 'data-type': 'page-break' })]; },
  addCommands() { return { setPageBreak: () => ({ commands }) => commands.insertContent({ type: this.name }) }; },
});

export function buildExtensions() {
  return [
    StarterKit.configure({ heading: { levels: [1, 2, 3, 4] }, link: { openOnClick: false, autolink: true, HTMLAttributes: { rel: 'noopener', target: '_blank' } } }),
    BlockStyle, TextStyle, Color, FontSize, FontFamily, BackgroundColor, Highlight.configure({ multicolor: true }),
    TextAlign.configure({ types: ['heading', 'paragraph'] }),
    Table.configure({ resizable: true, lastColumnResizable: false, cellMinWidth: 40 }), TableRow, Cell, Header,
    Image.configure({ inline: true, allowBase64: true }), Subscript, Superscript, PageBreak,
  ];
}
