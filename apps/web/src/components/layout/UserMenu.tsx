import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, LogOut, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocale } from '@/contexts/LocaleContext';

export function UserMenu({ securityPath }: { securityPath: string }) {
  const { user, logout } = useAuth();
  const { t } = useLocale();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const initials = (user?.fullName ?? 'U')
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  const handleLogout = async () => {
    setOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={t('profileMenu')}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-2 rounded-md border bg-card px-2 py-1 text-xs hover:bg-muted"
      >
        <span className="grid h-6 w-6 place-items-center rounded bg-primary text-[11px] font-bold text-white">
          {initials}
        </span>
        <span className="hidden max-w-[110px] truncate font-medium text-primary lg:inline">
          {user?.fullName}
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-muted-foreground" />
      </button>

      {open && (
        <div className="absolute end-0 top-10 z-40 w-56 rounded-lg border bg-card shadow-lg">
          <div className="border-b px-3.5 py-2.5 text-xs">
            <div className="font-semibold text-primary">{user?.fullName}</div>
            <div className="text-[11px] text-muted-foreground">
              {t('roleLabel')}: {user?.roles.join(', ')}
            </div>
          </div>
          <div className="p-1.5">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                navigate(securityPath);
              }}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-start text-xs text-primary hover:bg-muted"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-secondary" />
              <span>{t('accountSecurity')}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-start text-xs text-red-600 hover:bg-red-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>{t('signOut')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
