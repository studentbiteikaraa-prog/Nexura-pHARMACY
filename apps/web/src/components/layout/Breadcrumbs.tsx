import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLocale } from '@/contexts/LocaleContext';

export interface BreadcrumbItem {
  label: string;
  to?: string;
}

export function Breadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  const { dir } = useLocale();
  const Separator = dir === 'rtl' ? ChevronLeft : ChevronRight;

  return (
    <nav
      aria-label="Breadcrumb"
      className="hidden items-center gap-1 text-xs text-muted-foreground sm:flex"
    >
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <span key={`${item.label}-${idx}`} className="inline-flex items-center gap-1">
            {idx > 0 && <Separator className="h-3.5 w-3.5 shrink-0 opacity-60" />}
            {item.to && !isLast ? (
              <Link to={item.to} className="hover:text-primary">
                {item.label}
              </Link>
            ) : (
              <span className={isLast ? 'font-semibold text-primary' : ''}>{item.label}</span>
            )}
          </span>
        );
      })}
    </nav>
  );
}
