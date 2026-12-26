import React, { Suspense, lazy, useState, useEffect, useRef, useCallback } from 'react';
import { Routes, Route, useLocation } from 'react-router-dom';
import Header from './components/Header';
import Hero from './components/Hero';
import Services from './components/Services';
import Projects from './components/Projects';
import About from './components/About';
import Softwares from './components/Softwares';
import SocialLife from './components/SocialLife';
import Faq from './components/Faq';
import Blog from './components/Blog';
import Contact from './components/Contact';
import CurtainCall from './components/CurtainCall';
import Footer from './components/Footer';
import ScrollToTop from './components/ScrollToTop';
import SnowEffect from './components/SnowEffect';
import {
  DEFAULT_SNOW_SETTINGS,
  SnowContext,
  SnowSettings,
  SnowSurfaceEntry,
} from './components/SnowContext';

// Lazy-load non-home route pages and off-screen Chatbot overlay for faster cold initial load
const AboutPage = lazy(() => import('./components/AboutPage'));
const ProjectsPage = lazy(() => import('./components/ProjectsPage'));
const ProjectDetailPage = lazy(() => import('./components/ProjectDetailPage'));
const SocialLifePage = lazy(() => import('./components/SocialLifePage'));
const ServicesPage = lazy(() => import('./components/ServicesPage'));
const BlogsPage = lazy(() => import('./components/BlogsPage'));
const BlogPostPage = lazy(() => import('./components/BlogPostPage'));
const ContactPage = lazy(() => import('./components/ContactPage'));
const DrivePage = lazy(() => import('./components/DrivePage'));
const TermsPage = lazy(() => import('./components/TermsPage'));
const PrivacyPage = lazy(() => import('./components/PrivacyPage'));
const Chatbot = lazy(() => import('./components/Chatbot'));

const RouteFallback: React.FC = () => (
  <div className="min-h-[40vh] w-full flex items-center justify-center" aria-busy="true" />
);


// Standardized equal vertical padding while preserving initial side paddings (px-7 sm:px-8 md:px-12 lg:px-16)
const sectionSpacing =
  'py-12 sm:py-16 md:py-15 px-7 sm:px-8 md:px-12 lg:px-16';

// Preserved initial page shell class
const pageShellClassName =
  'max-w-[1440px] mx-auto px-4 sm:px-8 md:px-12 lg:px-16 pt-24 sm:pt-28 md:pt-32';

const homeSections = [
  { key: 'hero', element: <Hero /> },
  { key: 'services', element: <Services /> },
  { key: 'projects', element: <Projects /> },
  { key: 'about', element: <About /> },
  { key: 'softwares', element: <Softwares /> },
  { key: 'social-life', element: <SocialLife /> },
  { key: 'faq', element: <Faq /> },
  { key: 'blog', element: <Blog /> },
  { key: 'contact', element: <Contact /> },
  { key: 'curtain-call', element: <CurtainCall /> },
];

const HomePage: React.FC = () => (
  <main className="w-full flex flex-col">
    {homeSections.map(({ key, element }, index) => (
      <div 
        key={key} 
        className={index === 0 ? `${sectionSpacing} !pt-0` : sectionSpacing}
      >
        {element}
      </div>
    ))}
  </main>
);

const App: React.FC = () => {
  const [isDarkMode, setIsDarkMode] = useState(false);
  const [snowEnabled, setSnowEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = localStorage.getItem('snowEnabled');
    if (saved !== null) return saved === 'true';
    const prefersReducedMotion =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return !prefersReducedMotion;
  });
  const [snowSettings, setSnowSettings] = useState<SnowSettings>(() => {
    if (typeof window === 'undefined') return DEFAULT_SNOW_SETTINGS;
    try {
      const saved = localStorage.getItem('snowSettings');
      if (saved) {
        return { ...DEFAULT_SNOW_SETTINGS, ...JSON.parse(saved) };
      }
    } catch {
      // ignore corrupted storage
    }
    return DEFAULT_SNOW_SETTINGS;
  });
  const [controlsOpen, setControlsOpen] = useState(false);
  const [fillSignal, setFillSignal] = useState(0);
  const [clearSignal, setClearSignal] = useState(0);
  const surfacesRef = useRef<Map<string, SnowSurfaceEntry>>(new Map());
  const location = useLocation();
  
  const isDrivePage = location.pathname === '/drive';

  const toggleSnow = useCallback(() => {
    setSnowEnabled((prev) => {
      const next = !prev;
      localStorage.setItem('snowEnabled', String(next));
      return next;
    });
  }, []);

  const updateSettings = useCallback((partial: Partial<SnowSettings>) => {
    setSnowSettings((prev) => {
      const next = { ...prev, ...partial };
      localStorage.setItem('snowSettings', JSON.stringify(next));
      return next;
    });
  }, []);

  const triggerFillNow = useCallback(() => {
    setFillSignal((n) => n + 1);
  }, []);

  const triggerClear = useCallback(() => {
    setClearSignal((n) => n + 1);
  }, []);

  const registerSurface = useCallback((entry: SnowSurfaceEntry) => {
    surfacesRef.current.set(entry.id, entry);
  }, []);

  const unregisterSurface = useCallback((id: string) => {
    surfacesRef.current.delete(id);
  }, []);

  useEffect(() => {
    const savedTheme = localStorage.getItem('theme');
    const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (savedTheme === 'dark' || (!savedTheme && prefersDark)) {
      document.documentElement.classList.add('dark');
      setIsDarkMode(true);
    } else {
      document.documentElement.classList.remove('dark');
      setIsDarkMode(false);
    }
  }, []);

  const toggleTheme = () => {
    if (isDarkMode) {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    } else {
      document.documentElement.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    }
    setIsDarkMode(!isDarkMode);
  };

      // 1. Standalone Fullscreen Render for Drive Page
        if (isDrivePage) {
          return (
            <div className="w-screen h-screen overflow-hidden bg-black">
              <ScrollToTop />
              <Suspense fallback={<div className="w-screen h-screen bg-black" />}>
                <Routes>
                  <Route path="/drive" element={<DrivePage />} />
                </Routes>
              </Suspense>
            </div>
          );
        }

        // 2. Standard Shell Render for All Other Pages
        return (
          <SnowContext.Provider
            value={{
              snowEnabled,
              toggleSnow,
              settings: snowSettings,
              updateSettings,
              controlsOpen,
              setControlsOpen,
              fillSignal,
              clearSignal,
              triggerFillNow,
              triggerClear,
              registerSurface,
              unregisterSurface,
            }}
          >
            <div className="bg-white dark:bg-dark-bg text-light-text dark:text-dark-text font-poppins transition-colors duration-400 ease-in-out overflow-x-hidden">
              <ScrollToTop />
              <SnowEffect
                enabled={snowEnabled}
                isDarkMode={isDarkMode}
                settings={snowSettings}
                surfacesRef={surfacesRef}
                fillSignal={fillSignal}
                clearSignal={clearSignal}
              />

      {/* Header with Theme Switcher & Snow Toggle */}
      <Header
        isDarkMode={isDarkMode}
        toggleTheme={toggleTheme}
        snowEnabled={snowEnabled}
        toggleSnow={toggleSnow}
      />

      <div className={pageShellClassName}>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/" element={<HomePage />} /> 
            <Route path="/about" element={<AboutPage />} />
            <Route path="/projects" element={<ProjectsPage />} />
            <Route path="/projects/:slug" element={<ProjectDetailPage />} />
            <Route path="/social-life" element={<SocialLifePage />} />
            <Route path="/services" element={<ServicesPage />} />
            <Route path="/blogs" element={<BlogsPage />} />
            <Route path="/blogs/:id" element={<BlogPostPage />} />
            <Route path="/contact" element={<ContactPage />} />
            <Route path="/drive" element={<DrivePage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/privacy" element={<PrivacyPage />} />
          </Routes>
        </Suspense>
      </div>
      <Footer />
      <Suspense fallback={null}>
        <Chatbot />
      </Suspense>
            </div>
          </SnowContext.Provider>
        );
};

export default App;