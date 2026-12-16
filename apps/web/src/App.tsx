import { createContext, useContext, useEffect, useState } from 'react';
import { prepareOffice, type OfficeState } from '@kelid/core/client';
import { createBrowserRouter, createHashRouter, RouterProvider } from 'react-router';
import { desktopRoutes } from './cleanPath';
import { clearQueries, getSyncTarget, StoreProvider, useSlow } from './data';
import { Splash } from './layout/Splash';
import { usePrefs } from './prefs';
import { Shell } from './layout/Shell';
import { ScrollMemory } from './layout/ScrollMemory';
import { useDesktopHistoryKeys } from './layout/useGoBack';
import { useModalScrollLock } from './layout/useModalScrollLock';
import { RouteError } from './layout/RouteError';
import { TodayPage } from './pages/Today';
import { FilesPage } from './pages/Files';
import { FileDetailPage } from './pages/FileDetail';
import { ClientsPage } from './pages/Clients';
import { AddPage } from './pages/Add';
import { EditClientPage, NewClientPage } from './pages/ClientForm';
import { EditListingPage } from './pages/EditListing';
import { ShowPage } from './pages/Show';
import { SettingsPage } from './pages/Settings';
import { MenuPage } from './pages/Menu';
import { CalendarPage } from './calendar/CalendarPage';
import { DealsPage } from './deals/DealsPage';
import { ReportsPage } from './reports/ReportsPage';
import { ImportPage } from './import/ImportPage';
import { SupportPage, TicketRoute } from './support/SupportPage';
import { ToastProvider } from './layout/Toasts';
import { UpdateNotice } from './pwa';
import { InstallGuide } from './InstallGuide';
import { SignupWelcome } from './welcome/GettingStarted';
import { Welcome } from './welcome/Welcome';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { SyncRunner } from './sync/SyncRunner';
import { BetaRunner } from './beta/BetaRunner';
import { Greeting } from './auth/Greeting';
import { Login } from './auth/Login';
import { OfficeSwitch } from './auth/OfficeSwitch';
import { takeJoining } from './auth/storage';
import { PlansPage } from './billing/PlansPage';
import { ReadOnlyToast, WriteGate } from './billing/LicenseUi';

type Prefs = ReturnType<typeof usePrefs>;
const PrefsContext = createContext<Prefs | null>(null);
export function usePrefsContext(): Prefs {
  const p = useContext(PrefsContext);
  if (!p) throw new Error('PrefsContext missing');
  return p;
}

// نسخهٔ ویندوز مستقیماً از فایل محلی باز می‌شود.
const createRouter = desktopRoutes ? createHashRouter : createBrowserRouter;
const router = createRouter([
  {
    // همهٔ صفحه‌ها زیر یک لایه تا جای اسکرول بین آن‌ها درست مدیریت شود
    element: <ScrollMemory />,
    // نشانی ناشناخته یا خطای فرم‌های تمام‌صفحه: صفحهٔ فارسی به جای صفحهٔ انگلیسی پیش‌فرض.
    errorElement: <RouteError full />,
    children: [
      {
        path: '/',
        element: <Shell />,
        children: [
          {
            // خطای یک صفحه فقط جای همان صفحه را می‌گیرد و نوار کناری سر جایش می‌ماند.
            errorElement: <RouteError />,
            children: [
              { index: true, element: <TodayPage /> },
              { path: 'files', element: <FilesPage /> },
              { path: 'files/:id', element: <FileDetailPage /> },
              { path: 'clients', element: <ClientsPage /> },
              { path: 'calendar', element: <CalendarPage /> },
              { path: 'deals', element: <DealsPage /> },
              { path: 'reports', element: <ReportsPage /> },
              { path: 'menu', element: <MenuPage /> },
              { path: 'settings', element: <SettingsPage /> },
              { path: 'plans', element: <PlansPage /> },
              { path: 'support', element: <SupportPage /> },
              { path: 'support/:id', element: <TicketRoute /> },
            ],
          },
          {
            // فرم‌ها برگهٔ خودشان را دارند و فقط منوی کناری کنارشان می‌ماند (Shell با bare نوار بالا را نمی‌کشد).
            // بعد از پایان اشتراک به جای فرمی که ذخیره نمی‌شود، راه تمدید را نشان می‌دهند.
            handle: { bare: true },
            errorElement: <RouteError full />,
            children: [
              { path: 'add', element: <WriteGate><AddPage /></WriteGate> },
              { path: 'import', element: <WriteGate><ImportPage /></WriteGate> },
              { path: 'clients/new', element: <WriteGate><NewClientPage /></WriteGate> },
              { path: 'clients/:id/edit', element: <WriteGate><EditClientPage /></WriteGate> },
              { path: 'files/:id/edit', element: <WriteGate><EditListingPage /></WriteGate> },
            ],
          },
        ],
      },
      // نمایش به مشتری عمداً تمام‌صفحه است، بدون منو.
      { path: '/show', element: <ShowPage /> },
    ],
  },
]);

export function App() {
  const prefs = usePrefs();
  useDesktopHistoryKeys();
  useModalScrollLock();
  return (
    <PrefsContext.Provider value={prefs}>
      <AuthProvider>
        <StoreProvider>
          <ToastProvider>
            <Gate welcomed={prefs.welcomed} />
            <UpdateNotice />
            <InstallGuide />
          </ToastProvider>
        </StoreProvider>
      </AuthProvider>
    </PrefsContext.Provider>
  );
}

const goPlans = (to: string) => void router.navigate(to, { viewTransition: true });

type OfficeCheck = { office: string } & (OfficeState | { state: 'failed' });

/**
 * دیتابیس این دستگاه مال همین دفتر است؟ تا جواب نیامده (چند میلی‌ثانیه) برنامه باز نمی‌شود،
 * تا اطلاعات دفتر دیگری حتی یک لحظه در این حساب دیده نشود.
 */
function useOfficeCheck(office: string | undefined): [OfficeCheck | null, () => void] {
  const [check, setCheck] = useState<OfficeCheck | null>(null);
  const [round, setRound] = useState(0);
  useEffect(() => {
    const target = getSyncTarget();
    setCheck(null);
    if (!office) return;
    if (!target) return setCheck({ office, state: 'failed' });
    let live = true;
    const checkOffice = async () => {
      let result = await prepareOffice(target.store, office);
      if (!live) return;
      if (result.state === 'other' && !result.pending && !result.photos && takeJoining(office)) {
        await target.store.resetLocalData(result.previous);
        clearQueries();
        target.refresh();
        result = await prepareOffice(target.store, office);
      }
      if (live) setCheck({ office, ...result });
    };
    void checkOffice().catch(() => { if (live) setCheck({ office, state: 'failed' }); });
    return () => {
      live = false;
    };
  }, [office, round]);
  return [check && check.office === office ? check : null, () => setRound((r) => r + 1)];
}

/** بدون سرور (VITE_KELID_API_URL) مثل قبل؛ با سرور، تا ورود نشده خود برنامه ساخته نمی‌شود. */
function Gate({ welcomed }: { welcomed: boolean }) {
  const { status, session } = useAuth();
  const [check, recheck] = useOfficeCheck(status === 'signedIn' ? session?.office.id : undefined);
  // صفحهٔ ورود بعد از ورود موفق تا پایان انیمیشن کنار رفتنش می‌ماند.
  const [loginOpen, setLoginOpen] = useState(false);
  const [greet, setGreet] = useState<'back' | 'hello' | 'new' | 'joined' | null>(null);
  const prefs = usePrefsContext();
  useEffect(() => {
    if (status === 'signedOut') setLoginOpen(true);
  }, [status]);
  const showLogin = status === 'signedOut' || loginOpen;
  const ready = status === 'off' || (status === 'signedIn' && check?.state === 'ok');
  const waiting = !showLogin && !ready && !check;
  const slow = useSlow(waiting);
  return (
    <>
      {waiting && slow && <Splash />}
      {!showLogin && check?.state === 'failed' && <Splash error="بررسی دفتر انجام نشد." retry={recheck} />}
      {ready && (welcomed || status === 'off') && <RouterProvider router={router} />}
      {ready && status === 'signedIn' && <SyncRunner />}
      {ready && status === 'signedIn' && <BetaRunner />}
      {ready && status === 'signedIn' && <ReadOnlyToast go={goPlans} />}
      {status === 'signedIn' && check?.state === 'other' && !showLogin && <OfficeSwitch pending={check.pending} photos={check.photos} onCleared={recheck} />}
      {showLogin && (
        <Login
          onDone={(mode) => {
            setLoginOpen(false);
            // بعد از ورود همیشه صفحهٔ امروز، نه صفحه‌ای که از آن خارج شده بود (مثلاً تنظیمات).
            void router.navigate('/', { replace: true });
            // دفتر تازه خوش‌آمد جدا دارد.
            setGreet(mode === 'login' ? 'back' : mode === 'existing' ? 'hello' : mode === 'join' ? 'joined' : null);
          }}
        />
      )}
      {ready && !showLogin && !welcomed && (session ? (
        <SignupWelcome session={session} onEnter={(guide) => {
          void router.navigate(guide ? '/?guide=1' : '/', { replace: true });
          prefs.setWelcomed(true);
        }} />
      ) : <Welcome />)}
      {greet && ready && status === 'signedIn' && !showLogin && welcomed && (
        <Greeting
          kind={greet}
          name={prefs.userName}
          office={prefs.officeName}
          onClose={() => setGreet(null)}
          onStart={() => void router.navigate('/add', { viewTransition: true })}
        />
      )}
    </>
  );
}
