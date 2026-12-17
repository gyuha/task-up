import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { useEffect, useRef, type MutableRefObject } from 'react';
import { parseDescription } from '../editor/richText';
import { SelectionMenu } from '../editor/SelectionMenu';
import { useDocExtensions } from './useDocEditor';

const json = (editor: Editor) => JSON.stringify(editor.getJSON());
const hasContent = (editor: Editor) =>
  editor.getText().trim() !== '' || /"type":"(image|mention|button|horizontalRule|video|linkedDatabase)"/.test(json(editor));

/**
 * Docs 편집기. 값은 TipTap JSON 문자열이다(빈 글은 '').
 * 남이 바꾼 값(value)은 내가 포커스 중이거나 아직 보내지 못한 글(hold)이 있으면 반영하지 않는다.
 */
export function DocEditor({ pageId, value, onChange, hold, editable = true, placeholder, label = 'Page content', className = 'doc-body rich', autoFocus = false, onSubmit }: {
  pageId: number; value: string; onChange?: (next: string) => void; hold?: MutableRefObject<boolean>;
  editable?: boolean; placeholder?: string; label?: string; className?: string; autoFocus?: boolean; onSubmit?: () => void;
}) {
  const emitted = useRef(value);
  const latest = useRef({ onChange, onSubmit });
  latest.current = { onChange, onSubmit };
  const editor = useEditor({
    extensions: useDocExtensions(pageId, placeholder),
    content: parseDescription(value),
    editable,
    autofocus: autoFocus ? 'end' : false,
    editorProps: {
      attributes: { class: className, role: 'textbox', 'aria-label': label, 'aria-multiline': 'true' },
      handleKeyDown: (_view, e) => {
        if (latest.current.onSubmit && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); latest.current.onSubmit(); return true; }
        return false;
      },
    },
    onUpdate: ({ editor: e }) => {
      emitted.current = hasContent(e) ? json(e) : '';
      latest.current.onChange?.(emitted.current);
    },
  });
  useEffect(() => {
    if (!editor || value === emitted.current || hold?.current || editor.isFocused) return;
    emitted.current = value;
    editor.commands.setContent(parseDescription(value), { emitUpdate: false });
  }, [editor, value, hold]);
  if (!editor) return null;
  return (
    <>
      <EditorContent editor={editor} />
      {editable && (
        <BubbleMenu editor={editor} className="bubble" options={{ placement: 'top' }} shouldShow={({ editor: e, state }) => e.isEditable && !state.selection.empty && !e.isActive('image')}>
          <SelectionMenu editor={editor} />
        </BubbleMenu>
      )}
    </>
  );
}
