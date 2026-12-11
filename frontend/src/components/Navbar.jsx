import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, LogOut, Moon, Sun, User } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';

const PUBLIC_LINKS = [
  { id: 'features', label: 'Features' },
  { id: 'pricing', label: 'Pricing' },
  { id: 'integrations', label: 'Integrations' },
  { id: 'resources', label: 'Resources' },
];

export default function Navbar() {
  const { isDark, toggleTheme } = useTheme();
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [activeSection, setActiveSection] = useState(null);

  useEffect(() => {
    if (location.pathname !== '/') {
      setActiveSection(null);
      return undefined;
    }

    const handleScroll = () => {
      const scrollY = window.scrollY;
      if (scrollY < 260) {
        setActiveSection(null);
        return;
      }
      let current = null;
      for (const { id } of PUBLIC_LINKS) {
        const el = document.getElementById(id);
        if (el) {
          const rect = el.getBoundingClientRect();
          if (rect.top <= 180) {
            current = id;
          }
        }
      }
      if (current) {
        setActiveSection(current);
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [location.pathname]);

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  const scrollToSection = (e, id) => {
    e.preventDefault();
    setActiveSection(id);
    if (location.pathname !== '/') {
      navigate('/');
      setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 100);
      return;
    }
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-white/10 bg-white/85 dark:bg-[#120B18]/85 backdrop-blur-md no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
        {/* Brand: PAYPULSE only — clicking returns to top of Home Page */}
        <Link
          to="/"
          onClick={() => {
            setActiveSection(null);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="flex items-center gap-2 group shrink-0"
        >
          <span className="font-extrabold text-sm sm:text-base tracking-wider uppercase text-slate-900 dark:text-white group-hover:text-amber-600 dark:group-hover:text-[#D9F94C] transition-colors">
            PAYPULSE
          </span>
        </Link>

        {/* Center Navigation Links */}
        <nav className="hidden md:flex items-center gap-3">
          {PUBLIC_LINKS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={(e) => scrollToSection(e, item.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-all cursor-pointer ${
                  isActive
                    ? 'bg-[#D9F94C] text-[#120B18] font-semibold shadow-md shadow-[#D9F94C]/20'
                    : 'text-slate-600 dark:text-slate-300 hover:text-amber-600 dark:hover:text-[#D9F94C] hover:bg-amber-400/10 dark:hover:bg-[#D9F94C]/10 active:bg-[#D9F94C] active:text-[#120B18]'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="inline-flex items-center justify-center w-9 h-9 rounded-full border border-slate-200 dark:border-white/15 bg-slate-100 hover:bg-slate-200 dark:bg-white/5 dark:hover:bg-white/10 text-slate-700 dark:text-slate-200 transition-colors"
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-amber-300" />
            ) : (
              <Moon className="w-4 h-4 text-slate-700" />
            )}
          </button>

          {isAuthenticated ? (
            <div className="flex items-center gap-2">
              <Link
                to={user?.role === 'Owner' ? '/dashboard' : '/member-dashboard'}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-semibold bg-[#D9F94C] hover:bg-[#e5ff6e] text-[#120B18] shadow-md shadow-[#D9F94C]/15 transition-all"
              >
                <LayoutDashboard className="w-3.5 h-3.5" />
                {user?.role === 'Owner' ? 'Owner Dashboard' : 'Member Dashboard'}
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-slate-300 dark:border-white/15 bg-slate-100 dark:bg-white/10 hover:bg-rose-500/10 hover:text-rose-600 dark:hover:text-rose-400 text-slate-700 dark:text-slate-200 text-xs font-medium transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                to="/login"
                className="px-4 py-2 rounded-full text-xs font-medium border border-slate-300 dark:border-white/15 bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-800 dark:text-white transition-colors"
              >
                Log In
              </Link>
              <Link
                to="/signup"
                className="px-4 py-2 rounded-full text-xs font-semibold bg-[#D9F94C] hover:bg-[#e5ff6e] text-[#120B18] shadow-md shadow-[#D9F94C]/15 transition-all"
              >
                Get Started
              </Link>
              <Link
                to="/login"
                aria-label="Account Login"
                className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded-full text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
              >
                <User className="w-4 h-4" />
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Quick Section Strip */}
      <div className="md:hidden border-t border-slate-200/70 dark:border-white/10 px-4 py-2 flex items-center justify-around bg-slate-50/90 dark:bg-[#170F20]">
        {PUBLIC_LINKS.map((item) => {
          const isActive = activeSection === item.id;
          return (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={(e) => scrollToSection(e, item.id)}
              className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                isActive
                  ? 'bg-[#D9F94C] text-[#120B18] font-semibold'
                  : 'text-slate-600 dark:text-slate-300 hover:text-[#D9F94C]'
              }`}
            >
              {item.label}
            </a>
          );
        })}
      </div>
    </header>
  );
}
