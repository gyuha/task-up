import type { DbDef, DocPage, DocRow, Prop, View } from './docsApi';

/** 데이터베이스의 보기 컴포넌트들이 함께 받는 것 */
export type ViewProps = {
  page: DocPage; db: DbDef; view: View;
  /** 필터·정렬을 거쳐 보이는 행 */ rows: DocRow[];
  /** 모든 행(수식·롤업 계산 포함) */ all: DocRow[];
  errors: Map<number, Record<string, string>>;
  setView: (patch: Partial<View>) => void;
  setValue: (row: DocRow, prop: Prop, value: unknown) => void;
  setTitle: (row: DocRow, title: string) => void;
  removeRow: (row: DocRow) => void;
  newRow: (props?: Record<string, unknown>, extra?: { title?: string; content?: string }) => void;
  open: (row: DocRow) => void;
  run: (row: DocRow, prop: Prop) => void;
};
