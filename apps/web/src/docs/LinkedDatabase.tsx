import { Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { EditorExtras } from '../editor/extensions';
import { DatabaseView } from './Database';
import { docPath, useDocPage, useDocTree } from './docsApi';

function LinkedView({ node, updateAttributes, editor, deleteNode }: NodeViewProps) {
  const dbId = Number(node.attrs.dbId) || 0;
  const page = useDocPage(dbId ? String(dbId) : undefined);
  const databases = (useDocTree().data ?? []).filter((p) => p.kind === 'database');
  const editable = editor.isEditable;
  return (
    <NodeViewWrapper className="linked-db" contentEditable={false} data-linked-db="">
      {!dbId || page.isError ? (
        <div className="linked-db-pick">
          <span>{dbId ? 'This database is gone or in the trash.' : 'Show a database in this page:'}</span>
          <select aria-label="Linked database" value="" onChange={(e) => e.target.value && updateAttributes({ dbId: Number(e.target.value), viewId: '' })}>
            <option value="">Choose a database…</option>
            {databases.map((d) => <option key={d.id} value={d.id}>{d.title || 'Untitled'}</option>)}
          </select>
          {editable && <button className="link" onClick={deleteNode}>Remove</button>}
        </div>
      ) : page.data?.db ? (
        <>
          <div className="linked-db-head">
            <b>{page.data.title || 'Untitled'}</b>
            <Link className="link" to={docPath(page.data)}><ExternalLink size={12} /> Open</Link>
            {editable && <button className="link" onClick={() => updateAttributes({ dbId: 0, viewId: '' })}>Change</button>}
            {editable && <button className="link" onClick={deleteNode}>Remove</button>}
          </div>
          <DatabaseView page={page.data} initialView={node.attrs.viewId || undefined} onView={(viewId) => updateAttributes({ viewId })} />
        </>
      ) : null}
    </NodeViewWrapper>
  );
}

const LinkedDatabase = Node.create({
  name: 'linkedDatabase',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() { return { dbId: { default: 0 }, viewId: { default: '' } }; },
  parseHTML() { return [{ tag: 'div[data-linked-db]', getAttrs: (el) => ({ dbId: Number((el as HTMLElement).getAttribute('data-db')) || 0, viewId: (el as HTMLElement).getAttribute('data-view') ?? '' }) }]; },
  renderHTML({ node }) { return ['div', { 'data-linked-db': '', 'data-db': String(node.attrs.dbId), 'data-view': String(node.attrs.viewId) }]; },
  addNodeView() { return ReactNodeViewRenderer(LinkedView); },
});

export const linkedDatabaseExtras: EditorExtras = {
  extensions: [LinkedDatabase],
  slash: [{
    id: 'linked-database', title: 'Linked view of database', icon: '🗃', section: 'Suggestions', keywords: 'database table board embed linked view',
    run: (e, r) => void e.chain().focus().deleteRange(r).insertContent({ type: 'linkedDatabase' }).run(),
  }],
};
