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
exports.RailsPostProcessor = void 0;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const generator_1 = require("./generator");
class RailsPostProcessor {
    railsPath;
    generator;
    constructor(railsPath) {
        this.railsPath = path.resolve(railsPath);
        this.generator = new generator_1.CodeGenerator();
    }
    // Railsプロジェクトに対してScaffoldを実行し、後処理パッチを適用する
    processTable(table) {
        const modelName = this.generator.toModelName(table.table_name);
        const modelFileName = this.toSnakeCase(modelName) + ".rb";
        const modelFilePath = path.join(this.railsPath, "app", "models", modelFileName);
        // 1. モデルファイルの補正
        if (fs.existsSync(modelFilePath)) {
            console.log(`Processing model file: ${modelFilePath}`);
            this.patchModel(modelFilePath, table);
        }
        else {
            console.warn(`Model file not found: ${modelFilePath}`);
        }
        // 2. マイグレーションファイルの補正
        this.patchMigration(table);
    }
    toSnakeCase(str) {
        return str
            .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
            .replace(/([a-z\d])([A-Z])/g, "$1_$2")
            .toLowerCase();
    }
    patchModel(filePath, table) {
        let content = fs.readFileSync(filePath, "utf-8");
        // 重複適用を防ぐチェック
        if (content.includes("self.table_name =")) {
            console.log("Model already patched. Skipping.");
            return;
        }
        const modelName = this.generator.toModelName(table.table_name);
        const classDefLine = `class ${modelName} < ApplicationRecord`;
        const index = content.indexOf(classDefLine);
        if (index === -1) {
            console.warn(`Could not find class definition: ${classDefLine}`);
            return;
        }
        // パッチ内容の組み立て
        let patch = `\n  self.table_name = "${table.table_name}"\n`;
        // バリデーションの追加
        const validations = [];
        for (const col of table.columns) {
            if (col.name === "id")
                continue;
            const rules = [];
            // NOT NULL制約の反映 (Boolean以外)
            if (!col.null && col.rails_type !== "boolean") {
                rules.push("presence: true");
            }
            // 文字数制限の反映
            if (col.rails_type === "string" && col.limit) {
                rules.push(`length: { maximum: ${col.limit} }`);
            }
            // 数値型制約の反映
            if (col.rails_type === "decimal") {
                rules.push(col.null ? "numericality: { allow_nil: true }" : "numericality: true");
            }
            if (rules.length > 0) {
                validations.push(`  validates :${col.name}, ${rules.join(", ")}`);
            }
        }
        if (validations.length > 0) {
            patch += `\n  # Validations\n${validations.join("\n")}\n`;
        }
        // アソシエーション（外部キー）の追加
        const associations = [];
        for (const col of table.columns) {
            if (col.foreign_key_to) {
                const refModelName = this.generator.toModelName(col.foreign_key_to);
                const associationName = col.name.replace(/_cd$|_id$/, "");
                associations.push(`  belongs_to :${associationName}, class_name: "${refModelName}", foreign_key: "${col.name}", optional: true`);
            }
        }
        if (associations.length > 0) {
            patch += `\n  # Associations\n${associations.join("\n")}\n`;
        }
        // クラス定義の直後にパッチを挿入
        const insertPos = index + classDefLine.length;
        const patchedContent = content.substring(0, insertPos) + patch + content.substring(insertPos);
        fs.writeFileSync(filePath, patchedContent, "utf-8");
        console.log(`Successfully patched model: ${modelName}`);
    }
    patchMigration(table) {
        // db/migrate 以下の該当するマイグレーションファイルを検索
        const migrateDir = path.join(this.railsPath, "db", "migrate");
        if (!fs.existsSync(migrateDir)) {
            console.warn("db/migrate directory not found.");
            return;
        }
        const modelName = this.generator.toModelName(table.table_name);
        const snakeModelName = this.toSnakeCase(modelName);
        const files = fs.readdirSync(migrateDir);
        // 例: 20260610123456_create_m_users.rb のようなファイルを特定
        const targetFile = files.find((f) => f.includes(`create_${snakeModelName}`) || f.includes(`create_${table.table_name}`));
        if (!targetFile) {
            console.warn(`Migration file for ${snakeModelName} not found.`);
            return;
        }
        const filePath = path.join(migrateDir, targetFile);
        let content = fs.readFileSync(filePath, "utf-8");
        if (content.includes("add_index") || content.includes("add_foreign_key")) {
            console.log("Migration already patched. Skipping.");
            return;
        }
        // 物理テーブル名が複数形化されている可能性があれば補正 (Railsが自動で複数形にして作成したテーブル名を元のレガシー物理名に修正)
        const railsDefaultTableName = snakeModelName.endsWith("s") ? snakeModelName : snakeModelName + "s";
        if (railsDefaultTableName !== table.table_name) {
            // create_table :m_users のように書き換える
            content = content.replace(new RegExp(`create_table :${railsDefaultTableName}`, "g"), `create_table :${table.table_name}`);
        }
        // インデックスと外部キーの定義を差し込む
        let indexAndFkCode = "";
        for (const col of table.columns) {
            // 元の主キー（_cdや_idなど）へのユニークインデックス追加
            if (col.name.endsWith("_cd") || col.name.endsWith("_id")) {
                // もし元々PKだった、あるいはユニークにすべきキーであれば
                // 簡易的に _cd や _id がついたカラムにインデックスを貼る
                indexAndFkCode += `    add_index :${table.table_name}, :${col.name}, unique: true\n`;
            }
            // 外部キー制約の追加
            if (col.foreign_key_to && col.foreign_key_column) {
                indexAndFkCode += `    add_foreign_key :${table.table_name}, :${col.foreign_key_to}, column: :${col.name}, primary_key: :${col.foreign_key_column}\n`;
            }
        }
        if (indexAndFkCode) {
            // change メソッドの end の手前にコードを差し込む
            const changeEndIndex = content.lastIndexOf("  end");
            if (changeEndIndex !== -1) {
                const patchedContent = content.substring(0, changeEndIndex) +
                    "\n" + indexAndFkCode +
                    content.substring(changeEndIndex);
                fs.writeFileSync(filePath, patchedContent, "utf-8");
                console.log(`Successfully patched migration: ${targetFile}`);
            }
        }
    }
}
exports.RailsPostProcessor = RailsPostProcessor;
