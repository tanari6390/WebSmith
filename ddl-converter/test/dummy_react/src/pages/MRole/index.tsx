import React, { useState } from 'react';
import { useMRoleApi } from './hooks/useMRoleApi';
import { MRoleTable } from './components/MRoleTable';
import { MRoleForm } from './components/MRoleForm';

export default function MRolePage() {
  const { dataList, isLoading, error, createData, updateData, deleteData } = useMRoleApi();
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
      <h2>役割マスタ 管理</h2>
      
      {error && <div className="alert alert-danger">{error}</div>}
      
      {isLoading && <div className="loading-spinner">読み込み中...</div>}

      {!isFormOpen ? (
        <>
          <div className="table-actions">
            <button onClick={handleCreateNew} className="btn btn-primary">新規作成</button>
          </div>
          <MRoleTable 
            data={dataList} 
            onEdit={handleEdit} 
            onDelete={handleDelete} 
          />
        </>
      ) : (
        <MRoleForm 
          initialData={editingItem} 
          onSubmit={handleFormSubmit} 
          onCancel={() => setIsFormOpen(false)} 
        />
      )}
    </div>
  );
}
