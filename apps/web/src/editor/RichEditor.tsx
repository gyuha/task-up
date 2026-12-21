import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { useEffect, useRef, useState } from 'react';
import { usePlace } from '../live';
import { SelectionMenu } from './SelectionMenu';
import { quoteToComment } from '../quoteComment';
import { useEditorExtensions } from './useEditorExtensions';
import { tr } from '../i18n';
import { parseDescription } from './richText';

const json = (editor: Editor) => JSON.stringify(editor.getJSON());

/** 설명 편집기. 포커스를 얻을 때의 값을 base로 삼아, 나갈 때 바뀌었으면 base와 함께 저장한다. */
export function RichEditor({ value, taskId, save }: { value: string; taskId: number; save: (next: string, base: string) => void }) {
  const [editing, setEditing] = useState(false);
  usePlace('editing', editing ? 'description' : null);
  const start = useRef<{ value: string; json: string } | null>(null);
  const latest = useRef({ value, save });
  latest.current = { value, save };

  const editor = useEditor({
    extensions: useEditorExtensions(taskId),
    content: parseDescription(value),
    editorProps: { attributes: { class: 'description rich', role: 'textbox', 'aria-label': tr('ed_description'), 'aria-multiline': 'true' } },
    onFocus: ({ editor: e }) => {
      start.current = { value: latest.current.value, json: json(e) };
      setEditing(true);
    },
    onBlur: ({ editor: e }) => {
      setEditing(false);
      const began = start.current;
      start.current = null;
      if (!began || json(e) === began.json) return;
      latest.current.save(e.isEmpty ? '' : json(e), began.value);
    },
  });

  // 남이 바꾼 내용은 내가 편집 중이 아닐 때만 반영한다.
  useEffect(() => {
    if (!editor || editor.isFocused) return;
    const next = parseDescription(value);
    if (JSON.stringify(next) !== json(editor)) editor.commands.setContent(next, { emitUpdate: false });
  }, [editor, value]);

  if (!editor) return null;
  return (
    <>
      <EditorContent editor={editor} />
      <BubbleMenu editor={editor} className="bubble" options={{ placement: 'top' }} shouldShow={({ editor: e, state }) => e.isEditable && !state.selection.empty && !e.isActive('image')}>
        <SelectionMenu editor={editor} comment={quoteToComment} />
      </BubbleMenu>
    </>
  );
}
