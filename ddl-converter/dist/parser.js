"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DDLParser = void 0;
class DDLParser {
    sql;
    constructor(sql) {
        // コメントの除去 (1行コメント '--' と 複数行コメント '/* ... */')
        this.sql = this.cleanSql(sql);
    }
    cleanSql(sql) {
        let cleaned = sql.replace(/\/\*[\s\S]*?\*\//g, ""); // /* */ 形式の除去
        cleaned = cleaned
            .split("\n")
            .map((line) => {
            // Remove REM comments (Oracle style)
            let remIndex = line.toUpperCase().indexOf("REM");
            if (remIndex === 0 || (remIndex > 0 && /^\s+REM/i.test(line))) {
                return "";
            }
            // Remove -- comments (SQL style)
            const index = line.indexOf("--");
            return index !== -1 ? line.substring(0, index) : line;
        })
            .join("\n");
        return cleaned;
    }
    parse() {
        const statements = this.splitStatements(this.sql);
        const tables = new Map();
        for (const stmt of statements) {
            const trimmed = stmt.trim();
            if (!trimmed)
                continue;
            if (/^CREATE\s+TABLE/i.test(trimmed)) {
                this.parseCreateTable(trimmed, tables);
            }
            else if (/^COMMENT\s+ON/i.test(trimmed)) {
                this.parseComment(trimmed, tables);
            }
            else if (/^ALTER\s+TABLE/i.test(trimmed)) {
                this.parseAlterTable(trimmed, tables);
            }
        }
        return Array.from(tables.values());
    }
    splitStatements(sql) {
        // 文字列リテラル内のセミコロンを考慮しつつ簡易分割
        const statements = [];
        let current = "";
        let inString = false;
        let quoteChar = "";
        for (let i = 0; i < sql.length; i++) {
            const char = sql[i];
            if ((char === "'" || char === '"') && sql[i - 1] !== "\\") {
                if (!inString) {
                    inString = true;
                    quoteChar = char;
                }
                else if (char === quoteChar) {
                    inString = false;
                }
            }
            if (char === ";" && !inString) {
                statements.push(current);
                current = "";
            }
            else {
                current += char;
            }
        }
        if (current.trim()) {
            statements.push(current);
        }
        return statements;
    }
    parseCreateTable(stmt, tables) {
        // CREATE TABLE [schema.]table_name ( ... ) [optional clauses]
        // Extract table name and body (between outermost parentheses)
        const tableNameMatch = stmt.match(/^CREATE\s+TABLE\s+(?:[a-zA-Z0-9_"]+\.)?([a-zA-Z0-9_"]+)/i);
        if (!tableNameMatch)
            return;
        const tableName = tableNameMatch[1].replace(/"/g, "").toLowerCase();
        // Find the opening and closing parentheses for the column definitions
        const openParen = stmt.indexOf('(');
        if (openParen === -1)
            return;
        let closeParen = -1;
        let parenCount = 0;
        for (let i = openParen; i < stmt.length; i++) {
            if (stmt[i] === '(')
                parenCount++;
            if (stmt[i] === ')')
                parenCount--;
            if (parenCount === 0) {
                closeParen = i;
                break;
            }
        }
        if (closeParen === -1)
            return;
        const body = stmt.substring(openParen + 1, closeParen);
        const columns = [];
        const lines = this.splitColumnLines(body);
        for (const line of lines) {
            const trimmedLine = line.trim();
            if (!trimmedLine)
                continue;
            // 主キーや外部キーのテーブルレベルインライン制約をチェック
            if (/^(?:CONSTRAINT\s+\w+\s+)?PRIMARY\s+KEY/i.test(trimmedLine)) {
                const pkMatch = trimmedLine.match(/PRIMARY\s+KEY\s*\(([^)]+)\)/i);
                if (pkMatch) {
                    const pkCols = pkMatch[1].split(",").map(c => c.trim().replace(/"/g, "").toLowerCase());
                    for (const col of columns) {
                        if (pkCols.includes(col.name)) {
                            col.primary_key = true;
                        }
                    }
                }
                continue;
            }
            if (/^(?:CONSTRAINT\s+\w+\s+)?FOREIGN\s+KEY/i.test(trimmedLine)) {
                const fkMatch = trimmedLine.match(/FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+([a-zA-Z0-9_"]+)\s*\(([^)]+)\)/i);
                if (fkMatch) {
                    const fkCol = fkMatch[1].trim().replace(/"/g, "").toLowerCase();
                    const refTable = fkMatch[2].trim().replace(/"/g, "").toLowerCase();
                    const refCol = fkMatch[3].trim().replace(/"/g, "").toLowerCase();
                    for (const col of columns) {
                        if (col.name === fkCol) {
                            col.foreign_key_to = refTable;
                            col.foreign_key_column = refCol;
                        }
                    }
                }
                continue;
            }
            // 通常のカラム定義のパース
            // 例: "USER_CD VARCHAR2(10) NOT NULL"
            const colParts = trimmedLine.split(/\s+/);
            if (colParts.length < 2)
                continue;
            const rawColName = colParts[0].replace(/"/g, "");
            // キーワード（CONSTRAINT等）で始まる行はスキップ
            if (/^(?:CONSTRAINT|UNIQUE|CHECK|PRIMARY|FOREIGN)/i.test(rawColName))
                continue;
            const colName = rawColName.toLowerCase();
            // データ型の抽出 (カッコを含む場合を考慮, 例: VARCHAR2(10) や NUMBER(10,2))
            const typeMatch = trimmedLine.match(new RegExp(rawColName + '\\s+([a-zA-Z0-9_]+(?:\\s*\\([^)]+\\))?)', 'i'));
            const originalType = typeMatch ? typeMatch[1].trim() : colParts[1];
            const restOfLine = trimmedLine.substring(trimmedLine.toUpperCase().indexOf(originalType.toUpperCase()) + originalType.length);
            const isNull = !/NOT\s+NULL/i.test(restOfLine);
            const isPk = /PRIMARY\s+KEY/i.test(restOfLine);
            const refMatch = restOfLine.match(/REFERENCES\s+(?:[a-zA-Z0-9_"]+\.)?([a-zA-Z0-9_"]+)\s*\(\s*([a-zA-Z0-9_"]+)\s*\)/i);
            const foreignKeyTo = refMatch ? refMatch[1].replace(/"/g, "").toLowerCase() : undefined;
            const foreignKeyColumn = refMatch ? refMatch[2].replace(/"/g, "").toLowerCase() : undefined;
            columns.push({
                name: colName,
                original_type: originalType,
                rails_type: "", // 後段のコンバータで設定
                postgres_type: "", // 後段のコンバータで設定
                null: isNull,
                primary_key: isPk,
                foreign_key_to: foreignKeyTo,
                foreign_key_column: foreignKeyColumn
            });
        }
        tables.set(tableName, {
            table_name: tableName,
            columns
        });
    }
    splitColumnLines(body) {
        const lines = [];
        let current = "";
        let parenDepth = 0;
        for (let i = 0; i < body.length; i++) {
            const char = body[i];
            if (char === "(")
                parenDepth++;
            if (char === ")")
                parenDepth--;
            if (char === "," && parenDepth === 0) {
                lines.push(current);
                current = "";
            }
            else {
                current += char;
            }
        }
        if (current.trim()) {
            lines.push(current);
        }
        return lines;
    }
    parseComment(stmt, tables) {
        // COMMENT ON TABLE table_name IS 'logical_name'
        // COMMENT ON COLUMN table_name.column_name IS 'logical_name'
        const tableCommentRegex = /^COMMENT\s+ON\s+TABLE\s+(?:[a-zA-Z0-9_"]+\.)?([a-zA-Z0-9_"]+)\s+IS\s+'([\s\S]*?)'/i;
        const colCommentRegex = /^COMMENT\s+ON\s+COLUMN\s+(?:[a-zA-Z0-9_"]+\.)?([a-zA-Z0-9_"]+)\.([a-zA-Z0-9_"]+)\s+IS\s+'([\s\S]*?)'/i;
        let match = stmt.match(tableCommentRegex);
        if (match) {
            const tableName = match[1].replace(/"/g, "").toLowerCase();
            const logicalName = match[2];
            const table = tables.get(tableName);
            if (table) {
                table.logical_name = logicalName;
            }
            return;
        }
        match = stmt.match(colCommentRegex);
        if (match) {
            const tableName = match[1].replace(/"/g, "").toLowerCase();
            const colName = match[2].replace(/"/g, "").toLowerCase();
            const logicalName = match[3];
            const table = tables.get(tableName);
            if (table) {
                const col = table.columns.find((c) => c.name === colName);
                if (col) {
                    col.logical_name = logicalName;
                }
            }
        }
    }
    parseAlterTable(stmt, tables) {
        // ALTER TABLE table_name ADD CONSTRAINT name PRIMARY KEY (cols)
        // ALTER TABLE table_name ADD CONSTRAINT name FOREIGN KEY (col) REFERENCES ref_table(ref_col)
        const tableNameMatch = stmt.match(/^ALTER\s+TABLE\s+(?:[a-zA-Z0-9_"]+\.)?([a-zA-Z0-9_"]+)/i);
        if (!tableNameMatch)
            return;
        const tableName = tableNameMatch[1].replace(/"/g, "").toLowerCase();
        const table = tables.get(tableName);
        if (!table)
            return;
        if (/PRIMARY\s+KEY/i.test(stmt)) {
            const pkMatch = stmt.match(/PRIMARY\s+KEY\s*\(([^)]+)\)/i);
            if (pkMatch) {
                const pkCols = pkMatch[1].split(",").map(c => c.trim().replace(/"/g, "").toLowerCase());
                for (const col of table.columns) {
                    if (pkCols.includes(col.name)) {
                        col.primary_key = true;
                    }
                }
            }
        }
        if (/FOREIGN\s+KEY/i.test(stmt)) {
            const fkMatch = stmt.match(/FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+([a-zA-Z0-9_"]+)\s*\(([^)]+)\)/i);
            if (fkMatch) {
                const fkCol = fkMatch[1].trim().replace(/"/g, "").toLowerCase();
                const refTable = fkMatch[2].trim().replace(/"/g, "").toLowerCase();
                const refCol = fkMatch[3].trim().replace(/"/g, "").toLowerCase();
                for (const col of table.columns) {
                    if (col.name === fkCol) {
                        col.foreign_key_to = refTable;
                        col.foreign_key_column = refCol;
                    }
                }
            }
        }
    }
}
exports.DDLParser = DDLParser;
