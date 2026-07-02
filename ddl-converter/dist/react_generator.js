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
exports.ReactGenerator = void 0;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const generator_1 = require("./generator");
class ReactGenerator {
    reactPath;
    generator;
    constructor(reactPath) {
        this.reactPath = path.resolve(reactPath);
        this.generator = new generator_1.CodeGenerator();
    }
    // テーブル定義からReactコンポーネント群を自動生成する
    generate(table) {
        const modelName = this.generator.toModelName(table.table_name);
        // フォルダの作成 (例: src/pages/MUser/ 等)
        const outputDir = path.join(this.reactPath, "src", "pages", modelName);
        if (!fs.existsSync(outputDir)) {
            fs.mkdirSync(outputDir, { recursive: true });
        }
        // 1. 型定義の生成 (types.ts) - any禁止のため全コンポーネントで共有する型
        const typesContent = this.buildTypesCode(table);
        fs.writeFileSync(path.join(outputDir, "types.ts"), typesContent, "utf-8");
        // 2. Hookの生成 (hooks/use[ModelName]Api.ts)
        const hookContent = this.buildHookCode(table);
        const hookDir = path.join(outputDir, "hooks");
        if (!fs.existsSync(hookDir)) {
            fs.mkdirSync(hookDir, { recursive: true });
        }
        fs.writeFileSync(path.join(hookDir, `use${modelName}Api.ts`), hookContent, "utf-8");
        // 3. Formコンポーネントの生成 (components/[ModelName]Form.tsx)
        const formContent = this.buildFormCode(table);
        const compDir = path.join(outputDir, "components");
        if (!fs.existsSync(compDir)) {
            fs.mkdirSync(compDir, { recursive: true });
        }
        fs.writeFileSync(path.join(compDir, `${modelName}Form.tsx`), formContent, "utf-8");
        // 4. Tableコンポーネントの生成 (components/[ModelName]Table.tsx)
        const tableContent = this.buildTableCode(table);
        fs.writeFileSync(path.join(compDir, `${modelName}Table.tsx`), tableContent, "utf-8");
        // 5. メイン画面の生成 (index.tsx)
        const indexContent = this.buildIndexCode(table);
        fs.writeFileSync(path.join(outputDir, "index.tsx"), indexContent, "utf-8");
        console.log(`Successfully generated React files for ${modelName} in: ${outputDir}`);
    }
    // Rails型からTypeScript型へのマッピング
    toTsType(railsType) {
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
    // テーブル定義からエンティティ型・フォームデータ型を生成する (types.ts)
    buildTypesCode(table) {
        const modelName = this.generator.toModelName(table.table_name);
        const editableColumns = table.columns.filter((col) => col.name !== "id" && col.name !== "created_at" && col.name !== "updated_at");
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
    buildHookCode(table) {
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
    buildFormCode(table) {
        const modelName = this.generator.toModelName(table.table_name);
        const editableColumns = table.columns.filter((col) => col.name !== "id" && col.name !== "created_at" && col.name !== "updated_at");
        // フォーム用初期状態の作成（型ごとに適切な初期値を設定）
        const stateFields = editableColumns
            .map((col) => {
            if (col.rails_type === "boolean")
                return `  ${col.name}: false`;
            if (this.toTsType(col.rails_type) === "number")
                return `  ${col.name}: 0`;
            return `  ${col.name}: ''`;
        })
            .join(",\n");
        const inputComponents = editableColumns
            .map(col => {
            const label = col.logical_name || col.name;
            const required = !col.null ? "required" : "";
            const isNumber = this.toTsType(col.rails_type) === "number";
            if (col.rails_type === "boolean") {
                return `      <div className="form-group checkbox">
        <label>
          <input 
            type="checkbox" 
            checked={formData.${col.name}} 
            onChange={(e) => setFormData({ ...formData, ${col.name}: e.target.checked })} 
          />
          ${label}
        </label>
      </div>`;
            }
            else if (col.rails_type === "text") {
                return `      <div className="form-group">
        <label>${label} ${!col.null ? '<span className="required">*</span>' : ''}</label>
        <textarea 
          value={formData.${col.name}} 
          onChange={(e) => setFormData({ ...formData, ${col.name}: e.target.value })} 
          ${required}
        />
      </div>`;
            }
            else if (isNumber) {
                return `      <div className="form-group">
        <label>${label} ${!col.null ? '<span className="required">*</span>' : ''}</label>
        <input 
          type="number" 
          value={formData.${col.name}} 
          onChange={(e) => setFormData({ ...formData, ${col.name}: e.target.value === '' ? ${col.null ? "undefined" : "0"} : Number(e.target.value) })} 
          ${required}
        />
      </div>`;
            }
            else {
                return `      <div className="form-group">
        <label>${label} ${!col.null ? '<span className="required">*</span>' : ''}</label>
        <input 
          type="text" 
          value={formData.${col.name}} 
          onChange={(e) => setFormData({ ...formData, ${col.name}: e.target.value })} 
          ${required}
        />
      </div>`;
            }
        })
            .join("\n\n");
        return `import React, { useState, useEffect } from 'react';
import type { ${modelName}, ${modelName}FormData } from '../types';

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
 * @param initialData 編集対象データ（新規作成時は undefined）
 * @param onSubmit 保存時に呼ばれるコールバック
 * @param onCancel キャンセル時に呼ばれるコールバック
 */
export function ${modelName}Form({ initialData, onSubmit, onCancel }: ${modelName}FormProps) {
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
      <h3>{initialData ? '編集' : '新規登録'}</h3>
      
${inputComponents}

      <div className="form-actions">
        <button type="submit" className="btn btn-primary">保存</button>
        <button type="button" onClick={onCancel} className="btn btn-secondary">キャンセル</button>
      </div>
    </form>
  );
}
`;
    }
    buildTableCode(table) {
        const modelName = this.generator.toModelName(table.table_name);
        // テーブルヘッダーとデータのレンダリング
        const headers = table.columns
            .map(col => `          <th>${col.logical_name || col.name}</th>`)
            .join("\n");
        const dataCells = table.columns
            .map(col => {
            if (col.rails_type === "boolean") {
                return `            <td>{item.${col.name} ? 'Yes' : 'No'}</td>`;
            }
            return `            <td>{item.${col.name}}</td>`;
        })
            .join("\n");
        return `import type { ${modelName} } from '../types';

interface ${modelName}TableProps {
  data: ${modelName}[];
  onEdit: (item: ${modelName}) => void;
  onDelete: (id: number) => void;
}

/**
 * ${table.logical_name || modelName} の一覧テーブル
 * @param data 表示するデータリスト
 * @param onEdit 編集ボタン押下時のハンドラー
 * @param onDelete 削除ボタン押下時のハンドラー
 */
export function ${modelName}Table({ data, onEdit, onDelete }: ${modelName}TableProps) {
  return (
    <table className="standard-table">
      <thead>
        <tr>
${headers}
          <th>アクション</th>
        </tr>
      </thead>
      <tbody>
        {data.map((item, idx) => (
          <tr key={item.id ?? idx}>
${dataCells}
            <td>
              <button onClick={() => onEdit(item)} className="btn-sm btn-edit">編集</button>
              <button onClick={() => item.id !== undefined && onDelete(item.id)} className="btn-sm btn-delete">削除</button>
            </td>
          </tr>
        ))}
        {data.length === 0 && (
          <tr>
            <td colSpan={${table.columns.length + 1}} className="text-center">データがありません</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
`;
    }
    buildIndexCode(table) {
        const modelName = this.generator.toModelName(table.table_name);
        return `import { useState } from 'react';
import { use${modelName}Api } from './hooks/use${modelName}Api';
import { ${modelName}Table } from './components/${modelName}Table';
import { ${modelName}Form } from './components/${modelName}Form';
import type { ${modelName}, ${modelName}FormData } from './types';

/**
 * ${table.logical_name || modelName} 管理ページ
 * CRUD 操作を行うコンテナコンポーネント
 */
export default function ${modelName}Page() {
  const { dataList, isLoading, error, createData, updateData, deleteData } = use${modelName}Api();
  const [editingItem, setEditingItem] = useState<${modelName} | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);

  const handleCreateNew = () => {
    setEditingItem(null);
    setIsFormOpen(true);
  };

  const handleEdit = (item: ${modelName}) => {
    setEditingItem(item);
    setIsFormOpen(true);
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
      // エラーは hook 側で保持され表示されます
    }
  };

  const handleDelete = async (id: number) => {
    if (window.confirm('本当に削除しますか？')) {
      await deleteData(id);
    }
  };

  return (
    <div className="page-container">
      <h2>${table.logical_name || modelName} 管理</h2>
      
      {error && <div className="alert alert-danger">{error}</div>}
      
      {isLoading && <div className="loading-spinner">読み込み中...</div>}

      {!isFormOpen ? (
        <>
          <div className="table-actions">
            <button onClick={handleCreateNew} className="btn btn-primary">新規作成</button>
          </div>
          <${modelName}Table 
            data={dataList} 
            onEdit={handleEdit} 
            onDelete={handleDelete} 
          />
        </>
      ) : (
        <${modelName}Form 
          initialData={editingItem ?? undefined} 
          onSubmit={handleFormSubmit} 
          onCancel={() => setIsFormOpen(false)} 
        />
      )}
    </div>
  );
}
`;
    }
}
exports.ReactGenerator = ReactGenerator;
