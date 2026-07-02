import React, { useState, useEffect } from 'react';
import axios from 'axios';

interface MUserFormProps {
  initialData?: any;
  onSubmit: (data: any) => void;
  onCancel: () => void;
}

export function MUserForm({ initialData, onSubmit, onCancel }: MUserFormProps) {
  const [formData, setFormData] = useState<any>({
    user_cd: '',
    user_name: '',
    role_cd: '',
    salary: '',
    age: '',
    is_active: '1',
    remarks: ''
  });

  const [roles, setRoles] = useState<any[]>([]);
  const [errors, setErrors] = useState<any>({});

  // 画面ロード時に役割一覧を取得 (UserForm_Load)
  useEffect(() => {
    axios.get('/api/v1/m_users/roles')
      .then(res => {
        setRoles(res.data.data || res.data || []);
      })
      .catch(err => {
        console.error('役割一覧の取得に失敗しました', err);
        alert('役割一覧の取得に失敗しました。');
      });
  }, []);

  useEffect(() => {
    if (initialData) {
      setFormData(initialData);
    }
  }, [initialData]);

  // 重複チェック処理 (txtUserCd_LostFocus)
  const handleUserCdBlur = async () => {
    if (!formData.user_cd || formData.user_cd.trim() === '') {
      return;
    }
    try {
      const response = await axios.get('/api/v1/m_users/check_duplicate', {
        params: { user_cd: formData.user_cd }
      });
      if (response.data.duplicate) {
        alert('ユーザーコードが重複しています。');
        const userCdInput = document.getElementById('txtUserCd');
        if (userCdInput) {
          userCdInput.focus();
        }
        setErrors((prev: any) => ({ ...prev, user_cd: 'ユーザーコードが重複しています。' }));
      } else {
        setErrors((prev: any) => {
          const next = { ...prev };
          delete next.user_cd;
          return next;
        });
      }
    } catch (err) {
      console.error('重複チェック中にエラーが発生しました', err);
    }
  };

  const validateForm = () => {
    const newErrors: any = {};
    if (!formData.user_cd || formData.user_cd.trim() === '') {
      newErrors.user_cd = 'ユーザーコードを入力してください。';
    }
    if (!formData.user_name || formData.user_name.trim() === '') {
      newErrors.user_name = 'ユーザー名を入力してください。';
    }
    if (formData.salary !== undefined && formData.salary !== null && formData.salary !== '') {
      if (isNaN(Number(formData.salary))) {
        newErrors.salary = '給与額には数値を入力してください。';
      }
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const focusFirstError = () => {
    if (!formData.user_cd || formData.user_cd.trim() === '') {
      document.getElementById('txtUserCd')?.focus();
    } else if (!formData.user_name || formData.user_name.trim() === '') {
      document.getElementById('txtUserName')?.focus();
    } else if (formData.salary !== undefined && formData.salary !== null && formData.salary !== '' && isNaN(Number(formData.salary))) {
      document.getElementById('txtSalary')?.focus();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // フロントバリデーション
    if (!validateForm()) {
      alert('入力内容に誤りがあります。');
      focusFirstError();
      return;
    }

    // 重複チェック (保存送信前)
    try {
      const response = await axios.get('/api/v1/m_users/check_duplicate', {
        params: { user_cd: formData.user_cd }
      });
      if (response.data.duplicate) {
        alert('ユーザーコードが重複しています。');
        const userCdInput = document.getElementById('txtUserCd');
        if (userCdInput) {
          userCdInput.focus();
        }
        return;
      }
    } catch (err) {
      alert('重複チェックに失敗しました。');
      return;
    }

    onSubmit(formData);
  };

  return (
    <form onSubmit={handleSubmit} className="standard-form">
      <h3>{initialData ? '編集' : '新規登録'}</h3>
      
      <div className="form-group">
        <label>ユーザーコード <span className="required">*</span></label>
        <input 
          id="txtUserCd"
          type="text" 
          value={formData.user_cd} 
          onChange={(e) => setFormData({ ...formData, user_cd: e.target.value })} 
          onBlur={handleUserCdBlur}
        />
        {errors.user_cd && <span className="error-message" style={{ color: 'red', display: 'block', fontSize: '0.85em', marginTop: '4px' }}>{errors.user_cd}</span>}
      </div>

      <div className="form-group">
        <label>ユーザー名 <span className="required">*</span></label>
        <input 
          id="txtUserName"
          type="text" 
          value={formData.user_name} 
          onChange={(e) => setFormData({ ...formData, user_name: e.target.value })} 
        />
        {errors.user_name && <span className="error-message" style={{ color: 'red', display: 'block', fontSize: '0.85em', marginTop: '4px' }}>{errors.user_name}</span>}
      </div>

      <div className="form-group">
        <label>役割コード </label>
        <select 
          id="cmbRole"
          value={formData.role_cd || ''} 
          onChange={(e) => setFormData({ ...formData, role_cd: e.target.value })}
          style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #ccc' }}
        >
          <option value="">-- 選択してください --</option>
          {roles.map((role: any) => (
            <option key={role.role_cd} value={role.role_cd}>
              {role.role_name}
            </option>
          ))}
        </select>
      </div>

      <div className="form-group">
        <label>給与額 </label>
        <input 
          id="txtSalary"
          type="text" 
          value={formData.salary || ''} 
          onChange={(e) => setFormData({ ...formData, salary: e.target.value })} 
        />
        {errors.salary && <span className="error-message" style={{ color: 'red', display: 'block', fontSize: '0.85em', marginTop: '4px' }}>{errors.salary}</span>}
      </div>

      <div className="form-group">
        <label>年齢 </label>
        <input 
          id="txtAge"
          type="number" 
          value={formData.age || ''} 
          onChange={(e) => setFormData({ ...formData, age: e.target.value })} 
          disabled={!initialData} 
        />
      </div>

      <div className="form-group">
        <label>有効フラグ </label>
        <input 
          id="txtIsActive"
          type="text" 
          value={formData.is_active || ''} 
          onChange={(e) => setFormData({ ...formData, is_active: e.target.value })} 
          disabled={!initialData} 
        />
      </div>

      <div className="form-group">
        <label>備考 </label>
        <textarea 
          id="txtRemarks"
          value={formData.remarks || ''} 
          onChange={(e) => setFormData({ ...formData, remarks: e.target.value })} 
        />
      </div>

      <div className="form-actions">
        <button type="submit" className="btn btn-primary">保存</button>
        <button type="button" onClick={onCancel} className="btn btn-secondary">キャンセル</button>
      </div>
    </form>
  );
}
