import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Library, Home, BarChart3, Settings as SettingsIcon, Users, Play } from 'lucide-react';
import { useStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import { useEffect } from 'react';

const items = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/library', label: 'Library', icon: Library },
  { to: '/rooms', label: 'Rooms', icon: Users },
  { to: '/stats', label: 'Stats', icon: BarChart3 },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const documents = useStore(s => s.documents);
  const resume = [...documents]
    .filter(d => (d.position ?? 0) > 0 && d.position < d.wordCount)
    .sort((a, b) => (b.lastReadAt ?? b.createdAt) - (a.lastReadAt ?? a.createdAt))[0];

  // Force dark — design is dark-only editorial
  useEffect(() => {
    document.documentElement.classList.add('dark');
    if (useStore.getState().settings.theme !== 'dark') useStore.setState(s => ({ settings: { ...s.settings, theme: 'dark' } }));
  }, []);

  const isReader = pathname.startsWith('/read/');
  if (isReader) return <>{children}</>;

  return (
    <div className="fixed inset-0 flex bg-background text-foreground safe-x">
      {/* Side rail */}
      <aside className="hidden md:flex flex-col items-center gap-1 w-[84px] h-full border-r border-hairline bg-bg-2 py-6 relative z-10">
        <Link to="/" aria-label="Fovea"
          className="w-9 h-9 rounded-lg mb-6 grid place-items-center border border-hairline-2 outline-none focus-visible:ring-1 focus-visible:ring-accent/50"
          style={{ background: 'linear-gradient(160deg, hsl(240 13% 13%), hsl(240 14% 5%))' }}>
          <span className="block w-2.5 h-2.5 rounded-full bg-accent shadow-[0_0_12px_hsl(var(--accent)/0.5),0_0_4px_hsl(var(--accent)/0.6)]" />
        </Link>
        {items.map(({ to, label, icon: Icon }) => {
          const active = pathname === to;
          return (
            <Link key={to} to={to} title={label}
              className={cn(
                'relative w-12 h-12 grid place-items-center rounded-[10px] transition-colors outline-none focus-visible:ring-1 focus-visible:ring-accent/50',
                active ? 'text-text-1' : 'text-text-2 hover:text-text-1'
              )}>
              {active && <span className="absolute -left-3 top-3.5 bottom-3.5 w-0.5 rounded bg-accent shadow-[0_0_8px_hsl(var(--accent)/0.4)]" />}
              <Icon className="w-[22px] h-[22px]" strokeWidth={1.4} />
            </Link>
          );
        })}
        <div className="flex-1" />
        <Link to="/settings" title="Settings" className={cn(
          'w-12 h-12 grid place-items-center rounded-[10px] transition-colors outline-none focus-visible:ring-1 focus-visible:ring-accent/50',
          pathname === '/settings' ? 'text-text-1' : 'text-text-2 hover:text-text-1'
        )}>
          <SettingsIcon className="w-5 h-5" strokeWidth={1.4} />
        </Link>
      </aside>

      <main className="flex-1 relative overflow-hidden">
        <div className="absolute inset-0 overflow-y-auto">
          {children}
        </div>
      </main>

      {/* Mobile bottom nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 backdrop-blur-xl bg-background/85 border-t border-hairline safe-bottom">
        <div className="flex items-center justify-around py-2">
          {[...items, { to: '/settings', label: 'Settings', icon: SettingsIcon }].map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to}
              className={cn('flex flex-col items-center gap-0.5 px-3 py-1.5 text-[10px] font-mono tracking-widest uppercase',
                pathname === to ? 'text-accent' : 'text-text-2')}>
              <Icon className="w-5 h-5" strokeWidth={1.4} />{label}
            </Link>
          ))}
        </div>
      </nav>

      {/* Global Resume FAB — one tap back into the last session at exact saved position */}
      {resume && pathname !== '/' && pathname !== '/auth' && (
        <button
          onClick={() => navigate(`/read/${resume.id}`)}
          title={`Resume "${resume.title}" at word ${resume.position.toLocaleString()}`}
          className="fixed z-40 right-5 bottom-20 md:bottom-6 inline-flex items-center gap-2.5 pl-4 pr-5 py-3 rounded-full border backdrop-blur-xl animate-fade-up group"
          style={{
            background: 'hsl(var(--surface) / 0.85)',
            borderColor: 'hsl(var(--accent) / 0.35)',
            boxShadow: '0 12px 40px -10px rgba(0,0,0,.6), 0 0 28px -8px hsl(var(--accent) / 0.4)',
          }}>
          <span className="w-7 h-7 rounded-full grid place-items-center" style={{ background: 'hsl(var(--accent))', color: 'hsl(var(--background))' }}>
            <Play className="w-3 h-3" fill="currentColor" />
          </span>
          <span className="text-left">
            <span className="block font-mono text-[9px] tracking-[0.25em] uppercase text-accent leading-none">Resume</span>
            <span className="block text-[12px] text-text-1 max-w-[180px] truncate mt-0.5">{resume.title}</span>
          </span>
        </button>
      )}
    </div>
  );
}
