import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import ThemeToggle from './ThemeToggle'; 
import SnowCap from './SnowCap';
import { MenuIcon, SnowflakeIcon, XIcon } from './icons';

interface HeaderProps {
  isDarkMode: boolean;
  toggleTheme: () => void;
  snowEnabled: boolean;
  toggleSnow: () => void;
}

const Header: React.FC<HeaderProps> = ({ isDarkMode, toggleTheme, snowEnabled, toggleSnow }) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isDriveExpanded, setIsDriveExpanded] = useState(true);
  const location = useLocation();
  const inactivityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isDrivePage = location.pathname === '/drive';

  // Smooth scroll helper for logo and active nav links
  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: 'smooth',
    });
  };

  // Handles clicking on navigation links
  const handleNavClick = (path: string) => {
    setIsMenuOpen(false);

    // If already on the clicked page, smooth scroll to the top
    if (location.pathname === path || (path === '/' && location.pathname === '/')) {
      scrollToTop();
    } else {
      setTimeout(() => {
        window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
      }, 50);
    }
  };

  // Auto-fold timer logic ONLY active on the Drive page
  useEffect(() => {
    if (!isDrivePage) {
      setIsDriveExpanded(true);
      return;
    }

    const resetInactivityTimer = () => {
      setIsDriveExpanded(true);
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current);
      }
      inactivityTimerRef.current = setTimeout(() => {
        setIsDriveExpanded(false);
      }, 3500); // Folds into circle after 3.5s of inactivity
    };

    resetInactivityTimer();

    window.addEventListener('mousemove', resetInactivityTimer);
    window.addEventListener('scroll', resetInactivityTimer);
    window.addEventListener('click', resetInactivityTimer);
    window.addEventListener('keydown', resetInactivityTimer);

    return () => {
      if (inactivityTimerRef.current) {
        clearTimeout(inactivityTimerRef.current);
      }
      window.removeEventListener('mousemove', resetInactivityTimer);
      window.removeEventListener('scroll', resetInactivityTimer);
      window.removeEventListener('click', resetInactivityTimer);
      window.removeEventListener('keydown', resetInactivityTimer);
    };
  }, [isDrivePage]);

  const navItems = [
    { name: 'About', path: '/about' },
    { name: 'Projects', path: '/projects' },
    { name: 'Social Life', path: '/social-life' },
    { name: 'Services', path: '/services' },
    { name: 'Blogs', path: '/blogs' },
  ];

  return (
    <header className="fixed top-0 left-0 right-0 z-50 bg-transparent transition-all duration-300 pt-4 sm:pt-6 px-4 sm:px-10 md:px-12 lg:px-16 xl:px-20 pointer-events-none">
      
      {/* DRIVE PAGE FOLDED STATE (CIRCULAR FAVICON BUTTON) */}
      {isDrivePage && !isDriveExpanded ? (
        <div className="flex justify-center pointer-events-auto">
          <button
            onClick={() => setIsDriveExpanded(true)}
            className="w-12 h-12 rounded-full bg-black/80 dark:bg-white/10 backdrop-blur-md border border-white/20 shadow-2xl flex items-center justify-center hover:scale-110 active:scale-95 transition-all duration-300 group"
            title="Open Navigation"
            aria-label="Open Navigation Menu"
          >
            <span className="text-theme-red font-black text-lg group-hover:rotate-12 transition-transform">
              AK
            </span>
          </button>
        </div>
      ) : (
        /* STANDARD FLOATING GLASS PILL (ALWAYS ON OTHER PAGES, FOLDS ON DRIVE PAGE) */
        <div className="relative max-w-[1440px] mx-auto h-16 md:h-20 flex items-center justify-between px-4 sm:px-8 md:px-10 lg:px-16 xl:px-20 
                        bg-white/10 dark:bg-black/20 backdrop-blur-md 
                        border border-white/20 dark:border-white/10 
                        rounded-full shadow-lg transition-all duration-500 pointer-events-auto">
          <SnowCap variant="header" enabled={snowEnabled} />
          
          {/* 1. LOGO / BRAND NAME */}
          <div className="flex-shrink-0">
            <Link 
              to="/" 
              onClick={() => handleNavClick('/')}
              className="font-bold text-lg sm:text-2xl hover:text-theme-red dark:hover:text-theme-red transition-colors"
            >
              ABHAY KISHOR
            </Link>
          </div>

          {/* 2. DESKTOP NAV */}
          <nav className="hidden lg:flex items-center gap-6 xl:gap-8">
            {navItems.map((item) => (
              <Link 
                key={item.name} 
                to={item.path} 
                onClick={() => handleNavClick(item.path)}
                className="text-sm xl:text-base font-bold uppercase tracking-widest whitespace-nowrap hover:text-theme-red dark:hover:text-theme-red transition-colors"
              >
                {item.name}
              </Link>
            ))}
          </nav>

          {/* Right Side Actions */}
          <div className="flex items-center gap-2 sm:gap-4">
            
            {/* 3. CONTACT BUTTON */}
            <div className="hidden md:block">
              <Link 
                to="/contact" 
                onClick={() => handleNavClick('/contact')}
                className="px-6 py-2 rounded-full bg-white text-black font-bold text-xs uppercase tracking-widest hover:bg-theme-red hover:text-white transition-all shadow-md"
              >
                Contact
              </Link>
            </div>

            {/* Hamburger Menu (Mobile/Tablet) */}
            <button
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="lg:hidden py-1 px-3 rounded-full border border-white/20 font-semibold hover:bg-white/10 transition-colors flex-shrink-0 text-light-text dark:text-dark-text"
              aria-label="Toggle menu"
            >
              {isMenuOpen ? <XIcon className="w-5 h-5" /> : <MenuIcon className="w-5 h-5" />}
            </button>

            {/* Snow Toggle & Theme Toggle */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleSnow}
                aria-label={snowEnabled ? 'Turn off snowfall' : 'Turn on snowfall'}
                aria-pressed={snowEnabled}
                title={snowEnabled ? 'Let it snow: ON' : 'Let it snow: OFF'}
                className={`relative z-10 px-2 py-1 rounded-full text-base sm:text-lg transition-all duration-300 ease-in-out hover:scale-110 ${
                  snowEnabled
                    ? 'bg-slate-200 dark:bg-slate-700 text-sky-600 dark:text-sky-200 ring-1 ring-sky-400/40'
                    : 'bg-gray-200/80 dark:bg-gray-800/80 text-gray-500 dark:text-gray-400'
                }`}
              >
                <SnowflakeIcon className="w-5 h-5" />
              </button>
              <ThemeToggle isDarkMode={isDarkMode} toggleTheme={toggleTheme} variant="relative" />
            </div>

          </div>
        </div>
      )}
      
      {/* Mobile Menu */}
      {isMenuOpen && (
        <div className="lg:hidden fixed top-24 left-4 right-4 z-30 bg-white/90 dark:bg-dark-bg/90 backdrop-blur-xl rounded-3xl border border-white/20 shadow-2xl overflow-hidden pointer-events-auto">
          <nav className="flex flex-col px-6 py-8 space-y-6">
            {[...navItems, { name: 'Contact', path: '/contact' }].map((item) => (
              <Link 
                key={item.name} 
                to={item.path} 
                onClick={() => handleNavClick(item.path)}
                className="text-xl font-bold uppercase tracking-tight hover:text-theme-red dark:hover:text-theme-red transition-colors text-light-text dark:text-dark-text"
              >
                {item.name}
              </Link>
            ))}
          </nav>
        </div>
      )}
    </header>
  );
};

export default Header;
