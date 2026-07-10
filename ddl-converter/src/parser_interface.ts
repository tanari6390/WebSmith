import { TableInfo } from "./types";

export interface DialectParser {
  parse(sql: string): TableInfo[];
}
