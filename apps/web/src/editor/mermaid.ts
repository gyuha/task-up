import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { tr } from '../i18n';

type Chart = { src: string; width: number };
/** 그린 차트. 편집기가 다시 그려질 때 깜빡이지 않게 글이 같으면 다시 쓴다. */
const charts = new Map<string, Chart>();
let seq = 0;

/** SVG를 이미지로 만든다. 이미지 안에서는 스크립트가 돌지 않고 앱 스타일과 섞이지 않는다. 라이브러리는 차트가 있을 때만 불러온다. */
async function draw(code: string): Promise<Chart> {
  const { default: mermaid } = await import('mermaid');
  // 이미지 안에서는 웹 글꼴을 쓸 수 없으므로 시스템 글꼴로 재고 그린다.
  mermaid.initialize({ fontFamily: "-apple-system, 'Segoe UI', 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif" });
  const { svg, width, height } = await mermaid.render(`mermaid-${++seq}`, code);
  const chart = { src: `data:image/svg+xml,${encodeURIComponent(svg.replace('width="100%"', `width="${width}" height="${height}"`))}`, width };
  charts.set(code, chart);
  return chart;
}

/** 언어가 mermaid인 코드 블록 위에 차트를 그린다. 코드는 그 안에 커서가 있거나 그릴 수 없을 때만 보인다(styles.css). */
export const MermaidCharts = Extension.create({
  name: 'mermaidCharts',
  addProseMirrorPlugins() {
    const last: (Chart | undefined)[] = []; // 고치는 동안 새 차트가 그려질 때까지 보여 줄 앞의 차트

    const widget = (code: string, index: number) => (view: EditorView, getPos: () => number | undefined) => {
      const dom = document.createElement('div');
      const show = ({ src, width }: Chart) => {
        const img = document.createElement('img');
        Object.assign(img, { src, width, alt: tr('ed_mermaid'), draggable: false });
        dom.className = 'mermaid-chart done';
        dom.replaceChildren(img);
      };
      dom.className = 'mermaid-chart';
      dom.contentEditable = 'false';
      dom.addEventListener('mousedown', (e) => {
        const pos = getPos();
        if (!view.editable || pos === undefined) return;
        e.preventDefault();
        view.focus(); // 먼저 초점을 줘야 코드가 보인 뒤에 커서가 놓인다.
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos + 1)));
      });
      const drawn = charts.get(code);
      const before = drawn ?? last[index];
      if (before) show(before);
      if (drawn) { last[index] = drawn; return dom; }
      setTimeout(() => {
        if (!dom.isConnected) return; // 그새 더 입력했다.
        draw(code).then((chart) => { last[index] = chart; show(chart); }, (e: Error) => {
          dom.className = 'mermaid-chart';
          dom.textContent = `${tr('ed_mermaidError')} ${e.message.split('\n')[0]}`;
        });
      }, before ? 300 : 0);
      return dom;
    };

    return [new Plugin({
      key: new PluginKey('mermaidCharts'),
      props: {
        decorations: ({ doc, selection }) => {
          const found: Decoration[] = [];
          let index = 0;
          doc.descendants((node, pos) => {
            if (node.type.name !== 'codeBlock' || node.attrs.language !== 'mermaid' || !node.textContent.trim()) return;
            const end = pos + node.nodeSize;
            const editing = selection.from > pos && selection.to < end;
            found.push(
              Decoration.widget(pos, widget(node.textContent, index++), { key: `mermaid:${node.textContent}`, side: -1 }),
              Decoration.node(pos, end, { class: editing ? 'mermaid-source editing' : 'mermaid-source' }),
            );
          });
          return DecorationSet.create(doc, found);
        },
      },
    })];
  },
});
