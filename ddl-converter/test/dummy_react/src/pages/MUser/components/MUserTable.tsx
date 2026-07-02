import React from 'react';

interface MUserTableProps {
  data: any[];
  onEdit: (item: any) => void;
  onDelete: (id: any) => void;
}

export function MUserTable({ data, onEdit, onDelete }: MUserTableProps) {
  return (
    <table className="standard-table">
      <thead>
        <tr>
          <th>ユーザーコード</th>
          <th>ユーザー名</th>
          <th>役割コード</th>
          <th>給与額</th>
          <th>年齢</th>
          <th>有効フラグ</th>
          <th>備考</th>
          <th>created_at</th>
          <th>updated_at</th>
          <th>アクション</th>
        </tr>
      </thead>
      <tbody>
        {data.map((item, idx) => (
          <tr key={item.id || idx}>
            <td>{item.user_cd}</td>
            <td>{item.user_name}</td>
            <td>{item.role_cd}</td>
            <td>{item.salary}</td>
            <td>{item.age}</td>
            <td>{item.is_active}</td>
            <td>{item.remarks}</td>
            <td>{item.created_at}</td>
            <td>{item.updated_at}</td>
            <td>
              <button onClick={() => onEdit(item)} className="btn-sm btn-edit">編集</button>
              <button onClick={() => onDelete(item.id)} className="btn-sm btn-delete">削除</button>
            </td>
          </tr>
        ))}
        {data.length === 0 && (
          <tr>
            <td colSpan={10} className="text-center">データがありません</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
