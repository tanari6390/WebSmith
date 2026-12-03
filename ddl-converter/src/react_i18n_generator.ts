import * as fs from "fs";
import * as path from "path";
import { TableInfo, GenerationKind } from "./types";
import { CodeGenerator } from "./generator";

// React 側の i18n ロケール資源ファイル（react-i18next 用 JSON）を生成する。
//
// 生成先: src/locales/<lng>/<ns>.json （lng: ja / en, ns: forms / pages / common）
// 生成されるコンポーネントが参照するキーは次のとおり:
//   forms.fields.<列名>            … DDL の論理名（ja）/ 物理名（en）
//   pages.resources.<モデル>       … テーブルの論理名（ja）/ モデル名（en）
//   pages.titles.management        … "{{item}}管理" のテンプレート
//   common.*                       … アクション名・ラベル等の共通文言
//
// 既存ファイルがある場合は「不足キーの追加のみ」を行い、既存の値は
// 一切上書きしない（翻訳や文言を人が調整している前提）。
// fields のキーは列名そのもののため、別テーブルに同名列があって
// 論理名が異なる場合は既存値を優先し、警告を出す。
export class ReactI18nGenerator {
  private reactPath: string;
  private generator: CodeGenerator;

  constructor(reactPath: string) {
    this.reactPath = path.resolve(reactPath);
    this.generator = new CodeGenerator();
  }

  public processTable(table: TableInfo, kind: GenerationKind = "crud") {
    const modelName = this.generator.toModelName(table.table_name);
    const modelKey = this.generator.toSnakeCase(modelName);

    const jaFields: Record<string, string> = {};
    const enFields: Record<string, string> = {};
    for (const col of table.columns) {
      jaFields[col.name] = col.logical_name || col.name;
      enFields[col.name] = col.name;
    }

    if (kind !== "report") {
      this.mergeLocaleFile("ja", "forms", { fields: jaFields });
      this.mergeLocaleFile("en", "forms", { fields: enFields });
    }

    this.mergeLocaleFile("ja", "pages", {
      resources: { [modelKey]: table.logical_name || modelName },
      titles: { management: "{{item}}管理" },
    });
    this.mergeLocaleFile("en", "pages", {
      resources: { [modelKey]: modelName },
      titles: { management: "{{item}} Management" },
    });

    if (kind === "report") {
      this.mergeLocaleFile("ja", "common", { actions: { download: "ダウンロード" } });
      this.mergeLocaleFile("en", "common", { actions: { download: "Download" } });
      return;
    }

    const jaCommon: Record<string, Record<string, string>> = {
      labels: { noData: "データがありません" },
      status: { loading: "読み込み中..." },
    };
    const enCommon: Record<string, Record<string, string>> = {
      labels: { noData: "No data" },
      status: { loading: "Loading..." },
    };
    if (kind === "crud") {
      jaCommon.actions = {
        create: "新規作成",
        edit: "編集",
        delete: "削除",
        save: "保存",
        cancel: "キャンセル",
        registerShort: "新規登録",
      };
      jaCommon.labels.action = "アクション";
      jaCommon.confirmations = { deleteData: "本当に削除しますか？" };
      enCommon.actions = {
        create: "Create",
        edit: "Edit",
        delete: "Delete",
        save: "Save",
        cancel: "Cancel",
        registerShort: "Register",
      };
      enCommon.labels.action = "Action";
      enCommon.confirmations = { deleteData: "Are you sure you want to delete this?" };
    }
    this.mergeLocaleFile("ja", "common", jaCommon);
    this.mergeLocaleFile("en", "common", enCommon);
  }

  private mergeLocaleFile(
    lng: string,
    ns: string,
    additions: Record<string, Record<string, string>>
  ) {
    const dir = path.join(this.reactPath, "src", "locales", lng);
    const filePath = path.join(dir, `${ns}.json`);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    let existing: Record<string, any> = {};
    if (fs.existsSync(filePath)) {
      try {
        existing = JSON.parse(fs.readFileSync(filePath, "utf-8"));
      } catch (err: any) {
        console.warn(`Locale file is not valid JSON. Skipping: ${filePath} (${err.message})`);
        return;
      }
    }

    let changed = false;
    for (const [section, entries] of Object.entries(additions)) {
      if (typeof existing[section] !== "object" || existing[section] === null) {
        existing[section] = {};
      }
      for (const [key, value] of Object.entries(entries)) {
        if (!(key in existing[section])) {
          existing[section][key] = value;
          changed = true;
        } else if (existing[section][key] !== value) {
          console.warn(
            `Locale key kept as-is (already defined): ${lng}/${ns}.${section}.${key} = ${JSON.stringify(existing[section][key])} (generated: ${JSON.stringify(value)})`
          );
        }
      }
    }

    if (changed || !fs.existsSync(filePath)) {
      fs.writeFileSync(filePath, JSON.stringify(existing, null, 2) + "\n", "utf-8");
      console.log(`Updated React locale file: ${filePath}`);
    } else {
      console.log(`React locale file up to date. Skipping: ${filePath}`);
    }
  }
}
