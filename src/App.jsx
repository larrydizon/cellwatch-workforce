import { Toaster as SonnerToaster } from 'sonner';
import { Suspense, lazy } from 'react';
import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { BrowserRouter as Router, Route, Routes, Navigate } from 'react-router-dom';
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ProtectedRoute from '@/components/ProtectedRoute';

import AppLayout from '@/components/layout/AppLayout';

// Pages load on demand so the app shell paints immediately (important in the
// iOS WebView, where the first paint is what the user sees).
const Dashboard = lazy(() => import('@/pages/Dashboard'));
const Employees = lazy(() => import('@/pages/Employees'));
const Schedule = lazy(() => import('@/pages/Schedule'));
const Jobs = lazy(() => import('@/pages/Jobs'));
const TimeClock = lazy(() => import('@/pages/TimeClock'));
const Timesheets = lazy(() => import('@/pages/Timesheets'));
const Chat = lazy(() => import('@/pages/Chat'));
const Notifications = lazy(() => import('@/pages/Notifications'));
const Profile = lazy(() => import('@/pages/Profile'));
const Settings = lazy(() => import('@/pages/Settings'));
const CompanyProfile = lazy(() => import('@/pages/CompanyProfile'));
const Leave = lazy(() => import('@/pages/Leave'));
const AdminOverview = lazy(() => import('@/pages/AdminOverview'));
const Forms = lazy(() => import('@/pages/Forms'));
const CompanyAssistant = lazy(() => import('@/pages/CompanyAssistant'));
const LocationHistory = lazy(() => import('@/pages/LocationHistory'));
const DailyReports = lazy(() => import('@/pages/DailyReports'));
const AuditLog = lazy(() => import('@/pages/AuditLog'));
const MyForms = lazy(() => import('@/pages/MyForms'));
const Onboarding = lazy(() => import('@/pages/Onboarding'));
const OwnerConsole = lazy(() => import('@/pages/OwnerConsole'));
const OwnerUsers = lazy(() => import('@/pages/OwnerUsers'));
const OwnerDashboard = lazy(() => import('@/pages/OwnerDashboard'));
const Billing = lazy(() => import('@/pages/Billing'));
const Payroll = lazy(() => import('@/pages/Payroll'));
const Landing = lazy(() => import('@/pages/Landing'));
const Privacy = lazy(() => import('@/pages/Privacy'));
const Terms = lazy(() => import('@/pages/Terms'));
const Login = lazy(() => import('@/pages/Login'));
const Register = lazy(() => import('@/pages/Register'));
const ForgotPassword = lazy(() => import('@/pages/ForgotPassword'));
const ResetPassword = lazy(() => import('@/pages/ResetPassword'));
const Mfa = lazy(() => import('@/pages/Mfa'));

const RouteFallback = () => (
  <div className="flex items-center justify-center min-h-[60vh]">
    <div className="w-7 h-7 border-4 border-muted border-t-primary rounded-full animate-spin"></div>
  </div>
);

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError } = useAuth();

  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-4 border-muted border-t-primary rounded-full animate-spin"></div>
        </div>
      </div>
    );
  }

  // Only the "registered user" state is handled here. Login enforcement lives
  // in ProtectedRoute, which wraps every app route below.
  if (authError?.type === 'user_not_registered') {
    return <UserNotRegisteredError />;
  }

  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/mfa" element={<Mfa />} />

        <Route
          element={<ProtectedRoute unauthenticatedElement={<Navigate to="/login" replace />} />}
        >
          <Route path="/onboarding" element={<Onboarding />} />
          <Route path="/owner-console" element={<OwnerConsole />} />
          <Route path="/owner-users" element={<OwnerUsers />} />
          <Route path="/owner-dashboard" element={<OwnerDashboard />} />
          <Route element={<AppLayout />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/employees" element={<Employees />} />
            <Route path="/schedule" element={<Schedule />} />
            <Route path="/jobs" element={<Jobs />} />
            <Route path="/time-clock" element={<TimeClock />} />
            <Route path="/location-history" element={<LocationHistory />} />
            <Route path="/timesheets" element={<Timesheets />} />
            <Route path="/daily-reports" element={<DailyReports />} />
            <Route path="/audit-log" element={<AuditLog />} />
            <Route path="/chat" element={<Chat />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="/company-profile" element={<CompanyProfile />} />
            <Route path="/leave" element={<Leave />} />
            <Route path="/admin-overview" element={<AdminOverview />} />
            <Route path="/forms" element={<Forms />} />
            <Route path="/assistant" element={<CompanyAssistant />} />
            <Route path="/my-forms" element={<MyForms />} />
            <Route path="/billing" element={<Billing />} />
            <Route path="/payroll" element={<Payroll />} />
          </Route>
        </Route>

        <Route path="*" element={<PageNotFound />} />
      </Routes>
    </Suspense>
  );
};

function App() {
  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="/terms" element={<Terms />} />
              <Route path="/*" element={<AuthenticatedApp />} />
            </Routes>
          </Suspense>
        </Router>
        <Toaster />
        <SonnerToaster richColors position="top-center" closeButton />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App