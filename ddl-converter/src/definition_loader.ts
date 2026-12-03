import * as fs from "fs";
import { parse } from "yaml";
import { DefinitionFile, TableDefinition, ColumnDefinition, TableInfo, GenerationKind } from "./types";

// 定義ファイル（YAML）を読み込み、DDL から得たテーブル情報へ反映する。
//
// 定義ファイルは DDL に書けない情報を担う:
//   - テーブル単位の用途種別（kind: crud / readonly）
//   - テーブル・列の論理名の上書き（label）
//   - enum 定義（key / value / label）
//
// 形式:
//   tables:
//     m_users:
//       kind: readonly
//       label: ユーザーマスタ
//       columns:
//         is_active:
//           enum:
//             - { key: inactive, value: "0", label: 無効 }
//             - { key: active,   value: "1", label: 有効 }
//
// 反映はこのモジュールで一括して行い、下流の生成器
// （Rails パッチ・i18n・React）は従来どおり TableInfo だけを見る。
export function loadDefinitionFile(definitionPath: string): DefinitionFile {
  const raw = fs.readFileSync(definitionPath, "utf-8");
  const parsed = parse(raw);
  if (!parsed || typeof parsed !== "object" || typeof parsed.tables !== "object" || parsed.tables === null) {
    throw new Error(`Invalid definition file (missing top-level 'tables'): ${definitionPath}`);
  }

  const tables: Record<string, TableDefinition> = {};
  for (const [tableName, def] of Object.entries(parsed.tables as Record<string, any>)) {
    const tableDef: TableDefinition = {};
    if (def?.kind !== undefined) {
      if (def.kind !== "crud" && def.kind !== "readonly" && def.kind !== "report") {
        throw new Error(`Invalid kind for table '${tableName}': ${def.kind} (must be 'crud', 'readonly' or 'report')`);
      }
      tableDef.kind = def.kind as GenerationKind;
    }
    if (def?.report?.title !== undefined) {
      tableDef.report = { title: String(def.report.title) };
    }
    if (def?.label !== undefined) {
      tableDef.label = String(def.label);
    }
    if (def?.columns && typeof def.columns === "object") {
      tableDef.columns = {};
      for (const [colName, colDef] of Object.entries(def.columns as Record<string, any>)) {
        const columnDef: ColumnDefinition = {};
        if (colDef?.label !== undefined) {
          columnDef.label = String(colDef.label);
        }
        if (colDef?.enum !== undefined) {
          if (!Array.isArray(colDef.enum)) {
            throw new Error(`Invalid enum for ${tableName}.${colName}: must be a list`);
          }
          columnDef.enum = colDef.enum.map((entry: any, idx: number) => {
            if (!entry || entry.key === undefined || entry.value === undefined || entry.label === undefined) {
              throw new Error(`Invalid enum entry #${idx} for ${tableName}.${colName}: key, value and label are all required`);
            }
            return {
              key: String(entry.key),
              value: entry.value as string | number,
              label: String(entry.label),
            };
          });
        }
        tableDef.columns[colName] = columnDef;
      }
    }
    tables[tableName] = tableDef;
  }

  return { tables };
}

// 定義をテーブル情報へ反映する。テーブル単位の実効 kind も返す。
export function applyDefinitions(
  tables: TableInfo[],
  definition: DefinitionFile,
  globalKind: GenerationKind
): Map<string, GenerationKind> {
  const effectiveKinds = new Map<string, GenerationKind>();
  const knownTables = new Set(tables.map((t) => t.table_name));

  for (const tableName of Object.keys(definition.tables)) {
    if (!knownTables.has(tableName)) {
      console.warn(`Definition refers to unknown table (ignored): ${tableName}`);
    }
  }

  for (const table of tables) {
    const def = definition.tables[table.table_name];
    effectiveKinds.set(table.table_name, def?.kind ?? globalKind);
    if (!def) continue;

    if (def.label) {
      table.logical_name = def.label;
    }
    if (def.report?.title) {
      table.report_title = def.report.title;
    }
    if (def.columns) {
      const knownColumns = new Set(table.columns.map((c) => c.name));
      for (const colName of Object.keys(def.columns)) {
        if (!knownColumns.has(colName)) {
          console.warn(`Definition refers to unknown column (ignored): ${table.table_name}.${colName}`);
        }
      }
      for (const col of table.columns) {
        const colDef = def.columns[col.name];
        if (!colDef) continue;
        if (colDef.label) {
          col.logical_name = colDef.label;
        }
        if (colDef.enum) {
          col.enum_entries = colDef.enum;
        }
      }
    }
  }

  return effectiveKinds;
}
