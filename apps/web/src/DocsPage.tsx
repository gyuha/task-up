import { FileText } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { useSend } from './api';
import { PageView } from './docs/PageView';
import { docPath, useDocTree, type DocPage } from './docs/docsApi';

/** /docs: 아무 페이지도 고르지 않았을 때의 첫 화면. /docs/:code: 페이지 하나 */
export function DocsPage() {
  const { code } = useParams();
  const tree = useDocTree();
  const send = useSend();
  const navigate = useNavigate();
  if (code) return <PageView key={code} code={code} />;
  return (
    <div className="docs-home">
      <FileText size={36} />
      <h1>Docs</h1>
      <p className="muted">{tree.data?.length ? 'Pick a page from the sidebar, or press ⌘P to search.' : 'Write notes and keep tables, boards and calendars together. Everything is shared with your workspace.'}</p>
      <button className="btn primary big" onClick={() => send.mutate(['POST', 'docs/pages', { title: '' }], { onSuccess: (p: DocPage) => navigate(docPath(p)) })}>New page</button>
    </div>
  );
}
