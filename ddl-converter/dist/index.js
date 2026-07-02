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
const child_process_1 = require("child_process");
const minimist_1 = __importDefault(require("minimist"));
const parser_1 = require("./parser");
const converter_1 = require("./converter");
const generator_1 = require("./generator");
const rails_post_processor_1 = require("./rails_post_processor");
const react_generator_1 = require("./react_generator");
function printUsage() {
    console.log("Usage: npm run dev -- -i <input_ddl_path> -o <output_json_path> [options]");
    console.log("Options:");
    console.log("  -i, --input        Path to the input DDL SQL file (Oracle/PostgreSQL)");
    console.log("  -o, --output       Path to save the generated middle schema JSON file");
    console.log("  --rails-path       Path to the Rails project root");
    console.log("  --react-path       Path to the React project root");
    console.log("  --mode             Generation mode: 'scaffold' or 'migration' (default: 'scaffold')");
    console.log("  --execute          Actually run commands and apply patches (default: print commands only)");
}
function main() {
    const argv = (0, minimist_1.default)(process.argv.slice(2), {
        alias: {
            i: "input",
            o: "output"
        },
        string: ["input", "output", "rails-path", "react-path", "mode"],
        boolean: ["execute"]
    });
    if (!argv.input || !argv.output) {
        printUsage();
        process.exit(1);
    }
    const inputPath = path.resolve(argv.input);
    const outputPath = path.resolve(argv.output);
    const mode = argv.mode || "scaffold";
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
        console.log(`Command: ${command}`);
        if (argv.execute) {
            if (argv["rails-path"]) {
                const railsRoot = path.resolve(argv["rails-path"]);
                console.log(`Executing in Rails root: ${railsRoot}...`);
                try {
                    // コマンドの実行 (Windows/UNIXでの互換性を持たせて実行)
                    const shellOption = process.platform === "win32" ? "cmd.exe" : "/bin/sh";
                    (0, child_process_1.execSync)(command, { cwd: railsRoot, stdio: "inherit", shell: shellOption });
                    if (mode === "scaffold") {
                        // 後処理パッチの適用
                        console.log("Applying Rails post-processing patches...");
                        const postProcessor = new rails_post_processor_1.RailsPostProcessor(railsRoot);
                        postProcessor.processTable(table);
                    }
                }
                catch (err) {
                    console.error(`Error executing Rails command: ${err.message}`);
                }
            }
            if (argv["react-path"] && mode === "scaffold") {
                const reactRoot = path.resolve(argv["react-path"]);
                console.log(`Generating React files in: ${reactRoot}...`);
                try {
                    const reactGenerator = new react_generator_1.ReactGenerator(reactRoot);
                    reactGenerator.generate(table);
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
    console.log("\n==================================================");
}
main();
