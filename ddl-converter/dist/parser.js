"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DDLParser = void 0;
const oracle_parser_1 = require("./oracle_parser");
const postgres_parser_1 = require("./postgres_parser");
class DDLParser {
    sql;
    constructor(sql) {
        this.sql = this.cleanSql(sql);
    }
    cleanSql(sql) {
        let cleaned = sql.replace(/\/\*[\s\S]*?\*\//g, ""); // Remove block comments
        cleaned = cleaned
            .split("\n")
            .map((line) => {
            // Remove '--' style comments
            const index = line.indexOf("--");
            const lineWithoutDashComment = index !== -1 ? line.substring(0, index) : line;
            // Remove Oracle REM style comments
            if (lineWithoutDashComment.trim().toUpperCase().startsWith("REM")) {
                return "";
            }
            return lineWithoutDashComment;
        })
            .join("\n");
        return cleaned;
    }
    parse() {
        const dialect = this.detectDialect();
        console.log(`Detected SQL Dialect: ${dialect}`);
        if (dialect === "oracle") {
            const parser = new oracle_parser_1.OracleParser();
            return parser.parse(this.sql);
        }
        else {
            const parser = new postgres_parser_1.PostgresParser();
            return parser.parse(this.sql);
        }
    }
    detectDialect() {
        const upper = this.sql.toUpperCase();
        if (upper.includes("VARCHAR2") ||
            upper.includes("NUMBER(") ||
            upper.includes("VARCHAR2(") ||
            upper.includes("PCTFREE") ||
            upper.includes("TABLESPACE INDX") ||
            upper.includes("USING INDEX")) {
            return "oracle";
        }
        return "postgresql";
    }
}
exports.DDLParser = DDLParser;
