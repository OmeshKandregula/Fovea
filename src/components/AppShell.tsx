import { Link, useLocation } from 'react-router-dom';
import { Library, Home, BarChart3, Settings as SettingsIcon, Flame, Users } from 'lucide-react';
import { useStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import { useEffect } from 'react';

const items = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/library', label: 'Library', icon: Library },
  { to: '/rooms', label: 'Rooms', icon: Users },
  { to: '/stats', label: 'Stats', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const streak = useStore(s => s.streak);
  const theme = useStore(s => s.settings.theme);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const isReader = pathname.startsWith('/read/');
  if (isReader) return <>{children}</>;

  return (
    <div className="min-h-screen bg-background text-foreground safe-x">
      <header className="sticky top-0 z-30 backdrop-blur-xl bg-background/70 border-b border-border safe-top">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-gradient-primary shadow-glow grid place-items-center">
              <span className="text-primary-foreground font-bold">F</span>
            </div>
            <span className="font-semibold tracking-tight">FocusFlow</span>
          </Link>
          <nav className="hidden md:flex items-center gap-1">
            {items.map(({ to, label, icon: Icon }) => (
              <Link key={to} to={to}
                className={cn('px-3 py-2 rounded-lg text-sm flex items-center gap-2 transition-colors',
                  pathname === to ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-secondary/50')}>
                <Icon className="w-4 h-4" />{label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-gradient-flame text-accent-foreground shadow-soft">
            <Flame className="w-4 h-4" />
            <span className="font-semibold text-sm">{streak.count}</span>
          </div>
        </div>
      </header>
      <main className="max-w-6xl mx-auto px-6 py-8 pb-24 md:pb-8">{children}</main>
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 backdrop-blur-xl bg-background/80 border-t border-border safe-bottom">
        <div className="flex items-center justify-around py-2">
          {items.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to}
              className={cn('flex flex-col items-center gap-0.5 px-3 py-1.5 text-xs',
                pathname === to ? 'text-primary' : 'text-muted-foreground')}>
              <Icon className="w-5 h-5" />{label}
            </Link>
          ))}
        </div>
      </nav>
    </div>
  );
}
