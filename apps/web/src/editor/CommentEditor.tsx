import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { useEffect, useRef } from 'react';
import { SelectionMenu } from './SelectionMenu';
import { parseDescription } from './richText';
import { useEditorExtensions } from './useEditorExtensions';

const json = (editor: Editor) => JSON.stringify(editor.getJSON());
/** 공백만 있는 글은 빈 것으로 본다. 이미지·멘션·버튼·구분선은 내용이다. */
const hasContent = (editor: Editor) =>
  editor.getText().trim() !== '' || /"type":"(image|mention|button|horizontalRule)"/.test(json(editor));

/** 댓글 편집기. 설명과 같은 블록·서식·@ 기능을 쓰고, 값은 JSON 문자열이다(빈 글은 ''). Ctrl/⌘+Enter로 보낸다. */
export function CommentEditor({ value, onChange, onSubmit, taskId, label, placeholder, autoFocus = false }: {
  value: string; onChange: (value: string) => void; onSubmit: () => void; taskId: number; label: string; placeholder?: string; autoFocus?: boolean;
}) {
  const emitted = useRef(value);
  const latest = useRef({ onChange, onSubmit });
  latest.current = { onChange, onSubmit };
  const editor = useEditor({
    extensions: useEditorExtensions(taskId, placeholder),
    content: parseDescription(value),
    autofocus: autoFocus ? 'end' : false,
    editorProps: {
      attributes: { class: 'comment-input rich', role: 'textbox', 'aria-label': label, 'aria-multiline': 'true' },
      handleKeyDown: (_view, e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); latest.current.onSubmit(); return true; }
        return false;
      },
    },
    onUpdate: ({ editor: e }) => {
      emitted.current = hasContent(e) ? json(e) : '';
      latest.current.onChange(emitted.current);
    },
  });
  // 편집기가 낸 값이 아닌 값이 오면(보낸 뒤 비움) 편집기에도 반영한다.
  useEffect(() => {
    if (editor && value !== emitted.current) {
      emitted.current = value;
      editor.commands.setContent(parseDescription(value), { emitUpdate: false });
      if (value) editor.commands.focus('end'); // 인용이 붙으면 바로 이어 쓰게 한다.
    }
  }, [editor, value]);
  if (!editor) return null;
  return (
    <>
      <EditorContent editor={editor} />
      <BubbleMenu editor={editor} className="bubble" options={{ placement: 'top' }} shouldShow={({ editor: e, state }) => e.isEditable && !state.selection.empty && !e.isActive('image')}>
        <SelectionMenu editor={editor} />
      </BubbleMenu>
    </>
  );
}

/** 올라간 댓글을 읽기만 하는 모양으로 보여 준다. */
export function CommentBody({ body, taskId }: { body: string; taskId: number }) {
  const editor = useEditor({
    extensions: useEditorExtensions(taskId),
    content: parseDescription(body),
    editable: false,
    editorProps: { attributes: { class: 'comment-body rich' } },
  });
  useEffect(() => {
    if (editor) editor.commands.setContent(parseDescription(body), { emitUpdate: false });
  }, [editor, body]);
  return editor ? <EditorContent editor={editor} /> : null;
}
