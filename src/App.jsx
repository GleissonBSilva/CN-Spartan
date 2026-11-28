import { useEffect } from 'react';
import { HashRouter as Router, Route, Routes, useNavigate, useLocation, Navigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import ParentComponent from './pages/Home/ParentComponent';
import HomePage from './pages/Home/HomePage';
import Movie from './pages/Home/Movie/Movie';
import Series from './pages/Home/TV/Series';
import SearchPage from './pages/Home/SearchPage';
import MovieDetails from './pages/Home/Movie/MovieDetails';
import TvDetails from './pages/Home/TV/TvDetails';
import WatchlistPage from './pages/Home/WatchlistPage';
import ResetPasswordPage from './pages/Home/ResetPasswordPage';
import EmailVerificationPage from './pages/Home/EmailVerificationPage';
import PersonPage from './pages/Home/Person/PersonPage';
import AuthActionPage from './pages/Home/AuthActionPage';
import LiveTvPage from './pages/Home/LiveTV/LiveTvPage';
import OriginalsPage from './pages/Home/Originals/OriginalsPage';
import AdminDashboard from './pages/Admin/AdminDashboard';
import AccountPage from './pages/Home/AccountPage';
import ForceUpdateModal from './components/ForceUpdateModal';
import { useAppUpdateGuard } from './hooks/useAppUpdateGuard';

// Handles TV Remote Control (Back button, Escape, Return)
function TvNavigationHandler() {
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    let backListener;
    if (Capacitor.isNativePlatform()) {
      import('@capacitor/app').then(({ App: CapApp }) => {
        try {
          backListener = CapApp.addListener('backButton', () => {
            if (location.pathname !== '/' && location.pathname !== '') {
              navigate(-1);
            } else {
              CapApp.exitApp();
            }
          });
        } catch {
          // Native fallback
        }
      }).catch(() => {});
    }

    const handleKeyDown = (e) => {
      if (e.key === 'Escape' || e.key === 'BrowserBack' || e.key === 'GoBack') {
        const isFullscreenActive = Boolean(
          document.fullscreenElement ||
          document.webkitFullscreenElement ||
          document.mozFullScreenElement ||
          document.msFullscreenElement ||
          document.querySelector('.is-css-fullscreen')
        );
        if (isFullscreenActive) {
          return;
        }
        if (location.pathname !== '/' && location.pathname !== '') {
          e.preventDefault();
          navigate(-1);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      if (backListener && typeof backListener.then === 'function') {
        backListener.then(l => l.remove());
      }
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [location.pathname, navigate]);

  return null;
}

function App() {
  const { isBlocked, blockReason, appConfig, recheck } = useAppUpdateGuard();

  return (
    <Router>
      <TvNavigationHandler />
      {isBlocked && (
        <ForceUpdateModal
          reason={blockReason}
          config={appConfig}
          onRecheck={recheck}
        />
      )}
      {!isBlocked && appConfig?.globalBroadcastMessage && (
        <div className="fixed top-0 left-0 right-0 z-[9999] bg-gradient-to-r from-purple-900/95 via-red-900/95 to-purple-900/95 border-b border-red-500/40 text-white text-xs font-bold py-1.5 px-4 text-center shadow-lg backdrop-blur-md">
          📢 {appConfig.globalBroadcastMessage}
        </div>
      )}
      <Routes>
        <Route path="/admin" element={<AdminDashboard defaultTab="overview" />} />
        <Route path="/admin/users" element={<AdminDashboard defaultTab="users" />} />
        <Route path="/admin/requests" element={<AdminDashboard defaultTab="requests" />} />
        <Route path="/admin/finance" element={<AdminDashboard defaultTab="finance" />} />
        <Route path="/admin/plans" element={<AdminDashboard defaultTab="plans" />} />
        <Route path="/admin/security" element={<AdminDashboard defaultTab="security" />} />
        <Route path="/admin/apk" element={<AdminDashboard defaultTab="security" />} />
        <Route element={<ParentComponent />}>
          <Route index element={<HomePage />} />
          <Route path="/movies" element={<Movie />} />
          <Route path="/movies/:genreSlug" element={<Movie />} />
          <Route path="/movies/:genreSlug/:sortSlug" element={<Movie />} />
          <Route path="/series" element={<Series />} />
          <Route path="/series/:genreSlug" element={<Series />} />
          <Route path="/series/:genreSlug/:sortSlug" element={<Series />} />
          <Route path="/tv-ao-vivo" element={<LiveTvPage />} />
          <Route path="/originais" element={<OriginalsPage />} />
          <Route path="/movies/watch/:slug" element={<MovieDetails />} />
          <Route path="/series/watch/:slug" element={<TvDetails />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/person/:id/:slug" element={<PersonPage />} />
          <Route path="/watchlist" element={<WatchlistPage />} />
          <Route path="/minha-conta" element={<AccountPage />} />
          <Route path="/conta" element={<AccountPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />
          <Route path="/verify-email" element={<EmailVerificationPage />} />
          <Route path="/auth-action" element={<AuthActionPage />} />
          {/* Legacy detail URLs (auto-canonicalized in page components) */}
          <Route path="/movie/:slug" element={<MovieDetails />} />
          <Route path="/tv/:slug" element={<TvDetails />} />
        </Route>
        {/* Fallback route to prevent blank screen in WebViews / file:// / unknown paths */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <Analytics />
      <SpeedInsights />
    </Router>
  );
}

export default App;
