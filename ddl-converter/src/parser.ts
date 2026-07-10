import { TableInfo } from "./types";
import { OracleParser } from "./oracle_parser";
import { PostgresParser } from "./postgres_parser";

export class DDLParser {
  private sql: string;

  constructor(sql: string) {
    this.sql = this.cleanSql(sql);
  }

  private cleanSql(sql: string): string {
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

  public parse(): TableInfo[] {
    const dialect = this.detectDialect();
    console.log(`Detected SQL Dialect: ${dialect}`);
    
    if (dialect === "oracle") {
      const parser = new OracleParser();
      return parser.parse(this.sql);
    } else {
      const parser = new PostgresParser();
      return parser.parse(this.sql);
    }
  }

  private detectDialect(): "oracle" | "postgresql" {
    const upper = this.sql.toUpperCase();
    if (
      upper.includes("VARCHAR2") ||
      upper.includes("NUMBER(") ||
      upper.includes("VARCHAR2(") ||
      upper.includes("PCTFREE") ||
      upper.includes("TABLESPACE INDX") ||
      upper.includes("USING INDEX")
    ) {
      return "oracle";
    }
    return "postgresql";
  }
}
