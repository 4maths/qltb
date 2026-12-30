import { StrictMode, useSyncExternalStore } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Navigate, Outlet, Route, Routes } from 'react-router';
import { sessionStore } from './api/session';
import { EquipmentDetailPage } from './pages/EquipmentDetailPage';
import { EquipmentFormPage } from './pages/EquipmentFormPage';
import { EquipmentListPage } from './pages/EquipmentListPage';
import { IncidentDetailPage } from './pages/IncidentDetailPage';
import { IncidentListPage } from './pages/IncidentListPage';
import { LoginPage } from './pages/LoginPage';
import './styles.css';

function Layout({ fullName }: { fullName: string }) {
  return (
    <>
      <header className="topbar">
        <Link className="brand" to="/equipment">Quản lý thiết bị</Link>
        <nav>
          <NavLink to="/equipment">Thiết bị</NavLink>
          <NavLink to="/incidents">Phiếu báo hỏng</NavLink>
        </nav>
        <span className="topbar-user">{fullName}</span>
        <button type="button" className="button" onClick={() => sessionStore.end('logout')}>Đăng xuất</button>
      </header>
      <main className="content"><Outlet /></main>
    </>
  );
}

const NotFound = () => (
  <div className="state"><p>Không tìm thấy trang này.</p><Link to="/equipment">Về danh mục thiết bị</Link></div>
);

function App() {
  const session = useSyncExternalStore(sessionStore.subscribe, sessionStore.get);
  // Giữ nguyên địa chỉ khi hết phiên: đăng nhập lại xong sẽ về đúng trang đang xem.
  if (!session) return <LoginPage />;
  return (
    <Routes>
      <Route element={<Layout fullName={session.user.fullName} />}>
        <Route index element={<Navigate to="/equipment" replace />} />
        <Route path="equipment" element={<EquipmentListPage />} />
        <Route path="equipment/new" element={<EquipmentFormPage />} />
        <Route path="equipment/:id" element={<EquipmentDetailPage />} />
        <Route path="equipment/:id/edit" element={<EquipmentFormPage />} />
        <Route path="incidents" element={<IncidentListPage />} />
        <Route path="incidents/:id" element={<IncidentDetailPage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename="/admin"><App /></BrowserRouter>
  </StrictMode>,
);
