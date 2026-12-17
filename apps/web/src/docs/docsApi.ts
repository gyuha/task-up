import { useQuery } from '@tanstack/react-query';
import { api } from '../api';

export type PropType = 'text' | 'number' | 'select' | 'multi_select' | 'status' | 'date' | 'checkbox' | 'url' | 'email' | 'phone' | 'person' | 'created_time' | 'edited_time' | 'formula' | 'relation' | 'rollup' | 'button' | 'files';
export type Option = { id: string; name: string; color: string };
export type ButtonAction = { kind: 'set' | 'clear' | 'today' | 'increment'; prop: string; value?: unknown };
export type Prop = {
  id: string; name: string; type: PropType; options?: Option[];
  /** formula */ formula?: string;
  /** relation: 연결할 데이터베이스 페이지 id */ target?: number;
  /** rollup: 관계 속성 id · 대상 속성 id · 계산 */ via?: string; of?: string; agg?: string;
  /** button */ label?: string; actions?: ButtonAction[];
};
export type FileValue = { id: number; name: string; mime: string; url: string };
export type Rule = { prop: string; cond: string; value?: unknown };
export type Filter = { op: 'and' | 'or'; rules: Rule[] };
export type Sort = { prop: string; dir: 'asc' | 'desc' };
export type ViewType = 'table' | 'board' | 'list' | 'gallery' | 'calendar' | 'timeline' | 'chart' | 'form' | 'feed';
export type ChartDef = { kind: 'bar' | 'line' | 'pie'; x: string; agg: string; y?: string };
export type FormDef = { title?: string; description?: string; required?: string[] };
export type View = { id: string; name: string; type: ViewType; filter?: Filter; sorts?: Sort[]; groupBy?: string; dateProp?: string; hidden?: string[]; calc?: Record<string, string>; collapsed?: string[]; chart?: ChartDef; form?: FormDef; scale?: 'day' | 'week' | 'month' };
export type RowTemplate = { id: string; name: string; title: string; props: Record<string, unknown>; content: string };
export type DbDef = { props: Prop[]; views: View[]; templates?: RowTemplate[] };
export type DateValue = { start: string; end?: string };

export type DocSummary = { id: number; code: string; parentId: number | null; position: number; title: string; icon: string; kind: 'page' | 'database'; inDb: boolean };
export type DocPage = DocSummary & {
  cover: string; font: 'sans' | 'serif' | 'mono'; fullWidth: boolean; content: string; rev: number; db: DbDef | null;
  props: Record<string, unknown>; createdAt: string; updatedAt: string; createdById: number | null; updatedById: number | null;
};
export type DocRow = DocSummary & { cover: string; props: Record<string, unknown>; hasContent: boolean; preview: string; createdAt: string; updatedAt: string; createdById: number | null; updatedById: number | null };
export type TrashItem = { id: number; title: string; icon: string; kind: 'page' | 'database'; trashedAt: string };
export type DocTemplate = { id: number; name: string; icon: string; content: string };
export type DocComment = { id: number; pageId: number; parentId: number | null; userId: number; body: string; resolved: boolean; createdAt: string; editedAt: string | null };
export type DocVersion = { id: number; title: string; createdAt: string; createdById: number | null };
export type SearchHit = DocSummary & { where: 'title' | 'text' | 'property'; snippet: string; parentTitle: string };

export const useDocTree = () => useQuery({ queryKey: ['docs', 'tree'], queryFn: () => api<DocSummary[]>('GET', 'docs/pages') });
export const useDocPage = (idOrCode: string | undefined) =>
  useQuery({ queryKey: ['docs', 'page', idOrCode], queryFn: () => api<DocPage>('GET', `docs/pages/${idOrCode}`), enabled: !!idOrCode });
export const useDocRows = (dbId: number | undefined) =>
  useQuery({ queryKey: ['docs', 'rows', dbId], queryFn: () => api<DocRow[]>('GET', `docs/pages/${dbId}/rows`), enabled: !!dbId });
export const useDocFavorites = () => useQuery({ queryKey: ['docs', 'favorites'], queryFn: () => api<number[]>('GET', 'docs/favorites') });
export const useDocTrash = () => useQuery({ queryKey: ['docs', 'trash'], queryFn: () => api<TrashItem[]>('GET', 'docs/trash') });
export const useDocTemplates = () => useQuery({ queryKey: ['docs', 'templates'], queryFn: () => api<DocTemplate[]>('GET', 'docs/templates') });
export const useDocComments = (id: number) => useQuery({ queryKey: ['docs', 'comments', id], queryFn: () => api<DocComment[]>('GET', `docs/pages/${id}/comments`) });
export const useDocVersions = (id: number) => useQuery({ queryKey: ['docs', 'versions', id], queryFn: () => api<DocVersion[]>('GET', `docs/pages/${id}/versions`) });
export const useDocSearch = (q: string) =>
  useQuery({ queryKey: ['docs', 'search', q], queryFn: () => api<SearchHit[]>('GET', `docs/search?q=${encodeURIComponent(q)}`), enabled: q.trim().length > 0, placeholderData: (p) => p });

export const docPath = (page: Pick<DocSummary, 'code'>) => `/docs/${page.code}`;
