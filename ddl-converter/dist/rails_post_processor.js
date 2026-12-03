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
const rails_i18n_generator_1 = require("./rails_i18n_generator");
const rails_test_generator_1 = require("./rails_test_generator");
class RailsPostProcessor {
    railsPath;
    generator;
    constructor(railsPath) {
        this.railsPath = path.resolve(railsPath);
        this.generator = new generator_1.CodeGenerator();
    }
    // Railsプロジェクトに対してScaffoldを実行し、後処理パッチを適用する
    processTable(table, kind = "crud") {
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
        // 2.5 照会専用の場合は、名前空間化の前にコントローラーから更新系アクションを取り除く
        if (kind === "readonly") {
            this.stripWriteActions(table);
        }
        // 3. コントローラーを Api::V1 名前空間へ移動
        this.namespaceController(table);
        // 4. routes.rb を Api::V1 名前空間内のルーティングへ修正
        this.patchRoutes(table, kind);
        // 5. i18n ロケールファイルの生成（DDL の論理名から）
        const i18nGenerator = new rails_i18n_generator_1.RailsI18nGenerator(this.railsPath);
        i18nGenerator.processTable(table);
        // 6. テストの生成（factory と、バリデーションに対応する model spec）
        const testGenerator = new rails_test_generator_1.RailsTestGenerator(this.railsPath);
        testGenerator.processTable(table, kind);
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
        const originalPkCols = table.columns.filter(col => col.original_primary_key).map(col => col.name);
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
            // 元の主キーに対する一意性制約の反映（複合・単一対応）
            if (col.original_primary_key) {
                if (originalPkCols.length === 1) {
                    rules.push("uniqueness: true");
                }
                else if (originalPkCols.length > 1 && originalPkCols[0] === col.name) {
                    const scopeCols = originalPkCols.slice(1).map(c => `:${c}`).join(", ");
                    rules.push(`uniqueness: { scope: [${scopeCols}] }`);
                }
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
        // 元の主キーへのユニークインデックス追加（複合・単一対応）
        const originalPkCols = table.columns.filter(col => col.original_primary_key).map(col => col.name);
        if (originalPkCols.length === 1) {
            indexAndFkCode += `    add_index :${table.table_name}, :${originalPkCols[0]}, unique: true\n`;
        }
        else if (originalPkCols.length > 1) {
            const colList = originalPkCols.map(c => `:${c}`).join(", ");
            indexAndFkCode += `    add_index :${table.table_name}, [${colList}], unique: true\n`;
        }
        for (const col of table.columns) {
            if (col.foreign_key_to) {
                // 外部キーへのインデックス追加 (非ユニーク)
                indexAndFkCode += `    add_index :${table.table_name}, :${col.name}\n`;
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
    // 照会専用（readonly）: scaffold が生成したコントローラーから
    // 更新系アクション（create / update / destroy）とパラメータメソッドを取り除き、
    // before_action の対象を show のみに絞る。
    // 名前空間化の前の素のコントローラーを対象とするが、再実行時など
    // 既に名前空間化済みのファイルしかない場合はそちらを対象にする。
    stripWriteActions(table) {
        const routeName = this.generator.toRouteName(table.table_name);
        const controllerFileName = `${routeName}_controller.rb`;
        const srcPath = path.join(this.railsPath, "app", "controllers", controllerFileName);
        const destPath = path.join(this.railsPath, "app", "controllers", "api", "v1", controllerFileName);
        const targetPath = fs.existsSync(srcPath) ? srcPath : destPath;
        if (!fs.existsSync(targetPath)) {
            console.warn(`Controller file not found for readonly stripping: ${srcPath}`);
            return;
        }
        const modelName = this.generator.toModelName(table.table_name);
        const snakeModelName = this.toSnakeCase(modelName);
        const content = fs.readFileSync(targetPath, "utf-8");
        if (!/def create/.test(content) && !/def update/.test(content) && !/def destroy/.test(content)) {
            console.log(`Controller already readonly. Skipping: ${targetPath}`);
            return;
        }
        const removeMethods = new Set(["create", "update", "destroy", `${snakeModelName}_params`]);
        const lines = content.split("\n");
        const kept = [];
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            const defMatch = line.match(/^(\s*)def\s+([a-z_0-9]+)\b/);
            if (defMatch && removeMethods.has(defMatch[2])) {
                const indent = defMatch[1];
                // 直前に連続するコメント行（# POST /... 等）も一緒に取り除く
                while (kept.length > 0 && new RegExp(`^${indent}#`).test(kept[kept.length - 1])) {
                    kept.pop();
                }
                // 対応する end まで読み飛ばす
                i++;
                while (i < lines.length && lines[i] !== `${indent}end`) {
                    i++;
                }
                continue;
            }
            kept.push(line);
        }
        let stripped = kept.join("\n");
        // before_action の対象を show のみに絞る
        stripped = stripped.replace(new RegExp(`(before_action\\s+:set_${snakeModelName},\\s+only:\\s*)(%i\\[[^\\]]*\\]|\\[[^\\]]*\\])`), "$1%i[ show ]");
        fs.writeFileSync(targetPath, stripped, "utf-8");
        console.log(`Stripped write actions for readonly: ${targetPath}`);
    }
    // rails generate scaffold で生成された素のコントローラー（app/controllers/xxx_controller.rb）を
    // このプロジェクトの規約に合わせて Api::V1 名前空間へ移動する（既存の他APIコントローラーと同じ構成にする）
    namespaceController(table) {
        const routeName = this.generator.toRouteName(table.table_name);
        const controllerFileName = `${routeName}_controller.rb`;
        const srcPath = path.join(this.railsPath, "app", "controllers", controllerFileName);
        const destDir = path.join(this.railsPath, "app", "controllers", "api", "v1");
        const destPath = path.join(destDir, controllerFileName);
        if (fs.existsSync(destPath)) {
            console.log(`Controller already namespaced. Skipping: ${destPath}`);
            return;
        }
        if (!fs.existsSync(srcPath)) {
            console.warn(`Controller file not found: ${srcPath}`);
            return;
        }
        const modelName = this.generator.toModelName(table.table_name);
        const controllerClassName = `${this.generator.toPascalCase(routeName)}Controller`;
        let content = fs.readFileSync(srcPath, "utf-8");
        const classDefLine = `class ${controllerClassName} < ApplicationController`;
        if (!content.includes(classDefLine)) {
            console.warn(`Could not find controller class definition: ${classDefLine}. Skipping namespacing.`);
            return;
        }
        // location: @tokuim -> location: [:api, :v1, @tokuim]
        const snakeModelName = this.toSnakeCase(modelName);
        const patchedContent = content.replace(new RegExp(`location:\\s+@${snakeModelName}\\b`, "g"), `location: [:api, :v1, @${snakeModelName}]`);
        // クラス本体を4スペース分インデントし、Api::V1 モジュールでラップする
        const indented = patchedContent
            .split("\n")
            .map((line) => (line.length > 0 ? `    ${line}` : line))
            .join("\n");
        const namespacedContent = `module Api\n  module V1\n${indented}  end\nend\n`;
        if (!fs.existsSync(destDir)) {
            fs.mkdirSync(destDir, { recursive: true });
        }
        fs.writeFileSync(destPath, namespacedContent, "utf-8");
        fs.unlinkSync(srcPath);
        console.log(`Namespaced controller for ${modelName} into: ${destPath}`);
    }
    // config/routes.rb: scaffold が追記したトップレベルの resources 定義を
    // Api::V1 名前空間内のルーティングへ移動する
    patchRoutes(table, kind = "crud") {
        const routesPath = path.join(this.railsPath, "config", "routes.rb");
        if (!fs.existsSync(routesPath)) {
            console.warn(`routes.rb not found: ${routesPath}`);
            return;
        }
        const routeName = this.generator.toRouteName(table.table_name);
        let content = fs.readFileSync(routesPath, "utf-8");
        // トップレベルに scaffold が追記した "  resources :xxx" 行を除去
        const topLevelPattern = new RegExp(`^  resources :${routeName}\\n`, "m");
        const hadTopLevel = topLevelPattern.test(content);
        if (hadTopLevel) {
            content = content.replace(topLevelPattern, "");
        }
        // トップレベル行を除去した後もなお "resources :xxx" が残っていれば、
        // 既に namespace :v1 内へ移設済みとみなす（冪等性の確保）
        if (new RegExp(`resources :${routeName}\\b`).test(content)) {
            console.log(`routes.rb already has resources :${routeName} under namespace :v1. Skipping.`);
            if (hadTopLevel) {
                fs.writeFileSync(routesPath, content, "utf-8");
                console.log(`Removed duplicate top-level route for ${routeName} in routes.rb.`);
            }
            return;
        }
        const v1NamespaceMatch = content.match(/namespace :v1 do\n/);
        if (!v1NamespaceMatch) {
            console.warn("Could not find 'namespace :v1 do' block in routes.rb. Route not moved.");
            if (hadTopLevel) {
                fs.writeFileSync(routesPath, content, "utf-8");
            }
            return;
        }
        const insertPos = v1NamespaceMatch.index + v1NamespaceMatch[0].length;
        const resourcesLine = kind === "readonly"
            ? `      resources :${routeName}, only: [:index, :show]\n\n`
            : `      resources :${routeName}\n\n`;
        content = content.slice(0, insertPos) + resourcesLine + content.slice(insertPos);
        fs.writeFileSync(routesPath, content, "utf-8");
        console.log(`Moved route for ${routeName} into namespace :v1 in routes.rb.`);
    }
}
exports.RailsPostProcessor = RailsPostProcessor;
