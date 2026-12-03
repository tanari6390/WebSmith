import * as fs from "fs";
import * as path from "path";
import { TableInfo, ColumnInfo, GenerationKind } from "./types";
import { CodeGenerator } from "./generator";
import { ReactI18nGenerator } from "./react_i18n_generator";

export interface ConverterConfig {
  components?: {
    Button?: { tagName: string; importPath: string; isDefaultExport?: boolean; variantPrimary?: string; variantSecondary?: string; variantDanger?: string };
    TextInput?: { tagName: string; importPath: string; isDefaultExport?: boolean };
    NumberInput?: { tagName: string; importPath: string; isDefaultExport?: boolean };
    BooleanInput?: { tagName: string; importPath: string; isDefaultExport?: boolean };
    TextAreaInput?: { tagName: string; importPath: string; isDefaultExport?: boolean };
  };
}

export class ReactGenerator {
  private reactPath: string;
  private generator: CodeGenerator;
  private config: ConverterConfig = {};

  constructor(reactPath: string) {
    this.reactPath = path.resolve(reactPath);
    this.generator = new CodeGenerator();
    this.config = this.loadConfig();
  }

  private loadConfig(): ConverterConfig {
    // 1. Check in converter directory
    const localConfigPath = path.resolve("ddl-converter-config.json");
    if (fs.existsSync(localConfigPath)) {
      try {
        console.log(`Loading local converter config from: ${localConfigPath}`);
        return JSON.parse(fs.readFileSync(localConfigPath, "utf-8"));
      } catch (err: any) {
        console.warn(`Error parsing config file: ${err.message}`);
      }
    }
    
    // 2. Check in react root directory
    const reactConfigPath = path.join(this.reactPath, "ddl-converter-config.json");
    if (fs.existsSync(reactConfigPath)) {
      try {
        console.log(`Loading react root converter config from: ${reactConfigPath}`);
        return JSON.parse(fs.readFileSync(reactConfigPath, "utf-8"));
      } catch (err: any) {
        console.warn(`Error parsing config file: ${err.message}`);
      }
    }

    return {};
  }

  public generate(table: TableInfo, kind: GenerationKind = "crud") {
    const modelName = this.generator.toModelName(table.table_name);

    // フォルダの作成 (例: src/pages/MUser/ 等)
    const outputDir = path.join(this.reactPath, "src", "pages", modelName);
    if (!fs.existsSync(outputDir)) {
      fs.mkdirSync(outputDir, { recursive: true });
    }

    // 1. 型定義の生成 (types.ts)
    const typesContent = this.buildTypesCode(table);
    fs.writeFileSync(path.join(outputDir, "types.ts"), typesContent, "utf-8");

    // 帳票はダウンロード画面のみ（Hook / Form / Table は生成しない）
    if (kind === "report") {
      const reportIndex = this.buildReportIndexCode(table);
      fs.writeFileSync(path.join(outputDir, "index.tsx"), reportIndex, "utf-8");

      const reportI18n = new ReactI18nGenerator(this.reactPath);
      reportI18n.processTable(table, kind);

      console.log(`Successfully generated React files for ${modelName} in: ${outputDir}`);
      return;
    }

    // 2. Hookの生成 (hooks/use[ModelName]Api.ts)
    const hookContent = kind === "readonly" ? this.buildReadonlyHookCode(table) : this.buildHookCode(table);
    const hookDir = path.join(outputDir, "hooks");
    if (!fs.existsSync(hookDir)) {
      fs.mkdirSync(hookDir, { recursive: true });
    }
    fs.writeFileSync(path.join(hookDir, `use${modelName}Api.ts`), hookContent, "utf-8");

    const compDir = path.join(outputDir, "components");
    if (!fs.existsSync(compDir)) {
      fs.mkdirSync(compDir, { recursive: true });
    }

    // 3. Formコンポーネントの生成 (components/[ModelName]Form.tsx)
    // 照会専用では編集フォームを生成しない
    if (kind !== "readonly") {
      const formContent = this.buildFormCode(table);
      fs.writeFileSync(path.join(compDir, `${modelName}Form.tsx`), formContent, "utf-8");
    }

    // 4. Tableコンポーネントの生成 (components/[ModelName]Table.tsx)
    const tableContent = this.buildTableCode(table, kind);
    fs.writeFileSync(path.join(compDir, `${modelName}Table.tsx`), tableContent, "utf-8");

    // 5. メイン画面の生成 (index.tsx)
    const indexContent = kind === "readonly" ? this.buildReadonlyIndexCode(table) : this.buildIndexCode(table);
    fs.writeFileSync(path.join(outputDir, "index.tsx"), indexContent, "utf-8");

    // 6. i18n ロケール資源ファイルの生成・追記（src/locales/<lng>/<ns>.json）
    const i18nGenerator = new ReactI18nGenerator(this.reactPath);
    i18nGenerator.processTable(table, kind);

    console.log(`Successfully generated React files for ${modelName} in: ${outputDir}`);
  }

  // Rails型からTypeScript型へのマッピング
  private toTsType(railsType: string): string {
    switch (railsType) {
      case "integer":
      case "decimal":
      case "float":
        return "number";
      case "boolean":
        return "boolean";
      case "date":
      case "datetime":
      case "text":
      case "string":
      default:
        return "string";
    }
  }

  // 型定義コードの生成 (types.ts)
  private buildTypesCode(table: TableInfo): string {
    const modelName = this.generator.toModelName(table.table_name);
    const editableColumns = table.columns.filter(
      (col) => col.name !== "id" && col.name !== "created_at" && col.name !== "updated_at"
    );

    const fieldLines = editableColumns
      .map((col) => {
        const optional = col.null ? "?" : "";
        return `  ${col.name}${optional}: ${this.toTsType(col.rails_type)};`;
      })
      .join("\n");

    return `/**
 * ${table.logical_name || modelName} エンティティの型定義
 * ddl-converter によりスキーマから自動生成
 */

export interface ${modelName} {
  id?: number;
${fieldLines}
  created_at?: string;
  updated_at?: string;
}

export type ${modelName}FormData = Omit<${modelName}, 'id' | 'created_at' | 'updated_at'>;
`;
  }

  // API Hookコードの生成
  private buildHookCode(table: TableInfo): string {
    const modelName = this.generator.toModelName(table.table_name);
    const apiPath = `/v1/${this.generator.toRouteName(table.table_name)}`;
    const singularParam = this.generator.toSnakeCase(modelName);

    return `import { useState, useEffect } from 'react';
import { AxiosError } from 'axios';
import apiClient from '../../../api/apiClient';
import type { ${modelName}, ${modelName}FormData } from '../types';

interface Use${modelName}ApiResult {
  dataList: ${modelName}[];
  isLoading: boolean;
  error: string | null;
  fetchData: () => Promise<void>;
  createData: (data: ${modelName}FormData) => Promise<void>;
  updateData: (id: number, data: ${modelName}FormData) => Promise<void>;
  deleteData: (id: number) => Promise<void>;
}

/**
 * ${table.logical_name || modelName} の CRUD API を扱うカスタム Hook
 * @returns データリストと各種操作関数
 */
export function use${modelName}Api(): Use${modelName}ApiResult {
  const [dataList, setDataList] = useState<${modelName}[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const extractErrorMessage = (err: unknown, fallback: string): string => {
    if (err instanceof AxiosError) {
      return (err.response?.data as { message?: string } | undefined)?.message || err.message || fallback;
    }
    return fallback;
  };

  const fetchData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await apiClient.get<${modelName}[]>('${apiPath}');
      setDataList(response.data || []);
    } catch (err) {
      setError(extractErrorMessage(err, 'データの取得に失敗しました'));
    } finally {
      setIsLoading(false);
    }
  };

  const createData = async (data: ${modelName}FormData) => {
    setIsLoading(true);
    setError(null);
    try {
      await apiClient.post('${apiPath}', { ${singularParam}: data });
      await fetchData();
    } catch (err) {
      setError(extractErrorMessage(err, 'データの登録に失敗しました'));
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const updateData = async (id: number, data: ${modelName}FormData) => {
    setIsLoading(true);
    setError(null);
    try {
      await apiClient.put(\`${apiPath}/\${id}\`, { ${singularParam}: data });
      await fetchData();
    } catch (err) {
      setError(extractErrorMessage(err, 'データの更新に失敗しました'));
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const deleteData = async (id: number) => {
    setIsLoading(true);
    setError(null);
    try {
      await apiClient.delete(\`${apiPath}/\${id}\`);
      await fetchData();
    } catch (err) {
      setError(extractErrorMessage(err, 'データの削除に失敗しました'));
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  return {
    dataList,
    isLoading,
    error,
    fetchData,
    createData,
    updateData,
    deleteData
  };
}
`;
  }

  // 照会専用 Hookコードの生成（取得のみ。登録・更新・削除は含まない）
  private buildReadonlyHookCode(table: TableInfo): string {
    const modelName = this.generator.toModelName(table.table_name);
    const apiPath = `/v1/${this.generator.toRouteName(table.table_name)}`;

    return `import { useState, useEffect } from 'react';
import { AxiosError } from 'axios';
import apiClient from '../../../api/apiClient';
import type { ${modelName} } from '../types';

interface Use${modelName}ApiResult {
  dataList: ${modelName}[];
  isLoading: boolean;
  error: string | null;
  fetchData: () => Promise<void>;
}

/**
 * ${table.logical_name || modelName} の照会 API を扱うカスタム Hook（読み取り専用）
 * @returns データリストと取得関数
 */
export function use${modelName}Api(): Use${modelName}ApiResult {
  const [dataList, setDataList] = useState<${modelName}[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await apiClient.get<${modelName}[]>('${apiPath}');
      setDataList(response.data || []);
    } catch (err) {
      if (err instanceof AxiosError) {
        setError((err.response?.data as { message?: string } | undefined)?.message || err.message || 'データの取得に失敗しました');
      } else {
        setError('データの取得に失敗しました');
      }
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  return {
    dataList,
    isLoading,
    error,
    fetchData
  };
}
`;
  }

  // フォームコードの生成
  private buildFormCode(table: TableInfo): string {
    const modelName = this.generator.toModelName(table.table_name);
    const editableColumns = table.columns.filter(
      (col) => col.name !== "id" && col.name !== "created_at" && col.name !== "updated_at"
    );

    // フォーム用初期状態の作成（型ごとに適切な初期値を設定）
    const stateFields = editableColumns
      .map((col) => {
        if (col.rails_type === "boolean") return `  ${col.name}: false`;
        if (this.toTsType(col.rails_type) === "number") return `  ${col.name}: 0`;
        return `  ${col.name}: ''`;
      })
      .join(",\n");

    const usedImports = new Map<string, { defaultTag?: string; namedTags: Set<string> }>();
    const addImport = (tagName: string, importPath: string, isDefault?: boolean) => {
      if (!usedImports.has(importPath)) {
        usedImports.set(importPath, { namedTags: new Set() });
      }
      const imp = usedImports.get(importPath)!;
      if (isDefault) {
        imp.defaultTag = tagName;
      } else {
        imp.namedTags.add(tagName);
      }
    };

    const inputComponents = editableColumns
      .map(col => {
        const label = col.logical_name || col.name;
        const required = !col.null ? "required" : "";
        const isNumber = this.toTsType(col.rails_type) === "number";
        
        let gridStyle = "";
        if (col.rails_type === "text") {
          gridStyle = " style={{ gridColumn: 'span 2' }}";
        }

        let renderedInput = "";

        if (col.rails_type === "boolean") {
          const cfg = this.config.components?.BooleanInput;
          if (cfg) {
            addImport(cfg.tagName, cfg.importPath, cfg.isDefaultExport);
            renderedInput = `<${cfg.tagName} label={t('fields.${col.name}', { defaultValue: '${label}' })} checked={formData.${col.name}} onChange={(e) => setFormData({ ...formData, ${col.name}: e.target.checked })} />`;
          } else {
            renderedInput = `<label><input type="checkbox" checked={formData.${col.name}} onChange={(e) => setFormData({ ...formData, ${col.name}: e.target.checked })} /> {t('fields.${col.name}', { defaultValue: '${label}' })}</label>`;
          }
        } else if (col.rails_type === "text") {
          const cfg = this.config.components?.TextAreaInput || this.config.components?.TextInput;
          if (cfg) {
            addImport(cfg.tagName, cfg.importPath, cfg.isDefaultExport);
            renderedInput = `<${cfg.tagName} label={t('fields.${col.name}', { defaultValue: '${label}' })} value={formData.${col.name}} onChange={(e) => setFormData({ ...formData, ${col.name}: e.target.value })} isRequired={${!col.null}} />`;
          } else {
            renderedInput = `<label>{t('fields.${col.name}', { defaultValue: '${label}' })}${!col.null ? ' <span className="required">*</span>' : ''}</label><textarea value={formData.${col.name}} onChange={(e) => setFormData({ ...formData, ${col.name}: e.target.value })} ${required} />`;
          }
        } else if (isNumber) {
          const cfg = this.config.components?.NumberInput;
          if (cfg) {
            addImport(cfg.tagName, cfg.importPath, cfg.isDefaultExport);
            renderedInput = `<${cfg.tagName} label={t('fields.${col.name}', { defaultValue: '${label}' })} value={formData.${col.name}} onChange={(e) => setFormData({ ...formData, ${col.name}: e.target.value === '' ? ${col.null ? "undefined" : "0"} : Number(e.target.value) })} isRequired={${!col.null}} />`;
          } else {
            renderedInput = `<label>{t('fields.${col.name}', { defaultValue: '${label}' })}${!col.null ? ' <span className="required">*</span>' : ''}</label><input type="number" value={formData.${col.name}} onChange={(e) => setFormData({ ...formData, ${col.name}: e.target.value === '' ? ${col.null ? "undefined" : "0"} : Number(e.target.value) })} ${required} />`;
          }
        } else {
          const cfg = this.config.components?.TextInput;
          if (cfg) {
            addImport(cfg.tagName, cfg.importPath, cfg.isDefaultExport);
            renderedInput = `<${cfg.tagName} label={t('fields.${col.name}', { defaultValue: '${label}' })} value={formData.${col.name}} onChange={(e) => setFormData({ ...formData, ${col.name}: e.target.value })} isRequired={${!col.null}} />`;
          } else {
            renderedInput = `<label>{t('fields.${col.name}', { defaultValue: '${label}' })}${!col.null ? ' <span className="required">*</span>' : ''}</label><input type="text" value={formData.${col.name}} onChange={(e) => setFormData({ ...formData, ${col.name}: e.target.value })} ${required} />`;
          }
        }

        return `      <div className="form-group"${gridStyle}>
        ${renderedInput}
      </div>`;
      })
      .join("\n\n");

    const btnCfg = this.config.components?.Button;
    let submitButton = `<button type="submit" className="btn btn-primary">{t('actions.save', { ns: 'common', defaultValue: '保存' })}</button>`;
    let cancelButton = `<button type="button" onClick={onCancel} className="btn btn-secondary">{t('actions.cancel', { ns: 'common', defaultValue: 'キャンセル' })}</button>`;
    if (btnCfg) {
      addImport(btnCfg.tagName, btnCfg.importPath, btnCfg.isDefaultExport);
      const primaryVar = btnCfg.variantPrimary ? ` variant="${btnCfg.variantPrimary}"` : '';
      const secondaryVar = btnCfg.variantSecondary ? ` variant="${btnCfg.variantSecondary}"` : '';
      submitButton = `<${btnCfg.tagName} type="submit"${primaryVar}>{t('actions.save', { ns: 'common', defaultValue: '保存' })}</${btnCfg.tagName}>`;
      cancelButton = `<${btnCfg.tagName} type="button"${secondaryVar} onClick={onCancel}>{t('actions.cancel', { ns: 'common', defaultValue: 'キャンセル' })}</${btnCfg.tagName}>`;
    }

    const importsList: string[] = [];
    for (const [importPath, imp] of usedImports.entries()) {
      const parts: string[] = [];
      if (imp.defaultTag) {
        parts.push(imp.defaultTag);
      }
      if (imp.namedTags.size > 0) {
        parts.push(`{ ${Array.from(imp.namedTags).join(", ")} }`);
      }
      importsList.push(`import ${parts.join(", ")} from '${importPath}';`);
    }

    return `import React, { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import type { ${modelName}, ${modelName}FormData } from '../types';
${importsList.join("\n")}

interface ${modelName}FormProps {
  initialData?: ${modelName};
  onSubmit: (data: ${modelName}FormData) => void;
  onCancel: () => void;
}

const initialFormState: ${modelName}FormData = {
${stateFields}
};

/**
 * ${table.logical_name || modelName} の新規作成・編集フォーム
 */
export function ${modelName}Form({ initialData, onSubmit, onCancel }: ${modelName}FormProps) {
  const { t } = useTranslation(['forms', 'common']);
  const [formData, setFormData] = useState<${modelName}FormData>(initialFormState);

  useEffect(() => {
    if (initialData) {
      setFormData(initialData);
    }
  }, [initialData]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit(formData);
  };

  return (
    <form onSubmit={handleSubmit} className="standard-form">
      <h3>{initialData ? t('actions.edit', { ns: 'common', defaultValue: '編集' }) : t('actions.registerShort', { ns: 'common', defaultValue: '新規登録' })}</h3>
      
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(350px, 1fr))', gap: '16px', marginBottom: '16px' }}>
${inputComponents}
      </div>

      <div className="form-actions">
        ${submitButton}
        ${cancelButton}
      </div>
    </form>
  );
}
`;
  }

  // テーブル一覧コードの生成
  private buildTableCode(table: TableInfo, kind: GenerationKind = "crud"): string {
    if (kind === "readonly") {
      return this.buildReadonlyTableCode(table);
    }
    const modelName = this.generator.toModelName(table.table_name);
    
    // テーブルヘッダーとデータのレンダリング
    const headers = table.columns
      .map(col => `          <th>{t('fields.${col.name}', { defaultValue: '${col.logical_name || col.name}' })}</th>`)
      .join("\n");

    const dataCells = table.columns
      .map(col => {
        if (col.rails_type === "boolean") {
          return `            <td>{item.${col.name} ? 'Yes' : 'No'}</td>`;
        }
        return `            <td>{item.${col.name}}</td>`;
      })
      .join("\n");

    const usedImports = new Map<string, { defaultTag?: string; namedTags: Set<string> }>();
    const addImport = (tagName: string, importPath: string, isDefault?: boolean) => {
      if (!usedImports.has(importPath)) {
        usedImports.set(importPath, { namedTags: new Set() });
      }
      const imp = usedImports.get(importPath)!;
      if (isDefault) {
        imp.defaultTag = tagName;
      } else {
        imp.namedTags.add(tagName);
      }
    };

    const btnCfg = this.config.components?.Button;
    let editButton = `<button onClick={() => onEdit(item)} className="btn-sm btn-edit">{t('actions.edit', { ns: 'common', defaultValue: '編集' })}</button>`;
    let deleteButton = `<button onClick={() => item.id !== undefined && onDelete(item.id)} className="btn-sm btn-delete">{t('actions.delete', { ns: 'common', defaultValue: '削除' })}</button>`;
    if (btnCfg) {
      addImport(btnCfg.tagName, btnCfg.importPath, btnCfg.isDefaultExport);
      const primaryVar = btnCfg.variantPrimary ? ` variant="${btnCfg.variantPrimary}"` : '';
      const dangerVar = btnCfg.variantDanger ? ` variant="${btnCfg.variantDanger}"` : '';
      editButton = `<${btnCfg.tagName} onClick={() => onEdit(item)}${primaryVar}>{t('actions.edit', { ns: 'common', defaultValue: '編集' })}</${btnCfg.tagName}>`;
      deleteButton = `<${btnCfg.tagName} onClick={() => item.id !== undefined && onDelete(item.id)}${dangerVar}>{t('actions.delete', { ns: 'common', defaultValue: '削除' })}</${btnCfg.tagName}>`;
    }

    const importsList: string[] = [];
    for (const [importPath, imp] of usedImports.entries()) {
      const parts: string[] = [];
      if (imp.defaultTag) {
        parts.push(imp.defaultTag);
      }
      if (imp.namedTags.size > 0) {
        parts.push(`{ ${Array.from(imp.namedTags).join(", ")} }`);
      }
      importsList.push(`import ${parts.join(", ")} from '${importPath}';`);
    }

    return `import { useTranslation } from 'react-i18next';
import type { ${modelName} } from '../types';
${importsList.join("\n")}

interface ${modelName}TableProps {
  data: ${modelName}[];
  onEdit: (item: ${modelName}) => void;
  onDelete: (id: number) => void;
}

/**
 * ${table.logical_name || modelName} の一覧テーブル
 */
export function ${modelName}Table({ data, onEdit, onDelete }: ${modelName}TableProps) {
  const { t } = useTranslation(['forms', 'common']);

  return (
    <table className="standard-table">
      <thead>
        <tr>
${headers}
          <th>{t('labels.action', { ns: 'common', defaultValue: 'アクション' })}</th>
        </tr>
      </thead>
      <tbody>
        {data.map((item, idx) => (
          <tr key={item.id ?? idx}>
${dataCells}
            <td>
              <div style={{ display: 'flex', gap: '8px' }}>
                ${editButton}
                ${deleteButton}
              </div>
            </td>
          </tr>
        ))}
        {data.length === 0 && (
          <tr>
            <td colSpan={${table.columns.length + 1}} className="text-center">{t('labels.noData', { ns: 'common', defaultValue: 'データがありません' })}</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
`;
  }

  // 照会専用テーブル一覧コードの生成（アクション列を持たない）
  private buildReadonlyTableCode(table: TableInfo): string {
    const modelName = this.generator.toModelName(table.table_name);

    const headers = table.columns
      .map(col => `          <th>{t('fields.${col.name}', { defaultValue: '${col.logical_name || col.name}' })}</th>`)
      .join("\n");

    const dataCells = table.columns
      .map(col => {
        if (col.rails_type === "boolean") {
          return `            <td>{item.${col.name} ? 'Yes' : 'No'}</td>`;
        }
        return `            <td>{item.${col.name}}</td>`;
      })
      .join("\n");

    return `import { useTranslation } from 'react-i18next';
import type { ${modelName} } from '../types';

interface ${modelName}TableProps {
  data: ${modelName}[];
}

/**
 * ${table.logical_name || modelName} の一覧テーブル（照会専用）
 */
export function ${modelName}Table({ data }: ${modelName}TableProps) {
  const { t } = useTranslation(['forms', 'common']);

  return (
    <table className="standard-table">
      <thead>
        <tr>
${headers}
        </tr>
      </thead>
      <tbody>
        {data.map((item, idx) => (
          <tr key={item.id ?? idx}>
${dataCells}
          </tr>
        ))}
        {data.length === 0 && (
          <tr>
            <td colSpan={${table.columns.length}} className="text-center">{t('labels.noData', { ns: 'common', defaultValue: 'データがありません' })}</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
`;
  }

  // 照会専用メイン画面コードの生成（一覧のみ。作成・編集導線を持たない）
  private buildReadonlyIndexCode(table: TableInfo): string {
    const modelName = this.generator.toModelName(table.table_name);
    const singularParam = this.generator.toSnakeCase(modelName);

    return `import { useTranslation } from 'react-i18next';
import { use${modelName}Api } from './hooks/use${modelName}Api';
import { ${modelName}Table } from './components/${modelName}Table';

/**
 * ${table.logical_name || modelName} 照会ページ（読み取り専用）
 */
export default function ${modelName}Page() {
  const { t } = useTranslation(['pages', 'common']);
  const { dataList, isLoading, error } = use${modelName}Api();

  return (
    <div style={{ padding: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <h2>{t('titles.management', { item: t('resources.${singularParam}', { defaultValue: '${table.logical_name || modelName}' }) })}</h2>
      </div>

      {error && <div className="alert alert-danger" style={{ marginBottom: '24px' }}>{error}</div>}

      {isLoading ? (
        <div>{t('status.loading', { ns: 'common', defaultValue: '読み込み中...' })}</div>
      ) : (
        <div style={{ background: '#fff', borderRadius: '8px', boxShadow: '0 2px 8px rgba(0,0,0,0.1)', overflowX: 'auto' }}>
          <${modelName}Table
            data={dataList}
          />
        </div>
      )}
    </div>
  );
}
`;
  }

  // 帳票ダウンロード画面コードの生成（CSV を取得して保存するだけの画面）
  private buildReportIndexCode(table: TableInfo): string {
    const modelName = this.generator.toModelName(table.table_name);
    const routeName = this.generator.toRouteName(table.table_name);
    const singularParam = this.generator.toSnakeCase(modelName);
    const title = table.report_title || table.logical_name || modelName;

    return `import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import apiClient from '../../api/apiClient';

/**
 * ${title} のダウンロードページ（帳票）
 */
export default function ${modelName}Page() {
  const { t } = useTranslation(['pages', 'common']);
  const [isDownloading, setIsDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDownload = async () => {
    setIsDownloading(true);
    setError(null);
    try {
      const response = await apiClient.get('/v1/${routeName}_report', { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([response.data], { type: 'text/csv' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', '${routeName}.csv');
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      setError('ダウンロードに失敗しました');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div style={{ padding: '24px' }}>
      <h2>{t('resources.${singularParam}', { defaultValue: '${table.logical_name || modelName}' })}</h2>

      {error && <div className="alert alert-danger" style={{ marginBottom: '24px' }}>{error}</div>}

      <button onClick={handleDownload} disabled={isDownloading} className="btn btn-primary">
        {t('actions.download', { ns: 'common', defaultValue: 'ダウンロード' })}
      </button>
    </div>
  );
}
`;
  }

  // メイン一覧画面コードの生成
  private buildIndexCode(table: TableInfo): string {
    const modelName = this.generator.toModelName(table.table_name);
    const singularParam = this.generator.toSnakeCase(modelName);

    return `import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { use${modelName}Api } from './hooks/use${modelName}Api';
import { ${modelName}Table } from './components/${modelName}Table';
import { ${modelName}Form } from './components/${modelName}Form';
import type { ${modelName}, ${modelName}FormData } from './types';

/**
 * ${table.logical_name || modelName} 管理ページ
 * CRUD 操作を行うコンテナコンポーネント
 */
export default function ${modelName}Page() {
  const { t } = useTranslation(['pages', 'common']);
  const { dataList, isLoading, error, createData, updateData, deleteData } = use${modelName}Api();
  const [editingItem, setEditingItem] = useState<${modelName} | undefined>(undefined);
  const [isFormOpen, setIsFormOpen] = useState(false);

  const handleEdit = (item: ${modelName}) => {
    setEditingItem(item);
    setIsFormOpen(true);
  };

  const handleCreate = () => {
    setEditingItem(undefined);
    setIsFormOpen(true);
  };

  const handleDelete = async (id: number) => {
    if (confirm(t('confirmations.deleteData', { ns: 'common', defaultValue: '本当に削除しますか？' }))) {
      try {
        await deleteData(id);
      } catch (err) {
        // エラーはフック内で保持されます
      }
    }
  };

  const handleFormSubmit = async (formData: ${modelName}FormData) => {
    try {
      if (editingItem?.id !== undefined) {
        await updateData(editingItem.id, formData);
      } else {
        await createData(formData);
      }
      setIsFormOpen(false);
    } catch (err) {
      // エラーはフック内で保持されます
    }
  };

  return (
    <div style={{ padding: '24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <h2>{t('titles.management', { item: t('resources.${singularParam}', { defaultValue: '${table.logical_name || modelName}' }) })}</h2>
        <button onClick={handleCreate} className="btn btn-primary">{t('actions.create', { ns: 'common', defaultValue: '新規作成' })}</button>
      </div>

      {error && <div className="alert alert-danger" style={{ marginBottom: '24px' }}>{error}</div>}

      {isFormOpen ? (
        <div style={{ background: '#fff', padding: '24px', borderRadius: '8px', boxShadow: '0 2px 8px rgba(0,0,0,0.1)', marginBottom: '24px' }}>
          <${modelName}Form
            initialData={editingItem}
            onSubmit={handleFormSubmit}
            onCancel={() => setIsFormOpen(false)}
          />
        </div>
      ) : null}

      {isLoading ? (
        <div>{t('status.loading', { ns: 'common', defaultValue: '読み込み中...' })}</div>
      ) : (
        <div style={{ background: '#fff', borderRadius: '8px', boxShadow: '0 2px 8px rgba(0,0,0,0.1)', overflowX: 'auto' }}>
          <${modelName}Table
            data={dataList}
            onEdit={handleEdit}
            onDelete={handleDelete}
          />
        </div>
      )}
    </div>
  );
}
`;
  }
}
