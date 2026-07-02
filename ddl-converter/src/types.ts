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
