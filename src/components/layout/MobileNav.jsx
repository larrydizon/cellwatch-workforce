import React, { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Briefcase, Clock, UmbrellaOff, MessageSquare, CreditCard, ScrollText, Settings as SettingsIcon, MapPin, Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';

const employeeItems = [
  { label: 'Home', icon: LayoutDashboard, path: '/dashboard' },
  { label: 'Jobs', icon: Briefcase, path: '/jobs' },
  { label: 'Clock', icon: Clock, path: '/time-clock' },
  { label: 'History', icon: MapPin, path: '/location-history', module: 'gps' },
  { label: 'Leave', icon: UmbrellaOff, path: '/leave', module: 'leave' },
  { label: 'Chat', icon: MessageSquare, path: '/chat', module: 'chat' },
];

// Admins land on the operational command floor, so their thumb bar reflects it.
const adminItems = [
  { label: 'Overview', icon: LayoutDashboard, path: '/dashboard' },
  { label: 'Assistant', icon: Sparkles, path: '/assistant', module: 'assistant' },
  { label: 'Billing', icon: CreditCard, path: '/billing' },
  { label: 'Audit', icon: ScrollText, path: '/audit-log', module: 'audit' },
  { label: 'Settings', icon: SettingsIcon, path: '/settings' },
];

const STORAGE_KEY = 'cw-mobile-tab-locations';

const readSaved = () => {
  try {
    return JSON.parse(sessionStorage.getItem(STORAGE_KEY) || '{}') || {};
  } catch {
    return {};
  }
};

export default function MobileNav({ isAdmin, modules = {} }) {
  const location = useLocation();
  const navigate = useNavigate();
  const items = (isAdmin ? adminItems : employeeItems).filter(item => !item.module || modules[item.module]);

  // Remember where the user was inside each tab, per app session.
  useEffect(() => {
    const tab = items.find(
      (item) => location.pathname === item.path || location.pathname.startsWith(`${item.path}/`)
    );
    if (!tab) return;
    const saved = readSaved();
    saved[tab.path] = location.pathname;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
    } catch {
      /* storage unavailable — tab still works, just without memory */
    }
  }, [location.pathname, isAdmin]);

  const handleTabClick = (event, item) => {
    event.preventDefault();
    const isActive =
      location.pathname === item.path || location.pathname.startsWith(`${item.path}/`);

    // Re-tapping the active tab always returns to its root screen.
    if (isActive) {
      if (location.pathname !== item.path) navigate(item.path);
      return;
    }

    const saved = readSaved();
    const target = saved[item.path];
    navigate(target && target !== item.path ? target : item.path);
  };

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 md:hidden bg-card border-t border-border pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <div className="flex items-center justify-around min-h-16 px-2">
        {items.map((item) => {
          const isActive = location.pathname === item.path ||
            (item.path !== '/' && location.pathname.startsWith(item.path));
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={(event) => handleTabClick(event, item)}
              className={cn(
                'flex flex-col items-center justify-center gap-1 py-1 px-3 rounded-lg transition-colors min-w-[56px] min-h-[44px]',
                isActive ? 'text-primary' : 'text-muted-foreground'
              )}
            >
              <item.icon className="h-5 w-5" />
              <span className="text-[10px] font-medium">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}