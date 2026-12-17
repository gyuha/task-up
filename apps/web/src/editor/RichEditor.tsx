import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { useEffect, useRef, useState } from 'react';
import { Bold, Code, Italic, Link as LinkIcon, Strikethrough, Underline as UnderlineIcon } from 'lucide-react';
import { usePlace } from '../live';
import { useEditorExtensions } from './useEditorExtensions';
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
    editorProps: { attributes: { class: 'description rich', role: 'textbox', 'aria-label': 'Description', 'aria-multiline': 'true' } },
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
        <Marks editor={editor} />
      </BubbleMenu>
    </>
  );
}

export function Marks({ editor }: { editor: Editor }) {
  const mark = (name: string, label: string, Icon: typeof Bold, run: () => void) => (
    <button key={name} type="button" className={`tool${editor.isActive(name) ? ' on' : ''}`} aria-label={label} title={label}
      onMouseDown={(e) => e.preventDefault()} onClick={run}><Icon size={14} /></button>
  );
  const link = () => {
    const href = window.prompt('Link (https://…, empty to remove)', editor.getAttributes('link').href ?? 'https://');
    if (href === null) return;
    if (!href.trim()) editor.chain().focus().unsetLink().run();
    else editor.chain().focus().setLink({ href: href.trim() }).run();
  };
  return (
    <>
      {mark('bold', 'Bold', Bold, () => editor.chain().focus().toggleBold().run())}
      {mark('italic', 'Italic', Italic, () => editor.chain().focus().toggleItalic().run())}
      {mark('underline', 'Underline', UnderlineIcon, () => editor.chain().focus().toggleUnderline().run())}
      {mark('strike', 'Strikethrough', Strikethrough, () => editor.chain().focus().toggleStrike().run())}
      {mark('code', 'Inline code', Code, () => editor.chain().focus().toggleCode().run())}
      {mark('link', 'Link', LinkIcon, link)}
    </>
  );
}
