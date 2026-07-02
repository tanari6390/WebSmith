import { useState, useEffect } from 'react';
import axios from 'axios';

export function useMUserApi() {
  const [dataList, setDataList] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await axios.get('/api/v1/m_users');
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
      await axios.post('/api/v1/m_users', { m_user: data });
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
      await axios.put(`/api/v1/m_users/${id}`, { m_user: data });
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
      await axios.delete(`/api/v1/m_users/${id}`);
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
