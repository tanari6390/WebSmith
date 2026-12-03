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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const minimist_1 = __importDefault(require("minimist"));
const parser_1 = require("./parser");
const converter_1 = require("./converter");
const generator_1 = require("./generator");
const rails_post_processor_1 = require("./rails_post_processor");
const react_generator_1 = require("./react_generator");
const route_registrar_1 = require("./route_registrar");
function printUsage() {
    console.log("Usage: npm run dev -- -i <input_ddl_path> -o <output_json_path> [options]");
    console.log("Options:");
    console.log("  -i, --input        Path to the input DDL SQL file (Oracle/PostgreSQL)");
    console.log("  -o, --output       Path to save the generated middle schema JSON file");
    console.log("  --rails-path       Path to the Rails project root");
    console.log("  --react-path       Path to the React project root");
    console.log("  --mode             Generation mode: 'scaffold' or 'migration' (default: 'scaffold')");
    console.log("  --kind             Generation kind: 'crud' or 'readonly' (default: 'crud')");
    console.log("  --execute          Actually run commands and apply patches (default: print commands only)");
}
function main() {
    const argv = (0, minimist_1.default)(process.argv.slice(2), {
        alias: {
            i: "input",
            o: "output"
        },
        string: ["input", "output", "rails-path", "react-path", "mode", "kind"],
        boolean: ["execute"]
    });
    if (!argv.input || !argv.output) {
        printUsage();
        process.exit(1);
    }
    const inputPath = path.resolve(argv.input);
    const outputPath = path.resolve(argv.output);
    const mode = argv.mode || "scaffold";
    const kind = (argv.kind || "crud");
    if (kind !== "crud" && kind !== "readonly") {
        console.error(`Error: --kind must be 'crud' or 'readonly' (got: ${argv.kind})`);
        process.exit(1);
    }
    if (!fs.existsSync(inputPath)) {
        console.error(`Error: Input file not found at ${inputPath}`);
        process.exit(1);
    }
    console.log(`Reading DDL file: ${inputPath}...`);
    const sql = fs.readFileSync(inputPath, "utf-8");
    // 1. パース
    console.log("Parsing DDL...");
    const parser = new parser_1.DDLParser(sql);
    const rawTables = parser.parse();
    console.log(`Parsed ${rawTables.length} tables.`);
    // 2. スキーマ変換
    console.log("Converting schema constraints and types to Rails/PostgreSQL standard...");
    const converter = new converter_1.SchemaConverter();
    const convertedTables = converter.convert(rawTables);
    // 3. 中間 JSON の保存
    console.log(`Saving middle schema JSON to: ${outputPath}...`);
    const generator = new generator_1.CodeGenerator();
    const outputDir = path.dirname(outputPath);
    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
    }
    generator.saveSchemaJson(convertedTables, outputPath);
    // 4. コード生成とパッチ適用
    console.log("\n==================================================");
    console.log("Execution and Command Output:");
    console.log("==================================================");
    // 対象プロジェクトのRailsコンテナで実行すべきコマンド一覧
    // (外部のオーケストレーションスクリプトが安全に読み取れるよう、標準出力とは別にファイルへ書き出す)
    const railsCommands = [];
    for (const table of convertedTables) {
        console.log(`\n# Table: ${table.table_name} (${table.logical_name || "No comment"})`);
        // コマンド生成
        let command = "";
        if (mode === "scaffold") {
            command = generator.generateRailsScaffold(table);
        }
        else {
            // migration の場合
            const modelName = generator.toModelName(table.table_name);
            command = `bundle exec rails generate migration Create${modelName}s`; // 簡易生成
        }
        railsCommands.push(command);
        console.log(`Rails Command (run this inside the target project's own Rails container, e.g.:`);
        console.log(`  docker compose exec back bash -c "${command}"`);
        console.log(`):`);
        console.log(`  ${command}`);
        if (argv.execute) {
            if (argv["rails-path"]) {
                const railsRoot = path.resolve(argv["rails-path"]);
                if (mode === "scaffold") {
                    // ddl-converter コンテナには Ruby/bundle が無い前提。
                    // scaffold コマンド自体は対象プロジェクトの Rails コンテナで実行済みであることを期待し、
                    // ここでは生成済みファイル（モデル/マイグレーション）へのパッチ適用のみを行う。
                    console.log(`Applying Rails post-processing patches (if scaffold files exist in ${railsRoot})...`);
                    try {
                        const postProcessor = new rails_post_processor_1.RailsPostProcessor(railsRoot);
                        postProcessor.processTable(table, kind);
                    }
                    catch (err) {
                        console.error(`Error applying Rails post-processing patches: ${err.message}`);
                    }
                }
            }
            if (argv["react-path"] && mode === "scaffold") {
                const reactRoot = path.resolve(argv["react-path"]);
                console.log(`Generating React files in: ${reactRoot}...`);
                try {
                    const reactGenerator = new react_generator_1.ReactGenerator(reactRoot);
                    reactGenerator.generate(table, kind);
                    // 生成した画面を registry.ts / App.tsx へ自動登録し、実際に URL からアクセス可能にする
                    console.log(`Registering route for ${table.table_name} in registry.ts / App.tsx...`);
                    const routeRegistrar = new route_registrar_1.RouteRegistrar(reactRoot);
                    routeRegistrar.registerRoute(table);
                }
                catch (err) {
                    console.error(`Error generating React files: ${err.message}`);
                }
            }
        }
        else {
            console.log("(Dry-run: Run with --execute and specify --rails-path/--react-path to generate files)");
        }
    }
    // Railsコマンド一覧をファイルへ出力 (outputPath と同じディレクトリ・同じベース名で .rails-commands.txt)
    const railsCommandsPath = path.join(outputDir, path.basename(outputPath, path.extname(outputPath)) + ".rails-commands.txt");
    fs.writeFileSync(railsCommandsPath, railsCommands.join("\n") + "\n", "utf-8");
    console.log(`\nRails commands written to: ${railsCommandsPath}`);
    console.log("\n==================================================");
}
main();
