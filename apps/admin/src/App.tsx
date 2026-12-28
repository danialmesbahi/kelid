import './cleanPath';
import { createBrowserRouter, RouterProvider, useLocation } from 'react-router';
import { AuthProvider, useAuth } from './auth';
import { ToastProvider } from './ui';
import { adminPath } from './adminRoutes';
import { NotFound } from './NotFound';
import { Login } from './Login';
import { Managers } from './ManagerPage';
import { Shell } from './Shell';
import { Offices } from './pages/Offices';
import { OfficePage } from './pages/OfficePage';
import { Payments } from './pages/Payments';
import { Plans } from './pages/Plans';
import { Beta } from './pages/Beta';
import { TicketPage, Tickets } from './pages/Tickets';

/** بی ورود فقط صفحه ورود؛ هیچ داده‌ای پیش از آن از سرور خواسته نمی‌شود. */
function Gate() {
  const { admin } = useAuth();
  const { pathname } = useLocation();
  if (!adminPath.test(pathname)) return <NotFound />;
  if (!admin) return <Login />;
  return (
    <ToastProvider>
      <Shell />
    </ToastProvider>
  );
}

const router = createBrowserRouter([
  {
    element: <Gate />,
    children: [
      { index: true, element: <Offices /> },
      { path: 'offices/:id', element: <OfficePage /> },
      { path: 'payments', element: <Payments /> },
      { path: 'plans', element: <Plans /> },
      { path: 'tickets', element: <Tickets /> },
      { path: 'tickets/:office/:id', element: <TicketPage /> },
      { path: 'managers', element: <Managers /> },
      { path: 'mag', lazy: async () => ({ Component: (await import('./mag/Magazine')).Magazine }) },
      { path: 'mag/:id', lazy: async () => ({ Component: (await import('./mag/EditorRoute')).MagEditor }) },
      { path: 'beta', element: <Beta /> },
    ],
  },
  { path: '*', element: <NotFound /> },
]);

export function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  );
}
