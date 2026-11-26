import { useEffect, useState } from 'react';
import './App.css';

// 后端健康检查响应结构，前端按该结构读取状态。
type HealthResponse = {
  status: 'ok' | 'degraded';
  services: {
    api: 'up' | 'down';
    db: 'up' | 'down';
    redis: 'up' | 'down';
  };
};

function App() {
  // 页面展示文案：初始态 -> 成功态 / 降级态 / 故障态。
  const [label, setLabel] = useState('API: Checking...');

  useEffect(() => {
    // 组件首次挂载时执行一次探活请求。
    const run = async () => {
      try {
        // 使用环境变量配置 API 基地址，未配置时回退本地 3000。
        const apiBase = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000';

        const res = await fetch(`${apiBase}/health`);

        // 响应体断言为健康检查结构。
        const data = (await res.json()) as HealthResponse;

        // 仅当总状态为 ok 时显示 API: OK，其余显示降级。
        setLabel(data.status === 'ok' ? 'API: OK' : 'API: DEGRADED');
      } catch {
        // 网络异常或解析异常统一视为后端不可达。
        setLabel('API: DOWN');
      }
    };

    // 显式忽略 Promise，满足 lint 规则。
    void run();
  }, []);

  return <h1>{label}</h1>;
}

export default App;
