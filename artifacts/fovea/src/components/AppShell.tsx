import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Library, Home, BarChart3, Settings as SettingsIcon, Users, Play, LogOut } from 'lucide-react';
import { useStore } from '@/lib/store';
import { useAuth, useSignOut } from '@/hooks/use-auth';
import { cn } from '@/lib/utils';
import { useEffect } from 'react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const items = [
  { to: '/', label: 'Home', icon: Home },
  { to: '/library', label: 'Library', icon: Library },
  { to: '/rooms', label: 'Rooms', icon: Users },
  { to: '/stats', label: 'Stats', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: SettingsIcon },
];

function displayName(user: { name?: string; email?: string } | null) {
  return user?.name || user?.email?.split('@')[0] || 'Reader';
}

function Avatar({ name, size = 32 }: { name: string; size?: number }) {
  return (
    <span
      className="grid place-items-center rounded-full font-display font-medium shrink-0"
      style={{ width: size, height: size, fontSize: size * 0.42, background: 'hsl(var(--accent) / 0.16)', color: 'hsl(var(--accent))' }}>
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

/** Account menu: who is signed in, plus Settings and Sign out. */
function AccountMenu({ variant }: { variant: 'rail' | 'compact' | 'mobile' }) {
  const { user } = useAuth();
  const { signOut } = useSignOut();
  const navigate = useNavigate();
  const name = displayName(user);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account menu"
        className={cn(
          'flex items-center gap-2.5 rounded-xl outline-none transition-colors focus-visible:ring-1 focus-visible:ring-accent/50',
          variant === 'rail' && 'w-full px-2.5 py-2 hover:bg-foreground/[0.04] text-left',
          variant === 'compact' && 'p-1.5 hover:bg-foreground/[0.04]',
          variant === 'mobile' && 'p-1',
        )}>
        <Avatar name={name} size={variant === 'rail' ? 32 : 30} />
        {variant === 'rail' && (
          <span className="min-w-0 flex-1">
            <span className="block text-[13px] text-text-1 truncate">{name}</span>
            <span className="block text-[11px] text-text-2 truncate">{user?.email}</span>
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent side={variant === 'mobile' ? 'bottom' : 'top'} align={variant === 'mobile' ? 'end' : 'start'} className="w-60">
        <DropdownMenuLabel className="font-normal">
          <div className="text-sm text-text-1 truncate">{name}</div>
          <div className="text-xs text-text-2 truncate">{user?.email}</div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/settings')}>
          <SettingsIcon className="w-4 h-4 mr-2" /> Settings
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => { void signOut(); }} className="text-destructive focus:text-destructive">
          <LogOut className="w-4 h-4 mr-2" /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { signOut } = useSignOut();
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

  const isActive = (to: string) => (to === '/' ? pathname === '/' : pathname.startsWith(to));
  const name = displayName(user);

  return (
    <div className="fixed inset-0 flex bg-background text-foreground safe-x">
      {/* Side navigation (tablet + desktop). Compact on tablets, full width from lg. */}
      <aside className="hidden md:flex flex-col shrink-0 w-[88px] lg:w-[232px] h-full border-r border-hairline bg-bg-2 px-2 lg:px-3 relative z-10"
        style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top))', paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom))' }}>
        <Link to="/" aria-label="Fovea home"
          className="flex items-center gap-3 mx-auto lg:mx-2 mb-7 outline-none focus-visible:ring-1 focus-visible:ring-accent/50 rounded-lg">
          <span className="w-9 h-9 rounded-lg grid place-items-center border border-hairline-2 shrink-0"
            style={{ background: 'linear-gradient(160deg, hsl(240 13% 13%), hsl(240 14% 5%))' }}>
            <span className="block w-2.5 h-2.5 rounded-full bg-accent shadow-[0_0_12px_hsl(var(--accent)/0.5),0_0_4px_hsl(var(--accent)/0.6)]" />
          </span>
          <span className="hidden lg:block font-display text-xl text-text-1">Fovea</span>
        </Link>

        <nav className="flex flex-col gap-1" aria-label="Main">
          {items.map(({ to, label, icon: Icon }) => {
            const active = isActive(to);
            return (
              <Link key={to} to={to} aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex flex-col lg:flex-row items-center gap-1 lg:gap-3 rounded-xl px-2 py-2.5 lg:px-3 outline-none transition-colors focus-visible:ring-1 focus-visible:ring-accent/50',
                  active ? 'text-text-1 bg-foreground/[0.05]' : 'text-text-2 hover:text-text-1 hover:bg-foreground/[0.03]'
                )}>
                {active && <span className="absolute left-0 top-3 bottom-3 w-0.5 rounded bg-accent shadow-[0_0_8px_hsl(var(--accent)/0.4)]" />}
                <Icon className="w-5 h-5 shrink-0" strokeWidth={1.5} />
                <span className="text-[10px] lg:text-sm tracking-wide lg:tracking-normal">{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex-1" />

        {/* Continue reading */}
        {resume && pathname !== '/' && (
          <button onClick={() => navigate(`/read/${resume.id}`)}
            title={`Resume “${resume.title}”`}
            className="mb-3 flex items-center gap-3 rounded-xl border px-2.5 py-2.5 text-left transition-colors hover:bg-accent/[0.06] justify-center lg:justify-start"
            style={{ borderColor: 'hsl(var(--accent) / 0.3)' }}>
            <span className="w-8 h-8 rounded-full grid place-items-center shrink-0" style={{ background: 'hsl(var(--accent))', color: 'hsl(var(--background))' }}>
              <Play className="w-3.5 h-3.5" fill="currentColor" />
            </span>
            <span className="hidden lg:block min-w-0">
              <span className="block font-mono text-[9px] tracking-[0.25em] uppercase text-accent">Resume</span>
              <span className="block text-[12px] text-text-1 truncate">{resume.title}</span>
            </span>
          </button>
        )}

        {/* Account */}
        <div className="border-t border-hairline pt-3 flex flex-col gap-1">
          <div className="hidden lg:block"><AccountMenu variant="rail" /></div>
          <div className="lg:hidden flex justify-center"><AccountMenu variant="compact" /></div>
          <button onClick={() => { void signOut(); }}
            className="flex flex-col lg:flex-row items-center gap-1 lg:gap-3 rounded-xl px-2 py-2 lg:px-3 text-text-2 hover:text-text-1 hover:bg-foreground/[0.03] transition-colors">
            <LogOut className="w-[18px] h-[18px]" strokeWidth={1.5} />
            <span className="text-[10px] lg:text-sm">Sign out</span>
          </button>
        </div>
      </aside>

      <main className="flex-1 min-w-0 relative overflow-hidden">
        {/* Mobile top bar with account menu */}
        <header className="md:hidden absolute top-0 inset-x-0 z-30 flex items-center justify-between px-4 h-14 bg-background/85 backdrop-blur-xl border-b border-hairline safe-top">
          <Link to="/" className="flex items-center gap-2">
            <span className="block w-2.5 h-2.5 rounded-full bg-accent shadow-[0_0_10px_hsl(var(--accent)/0.5)]" />
            <span className="font-display text-lg text-text-1">Fovea</span>
          </Link>
          <AccountMenu variant="mobile" />
        </header>
        <div className="absolute inset-0 overflow-y-auto overflow-x-hidden pt-14 pb-24 md:pt-0 md:pb-0">
          {children}
        </div>
      </main>

      {/* Mobile bottom nav */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 backdrop-blur-xl bg-background/90 border-t border-hairline safe-bottom" aria-label="Main">
        <div className="flex items-center justify-around py-1.5">
          {items.map(({ to, label, icon: Icon }) => (
            <Link key={to} to={to} aria-current={isActive(to) ? 'page' : undefined}
              className={cn('flex flex-col items-center gap-0.5 px-2 py-1.5 text-[10px] tracking-wide min-w-[56px]',
                isActive(to) ? 'text-accent' : 'text-text-2')}>
              <Icon className="w-5 h-5" strokeWidth={1.5} />{label}
            </Link>
          ))}
        </div>
      </nav>

      {/* Phone-only resume button, kept above the bottom nav */}
      {resume && pathname !== '/' && (
        <button
          onClick={() => navigate(`/read/${resume.id}`)}
          aria-label={`Resume ${resume.title}`}
          className="md:hidden fixed z-40 right-4 bottom-[84px] w-12 h-12 rounded-full grid place-items-center border safe-bottom"
          style={{
            background: 'hsl(var(--accent))',
            color: 'hsl(var(--background))',
            borderColor: 'hsl(var(--accent) / 0.35)',
            boxShadow: '0 12px 40px -10px rgba(0,0,0,.6), 0 0 28px -8px hsl(var(--accent) / 0.5)',
          }}>
          <Play className="w-4 h-4" fill="currentColor" />
        </button>
      )}
      <span className="sr-only">Signed in as {name}</span>
    </div>
  );
}
