import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import Navbar from './components/Navbar';
import DashboardLayout from './components/DashboardLayout';
import HomePage from './pages/HomePage';
import AuthPage from './pages/AuthPage';
import AcceptInvitePage from './pages/AcceptInvitePage';
import DashboardPage from './pages/DashboardPage';
import MemberDashboardPage from './pages/MemberDashboardPage';
import AssignedTasksPage from './pages/AssignedTasksPage';
import TeamPage from './pages/TeamPage';
import MessagesPage from './pages/MessagesPage';
import TransfersPage from './pages/TransfersPage';
import VaultPage from './pages/VaultPage';
import AuditLogPage from './pages/AuditLogPage';
import BillingPage from './pages/BillingPage';
import DevelopersPage from './pages/DevelopersPage';

function ProtectedRoute({ children, ownerOnly = false, memberOnly = false }) {
  const { user, isAuthenticated, loadingSession } = useAuth();
  const location = useLocation();

  if (loadingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#120B18] text-sm text-slate-500 dark:text-slate-400">
        Verifying workspace session...
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  const isOwner = user?.role === 'Owner';
  if (ownerOnly && !isOwner) {
    return <Navigate to="/member-dashboard" replace />;
  }
  if (memberOnly && isOwner) {
    return <Navigate to="/dashboard" replace />;
  }

  return <DashboardLayout>{children}</DashboardLayout>;
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
          <Routes>
            {/* Public Home Page with Reference Marketing Navbar */}
            <Route
              path="/"
              element={
                <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#120B18] dark:text-slate-100 transition-colors">
                  <Navbar />
                  <HomePage />
                </div>
              }
            />

            {/* Completely Standalone Login, Sign Up & Invite Acceptance Pages (No Navbar) */}
            <Route path="/login" element={<AuthPage defaultMode="login" />} />
            <Route path="/signup" element={<AuthPage defaultMode="register" />} />
            <Route path="/accept-invite/:token" element={<AcceptInvitePage />} />

            {/* Separate Protected Owner vs Member Dashboards */}
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute ownerOnly>
                  <DashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/member-dashboard"
              element={
                <ProtectedRoute memberOnly>
                  <MemberDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/assigned-tasks"
              element={
                <ProtectedRoute memberOnly>
                  <AssignedTasksPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/team"
              element={
                <ProtectedRoute>
                  <TeamPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/messages"
              element={
                <ProtectedRoute>
                  <MessagesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/transfers"
              element={
                <ProtectedRoute>
                  <TransfersPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/vault"
              element={
                <ProtectedRoute>
                  <VaultPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/audit-logs"
              element={
                <ProtectedRoute ownerOnly>
                  <AuditLogPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/billing"
              element={
                <ProtectedRoute ownerOnly>
                  <BillingPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/developers"
              element={
                <ProtectedRoute ownerOnly>
                  <DevelopersPage />
                </ProtectedRoute>
              }
            />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
