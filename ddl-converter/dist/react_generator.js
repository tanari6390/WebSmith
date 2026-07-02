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
        // 1. Hookの生成 (hooks/use[ModelName]Api.ts)
        const hookContent = this.buildHookCode(table);
        const hookDir = path.join(outputDir, "hooks");
        if (!fs.existsSync(hookDir)) {
            fs.mkdirSync(hookDir, { recursive: true });
        }
        fs.writeFileSync(path.join(hookDir, `use${modelName}Api.ts`), hookContent, "utf-8");
        // 2. Formコンポーネントの生成 (components/[ModelName]Form.tsx)
        const formContent = this.buildFormCode(table);
        const compDir = path.join(outputDir, "components");
        if (!fs.existsSync(compDir)) {
            fs.mkdirSync(compDir, { recursive: true });
        }
        fs.writeFileSync(path.join(compDir, `${modelName}Form.tsx`), formContent, "utf-8");
        // 3. Tableコンポーネントの生成 (components/[ModelName]Table.tsx)
        const tableContent = this.buildTableCode(table);
        fs.writeFileSync(path.join(compDir, `${modelName}Table.tsx`), tableContent, "utf-8");
        // 4. メイン画面の生成 (index.tsx)
        const indexContent = this.buildIndexCode(table);
        fs.writeFileSync(path.join(outputDir, "index.tsx"), indexContent, "utf-8");
        console.log(`Successfully generated React files for ${modelName} in: ${outputDir}`);
    }
    buildHookCode(table) {
        const modelName = this.generator.toModelName(table.table_name);
        const apiPath = `/api/v1/${table.table_name}`;
        return `import { useState, useEffect } from 'react';
import axios from 'axios';

export function use${modelName}Api() {
  const [dataList, setDataList] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await axios.get('${apiPath}');
      // RailsのAPI設計方針にあわせてレスポンスを展開
      setDataList(response.data.data || response.data);
    } catch (err: any) {
      setError(err.message || 'データの取得に失敗しました');
    } finally {
      setIsLoading(false);
    }
  };

  const createData = async (data: any) => {
    setIsLoading(true);
    setError(null);
    try {
      await axios.post('${apiPath}', { ${table.table_name.replace(/s$/, "")}: data });
      await fetchData();
    } catch (err: any) {
      setError(err.message || 'データの登録に失敗しました');
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const updateData = async (id: any, data: any) => {
    setIsLoading(true);
    setError(null);
    try {
      await axios.put(\`${apiPath}/\${id}\`, { ${table.table_name.replace(/s$/, "")}: data });
      await fetchData();
    } catch (err: any) {
      setError(err.message || 'データの更新に失敗しました');
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const deleteData = async (id: any) => {
    setIsLoading(true);
    setError(null);
    try {
      await axios.delete(\`${apiPath}/\${id}\`);
      await fetchData();
    } catch (err: any) {
      setError(err.message || 'データの削除に失敗しました');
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
        // フォーム用初期状態の作成
        const stateFields = table.columns
            .filter(col => col.name !== "id" && col.name !== "created_at" && col.name !== "updated_at")
            .map(col => `  ${col.name}: ${col.rails_type === "boolean" ? "false" : "''"}`)
            .join(",\n");
        const inputComponents = table.columns
            .filter(col => col.name !== "id" && col.name !== "created_at" && col.name !== "updated_at")
            .map(col => {
            const label = col.logical_name || col.name;
            const required = !col.null ? "required" : "";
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
            else {
                return `      <div className="form-group">
        <label>${label} ${!col.null ? '<span className="required">*</span>' : ''}</label>
        <input 
          type="${col.rails_type === "decimal" ? "number" : "text"}" 
          value={formData.${col.name}} 
          onChange={(e) => setFormData({ ...formData, ${col.name}: e.target.value })} 
          ${required}
        />
      </div>`;
            }
        })
            .join("\n\n");
        return `import React, { useState, useEffect } from 'react';

interface ${modelName}FormProps {
  initialData?: any;
  onSubmit: (data: any) => void;
  onCancel: () => void;
}

export function ${modelName}Form({ initialData, onSubmit, onCancel }: ${modelName}FormProps) {
  const [formData, setFormData] = useState<any>({
${stateFields}
  });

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
        return `import React from 'react';

interface ${modelName}TableProps {
  data: any[];
  onEdit: (item: any) => void;
  onDelete: (id: any) => void;
}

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
          <tr key={item.id || idx}>
${dataCells}
            <td>
              <button onClick={() => onEdit(item)} className="btn-sm btn-edit">編集</button>
              <button onClick={() => onDelete(item.id)} className="btn-sm btn-delete">削除</button>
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
        return `import React, { useState } from 'react';
import { use${modelName}Api } from './hooks/use${modelName}Api';
import { ${modelName}Table } from './components/${modelName}Table';
import { ${modelName}Form } from './components/${modelName}Form';

export default function ${modelName}Page() {
  const { dataList, isLoading, error, createData, updateData, deleteData } = use${modelName}Api();
  const [editingItem, setEditingItem] = useState<any>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);

  const handleCreateNew = () => {
    setEditingItem(null);
    setIsFormOpen(true);
  };

  const handleEdit = (item: any) => {
    setEditingItem(item);
    setIsFormOpen(true);
  };

  const handleFormSubmit = async (formData: any) => {
    try {
      if (editingItem) {
        await updateData(editingItem.id, formData);
      } else {
        await createData(formData);
      }
      setIsFormOpen(false);
    } catch (err) {
      // エラーは hook 側で保持され表示されます
    }
  };

  const handleDelete = async (id: any) => {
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
          initialData={editingItem} 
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
