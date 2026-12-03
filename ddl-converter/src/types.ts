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
  // 定義ファイルで指定された enum 定義（DDL からは得られない情報）
  enum_entries?: EnumEntry[];
}

// 定義ファイル（--definition）の enum 項目
export interface EnumEntry {
  key: string; // Rails enum のキー名（シンボル）
  value: string | number; // DB に格納される値
  label: string; // 表示ラベル（i18n の正）
}

// 定義ファイルの列定義
export interface ColumnDefinition {
  label?: string; // 論理名の上書き
  enum?: EnumEntry[];
}

// 定義ファイルのテーブル定義
export interface TableDefinition {
  kind?: GenerationKind; // テーブル単位の用途種別（--kind より優先）
  label?: string; // テーブル論理名の上書き
  columns?: Record<string, ColumnDefinition>;
  report?: { title?: string }; // 帳票タイトル（kind: report のとき）
}

// 定義ファイル全体
export interface DefinitionFile {
  tables: Record<string, TableDefinition>;
}

export interface TableInfo {
  table_name: string;
  logical_name?: string;
  columns: ColumnInfo[];
  // 定義ファイルで指定された帳票タイトル（kind: report のとき使用）
  report_title?: string;
}

// 生成の用途種別。
// crud: 登録・更新・削除を含む通常生成（従来どおり）
// readonly: 照会専用。更新系のアクション・ルート・画面部品を生成しない
// report: 帳票専用。画面 CRUD は作らず、出力用エンドポイントとサービスを生成する
export type GenerationKind = "crud" | "readonly" | "report";
