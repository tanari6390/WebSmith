import React, { useState, useEffect } from 'react';

interface MRoleFormProps {
  initialData?: any;
  onSubmit: (data: any) => void;
  onCancel: () => void;
}

export function MRoleForm({ initialData, onSubmit, onCancel }: MRoleFormProps) {
  const [formData, setFormData] = useState<any>({
  role_cd: '',
  role_name: ''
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
      
      <div className="form-group">
        <label>役割コード <span className="required">*</span></label>
        <input 
          type="text" 
          value={formData.role_cd} 
          onChange={(e) => setFormData({ ...formData, role_cd: e.target.value })} 
          required
        />
      </div>

      <div className="form-group">
        <label>役割名 <span className="required">*</span></label>
        <input 
          type="text" 
          value={formData.role_name} 
          onChange={(e) => setFormData({ ...formData, role_name: e.target.value })} 
          required
        />
      </div>

      <div className="form-actions">
        <button type="submit" className="btn btn-primary">保存</button>
        <button type="button" onClick={onCancel} className="btn btn-secondary">キャンセル</button>
      </div>
    </form>
  );
}
