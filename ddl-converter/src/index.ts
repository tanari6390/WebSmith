import * as fs from "fs";
import * as path from "path";
import minimist from "minimist";
import { DDLParser } from "./parser";
import { SchemaConverter } from "./converter";
import { CodeGenerator } from "./generator";
import { RailsPostProcessor } from "./rails_post_processor";
import { ReactGenerator } from "./react_generator";
import { RouteRegistrar } from "./route_registrar";
import { GenerationKind } from "./types";
import { loadDefinitionFile, applyDefinitions } from "./definition_loader";

function printUsage() {
  console.log("Usage: npm run dev -- -i <input_ddl_path> -o <output_json_path> [options]");
  console.log("Options:");
  console.log("  -i, --input        Path to the input DDL SQL file (Oracle/PostgreSQL)");
  console.log("  -o, --output       Path to save the generated middle schema JSON file");
  console.log("  --rails-path       Path to the Rails project root");
  console.log("  --react-path       Path to the React project root");
  console.log("  --mode             Generation mode: 'scaffold' or 'migration' (default: 'scaffold')");
  console.log("  --kind             Generation kind: 'crud', 'readonly' or 'report' (default: 'crud')");
  console.log("  --definition       Path to a definition YAML file (per-table kind, label overrides, enums)");
  console.log("  --execute          Actually run commands and apply patches (default: print commands only)");
}

function main() {
  const argv = minimist(process.argv.slice(2), {
    alias: {
      i: "input",
      o: "output"
    },
    string: ["input", "output", "rails-path", "react-path", "mode", "kind", "definition"],
    boolean: ["execute"]
  });

  if (!argv.input || !argv.output) {
    printUsage();
    process.exit(1);
  }

  const inputPath = path.resolve(argv.input);
  const outputPath = path.resolve(argv.output);
  const mode = argv.mode || "scaffold";
  const kind = (argv.kind || "crud") as GenerationKind;
  if (kind !== "crud" && kind !== "readonly" && kind !== "report") {
    console.error(`Error: --kind must be 'crud', 'readonly' or 'report' (got: ${argv.kind})`);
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
  const parser = new DDLParser(sql);
  const rawTables = parser.parse();
  console.log(`Parsed ${rawTables.length} tables.`);

  // 2. スキーマ変換
  console.log("Converting schema constraints and types to Rails/PostgreSQL standard...");
  const converter = new SchemaConverter();
  const convertedTables = converter.convert(rawTables);

  // 2.5 定義ファイルの反映（テーブル単位の kind・ラベル上書き・enum）
  let effectiveKinds = new Map<string, GenerationKind>(
    convertedTables.map((t) => [t.table_name, kind])
  );
  if (argv.definition) {
    console.log(`Loading definition file: ${argv.definition}...`);
    const definition = loadDefinitionFile(path.resolve(argv.definition));
    effectiveKinds = applyDefinitions(convertedTables, definition, kind);
  }

  // 3. 中間 JSON の保存
  console.log(`Saving middle schema JSON to: ${outputPath}...`);
  const generator = new CodeGenerator();
  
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
  const railsCommands: string[] = [];

  for (const table of convertedTables) {
    console.log(`\n# Table: ${table.table_name} (${table.logical_name || "No comment"})`);
    
    // コマンド生成
    let command = "";
    if (mode === "scaffold" && effectiveKinds.get(table.table_name) === "report") {
      // 帳票はコントローラー一式が不要なため、モデルのみの生成にする
      // （帳票コントローラーとサービスは後処理で専用のものを生成する）
      command = generator.generateModelOnly(table);
    } else if (mode === "scaffold") {
      command = generator.generateRailsScaffold(table);
    } else {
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
            const postProcessor = new RailsPostProcessor(railsRoot);
            postProcessor.processTable(table, effectiveKinds.get(table.table_name) ?? kind);
          } catch (err: any) {
            console.error(`Error applying Rails post-processing patches: ${err.message}`);
          }
        }
      }

      if (argv["react-path"] && mode === "scaffold") {
        const reactRoot = path.resolve(argv["react-path"]);
        console.log(`Generating React files in: ${reactRoot}...`);
        try {
          const reactGenerator = new ReactGenerator(reactRoot);
          reactGenerator.generate(table, effectiveKinds.get(table.table_name) ?? kind);

          // 生成した画面を registry.ts / App.tsx へ自動登録し、実際に URL からアクセス可能にする
          console.log(`Registering route for ${table.table_name} in registry.ts / App.tsx...`);
          const routeRegistrar = new RouteRegistrar(reactRoot);
          routeRegistrar.registerRoute(table);
        } catch (err: any) {
          console.error(`Error generating React files: ${err.message}`);
        }
      }
    } else {
      console.log("(Dry-run: Run with --execute and specify --rails-path/--react-path to generate files)");
    }
  }

  // Railsコマンド一覧をファイルへ出力 (outputPath と同じディレクトリ・同じベース名で .rails-commands.txt)
  const railsCommandsPath = path.join(
    outputDir,
    path.basename(outputPath, path.extname(outputPath)) + ".rails-commands.txt"
  );
  fs.writeFileSync(railsCommandsPath, railsCommands.join("\n") + "\n", "utf-8");
  console.log(`\nRails commands written to: ${railsCommandsPath}`);

  console.log("\n==================================================");
}

main();
