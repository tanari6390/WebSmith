export interface ColumnInfo {
  name: string;
  logical_name?: string;
  original_type: string;
  rails_type: string;
  postgres_type: string;
  null: boolean;
  primary_key: boolean;
  original_primary_key?: boolean;
  limit?: number;
  precision?: number;
  scale?: number;
  foreign_key_to?: string;
  foreign_key_column?: string;
}

export interface TableInfo {
  table_name: string;
  logical_name?: string;
  columns: ColumnInfo[];
}

// 生成の用途種別。
// crud: 登録・更新・削除を含む通常生成（従来どおり）
// readonly: 照会専用。更新系のアクション・ルート・画面部品を生成しない
export type GenerationKind = "crud" | "readonly";
