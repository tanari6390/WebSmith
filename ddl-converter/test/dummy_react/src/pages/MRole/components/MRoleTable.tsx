import React from 'react';

interface MRoleTableProps {
  data: any[];
  onEdit: (item: any) => void;
  onDelete: (id: any) => void;
}

export function MRoleTable({ data, onEdit, onDelete }: MRoleTableProps) {
  return (
    <table className="standard-table">
      <thead>
        <tr>
          <th>役割コード</th>
          <th>役割名</th>
          <th>created_at</th>
          <th>updated_at</th>
          <th>アクション</th>
        </tr>
      </thead>
      <tbody>
        {data.map((item, idx) => (
          <tr key={item.id || idx}>
            <td>{item.role_cd}</td>
            <td>{item.role_name}</td>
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
            <td colSpan={5} className="text-center">データがありません</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}
