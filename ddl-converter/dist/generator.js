"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.CodeGenerator = void 0;
const fs = __importStar(require("fs"));
class CodeGenerator {
    // テーブル名からモデル名（単数形キャメルケース）を生成
    // 例: m_users ➔ MUser, t_orders ➔ TOrder
    toModelName(tableName) {
        const parts = tableName.split("_");
        const camelParts = parts.map((part) => {
            // 簡易単数形化
            let word = part;
            if (word.endsWith("ies")) {
                word = word.substring(0, word.length - 3) + "y";
            }
            else if (word.endsWith("s") && !word.endsWith("ss") && word !== "status") {
                word = word.substring(0, word.length - 1);
            }
            return word.charAt(0).toUpperCase() + word.slice(1);
        });
        return camelParts.join("");
    }
    // CamelCase文字列をsnake_caseへ変換する
    toSnakeCase(str) {
        return str
            .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
            .replace(/([a-z\d])([A-Z])/g, "$1_$2")
            .toLowerCase();
    }
    // 単語を英語の簡易ルールで複数形化する（Railsのデフォルト Inflector 規則相当）
    pluralizeWord(word) {
        if (/(s|ss|sh|ch|x|z)$/i.test(word))
            return word + "es";
        if (/[^aeiou]y$/i.test(word))
            return word.slice(0, -1) + "ies";
        return word + "s";
    }
    // snake_case文字列を単数/複数を変えずにそのままPascalCaseへ変換する
    // 例: tokuims ➔ Tokuims, m_users ➔ MUsers
    toPascalCase(snakeStr) {
        return snakeStr
            .split("_")
            .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
            .join("");
    }
    // テーブル名から Rails のルーティング/コントローラー名（複数形snake_case）を生成する
    // 例: tokuim ➔ tokuims, m_users ➔ m_users (Railsの scaffold Tokuim -> tokuims と一致させるため)
    toRouteName(tableName) {
        const modelName = this.toModelName(tableName);
        const snake = this.toSnakeCase(modelName);
        const parts = snake.split("_");
        const last = parts.pop();
        parts.push(this.pluralizeWord(last));
        return parts.join("_");
    }
    // RailsのScaffoldコマンドを組み立てる
    generateRailsScaffold(table) {
        const modelName = this.toModelName(table.table_name);
        const args = [];
        for (const col of table.columns) {
            // id カラムは Rails が自動生成するので Scaffold パラメータからは除外する
            if (col.name === "id")
                continue;
            let typeStr = col.rails_type;
            // decimal の精度指定がある場合の処理
            // Rails の scaffold ジェネレータは decimal{precision,scale} の2引数形式のみを受け付けるため、
            // scale が未指定の場合は 0 を補って必ず2引数形式にする
            if (col.rails_type === "decimal" && col.precision !== undefined) {
                const scale = col.scale !== undefined ? col.scale : 0;
                typeStr = `decimal{${col.precision},${scale}}`;
            }
            // limit (string) がある場合の処理
            if (col.rails_type === "string" && col.limit !== undefined) {
                typeStr = `string{${col.limit}}`;
            }
            args.push(`${col.name}:${typeStr}`);
        }
        // API用オプションを付与
        // マイグレーションファイルは rails_post_processor で主キー/外部キー等のパッチを当てる対象なので、
        // --no-migration は付けずに生成させる（生成後 db:migrate で実テーブルも作成される）
        return `bundle exec rails generate scaffold ${modelName} ${args.join(" ")} --api`;
    }
    // PostgreSQL用のマイグレーションファイルを補正するための情報を出力
    // 元の主キーのユニーク制約や外部キーをマイグレーションに反映するためのコード片を生成する
    generateMigrationPatch(table) {
        const originalPks = [];
        const foreignKeys = [];
        // 元のDDL定義からユニークキーや外部キーを再走査
        // このパッチ情報は、Rails Scaffoldが作成したマイグレーションファイルに手動、またはAIが挿入するために利用する
        for (const col of table.columns) {
            // 元の主キー判定（本ツールのConverterでprimary_key=falseにされているが、元のDDL情報からPKだったものを追跡）
            // 簡易的に名前が 'id' 以外で、ユニーク制約を貼るべき元のPKカラム
            // 実際はConverterでメタデータを入れるべきだが、ここでは簡易的にカラム定義から推測
            if (col.name.endsWith("_cd") || col.name.endsWith("_id")) {
                // 例: user_cd などのコード系カラム
                // DDLパーサでPK判定されていたものをインデックス追加対象にする
            }
        }
        return ""; // 必要に応じて詳細化
    }
    // 中間 Schema JSON の保存
    saveSchemaJson(tables, outputPath) {
        const jsonStr = JSON.stringify(tables, null, 2);
        fs.writeFileSync(outputPath, jsonStr, "utf-8");
    }
}
exports.CodeGenerator = CodeGenerator;
