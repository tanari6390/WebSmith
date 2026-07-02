"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SchemaConverter = void 0;
class SchemaConverter {
    convert(rawTables) {
        const convertedTables = [];
        for (const rawTable of rawTables) {
            const convertedTable = {
                table_name: rawTable.table_name,
                logical_name: rawTable.logical_name,
                columns: []
            };
            // 元の主キーを特定するためのリスト
            const originalPks = [];
            for (const col of rawTable.columns) {
                const convertedCol = this.convertColumn(col);
                // 主キーの付け替えルール適用:
                // 元の主キーカラムは `primary_key = false` に変更し、uniqueインデックス対象とする
                if (col.primary_key) {
                    originalPks.push(col.name);
                    convertedCol.primary_key = false;
                    convertedCol.original_primary_key = true;
                }
                convertedTable.columns.push(convertedCol);
            }
            // 元の主キーがあった場合、テーブル定義にそのインデックス情報を注入する等の処理（後段のジェネレータで利用）
            // ここではカラムの logical_name 等を補正したり、必要なメタデータを保持する
            convertedTables.push(convertedTable);
        }
        return convertedTables;
    }
    convertColumn(col) {
        const converted = { ...col };
        const rawType = col.original_type.toUpperCase();
        // デフォルトの設定
        converted.rails_type = "string";
        converted.postgres_type = "varchar";
        // 1. 文字列型の判定 (VARCHAR2, CHAR, VARCHAR, NVARCHAR2 など)
        if (/VARCHAR2|CHAR|VARCHAR|NVARCHAR2/i.test(rawType)) {
            converted.rails_type = "string";
            const limitMatch = rawType.match(/\((\d+)\)/);
            if (limitMatch) {
                converted.limit = parseInt(limitMatch[1], 10);
                converted.postgres_type = rawType.toLowerCase();
            }
            else {
                converted.postgres_type = "varchar";
            }
        }
        // 2. 数値型の判定 (NUMBER, NUMERIC, DECIMAL, INT, INTEGER)
        // 決定事項: 金額誤差等を防ぐため、原則すべて Rails: decimal / PostgreSQL: numeric にマッピング
        else if (/NUMBER|NUMERIC|DECIMAL|INT|INTEGER|FLOAT/i.test(rawType)) {
            converted.rails_type = "decimal";
            const precisionScaleMatch = rawType.match(/\((\d+)\s*,\s*(\d+)\)/);
            const precisionOnlyMatch = rawType.match(/\((\d+)\)/);
            if (precisionScaleMatch) {
                converted.precision = parseInt(precisionScaleMatch[1], 10);
                converted.scale = parseInt(precisionScaleMatch[2], 10);
                converted.postgres_type = `numeric(${converted.precision},${converted.scale})`;
            }
            else if (precisionOnlyMatch) {
                converted.precision = parseInt(precisionOnlyMatch[1], 10);
                converted.postgres_type = `numeric(${converted.precision})`;
            }
            else {
                converted.postgres_type = "numeric";
            }
        }
        // 3. 日付・時刻型の判定 (DATE, TIMESTAMP)
        else if (/DATE|TIMESTAMP/i.test(rawType)) {
            converted.rails_type = "datetime";
            converted.postgres_type = "timestamp";
        }
        // 4. ラージオブジェクト型の判定 (CLOB, TEXT, BLOB, RAW)
        else if (/CLOB|TEXT|NCLOB/i.test(rawType)) {
            converted.rails_type = "text";
            converted.postgres_type = "text";
        }
        else if (/BLOB|RAW|BYTEA/i.test(rawType)) {
            converted.rails_type = "binary";
            converted.postgres_type = "bytea";
        }
        // 5. BOOLEAN型 (PostgreSQL特有など)
        else if (/BOOL/i.test(rawType)) {
            converted.rails_type = "boolean";
            converted.postgres_type = "boolean";
        }
        return converted;
    }
}
exports.SchemaConverter = SchemaConverter;
