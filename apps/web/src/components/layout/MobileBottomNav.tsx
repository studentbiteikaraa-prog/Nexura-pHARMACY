import { NavLink } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface MobileNavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

export function MobileBottomNav({ items }: { items: MobileNavItem[] }) {
  return (
    <nav
      aria-label="Mobile quick navigation"
      className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t bg-card/95 px-2 backdrop-blur md:hidden"
    >
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              cn(
                'flex min-w-[64px] flex-col items-center justify-center gap-0.5 rounded-lg px-2 py-1.5 text-[10px] font-medium transition-colors',
                isActive ? 'text-secondary font-semibold' : 'text-muted-foreground hover:text-primary',
              )
            }
          >
            <Icon className="h-4 w-4" />
            <span className="truncate max-w-[72px]">{item.label}</span>
          </NavLink>
        );
      })}
    </nav>
  );
}
