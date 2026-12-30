import { useCallback, useEffect, useState } from 'react';
import { errorMessage } from '../api/client';

interface LoadState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
}

/** Tải dữ liệu khi `load` đổi. Kết quả của lần tải cũ bị bỏ qua. `load` phải được bọc bằng useCallback. */
export function useLoad<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<LoadState<T>>({ data: null, error: null, loading: true });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState((previous) => ({ ...previous, error: null, loading: true }));
    load(controller.signal).then(
      (data) => !controller.signal.aborted && setState({ data, error: null, loading: false }),
      (error) => !controller.signal.aborted && setState({ data: null, error: errorMessage(error), loading: false }),
    );
    return () => controller.abort();
  }, [load, attempt]);

  const reload = useCallback(() => setAttempt((value) => value + 1), []);
  const setData = useCallback((data: T) => setState({ data, error: null, loading: false }), []);
  return { ...state, reload, setData };
}
