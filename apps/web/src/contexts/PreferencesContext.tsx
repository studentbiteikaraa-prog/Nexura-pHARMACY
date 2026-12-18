import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { MotionConfig } from 'motion/react';
import { useAuth } from '@/contexts/AuthContext';
import { soundManager, type SoundEffectName } from '@/utils/soundManager';

export type ThemeMode = 'light' | 'dark' | 'system';

export interface UserPreferences {
  theme: ThemeMode;
  soundEnabled: boolean;
  soundVolume: number;
  soundEffects: Record<SoundEffectName, boolean>;
  animationsEnabled: boolean;
  reducedMotion: boolean;
}

const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'light',
  soundEnabled: true,
  soundVolume: 0.35,
  soundEffects: {
    click: true,
    navigate: true,
    success: true,
    delete: true,
    clear: true,
    print: true,
    checkout: true,
    scan: true,
    error: true,
    modal: true,
  },
  animationsEnabled: true,
  reducedMotion: false,
};

interface PreferencesContextValue {
  prefs: UserPreferences;
  resolvedTheme: 'light' | 'dark';
  shouldReduceMotion: boolean;
  updatePrefs: (patch: Partial<UserPreferences>) => void;
  toggleSoundEffect: (effect: SoundEffectName, enabled: boolean) => void;
  playSound: (effect: SoundEffectName) => void;
  previewSound: (effect: SoundEffectName) => void;
}

const PreferencesContext = createContext<PreferencesContextValue | undefined>(undefined);

function getStorageKey(userId?: string): string {
  return `nexura_prefs_${userId ?? 'guest'}`;
}

function loadStoredPrefs(userId?: string): UserPreferences {
  try {
    const raw = localStorage.getItem(getStorageKey(userId));
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      soundEffects: {
        ...DEFAULT_PREFERENCES.soundEffects,
        ...(parsed.soundEffects ?? {}),
      },
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [prefs, setPrefs] = useState<UserPreferences>(() => loadStoredPrefs(user?.id));
  const [osDark, setOsDark] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
  const [osReducedMotion, setOsReducedMotion] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  // Reload per-user preferences on login/logout
  useEffect(() => {
    setPrefs(loadStoredPrefs(user?.id));
  }, [user?.id]);

  // Listen to OS theme & reduced-motion changes
  useEffect(() => {
    const darkMq = window.matchMedia('(prefers-color-scheme: dark)');
    const motionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onDark = (e: MediaQueryListEvent) => setOsDark(e.matches);
    const onMotion = (e: MediaQueryListEvent) => setOsReducedMotion(e.matches);
    darkMq.addEventListener('change', onDark);
    motionMq.addEventListener('change', onMotion);
    return () => {
      darkMq.removeEventListener('change', onDark);
      motionMq.removeEventListener('change', onMotion);
    };
  }, []);

  const resolvedTheme: 'light' | 'dark' =
    prefs.theme === 'system' ? (osDark ? 'dark' : 'light') : prefs.theme;

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [resolvedTheme]);

  const persist = useCallback(
    (next: UserPreferences) => {
      try {
        localStorage.setItem(getStorageKey(user?.id), JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
    },
    [user?.id],
  );

  const updatePrefs = useCallback(
    (patch: Partial<UserPreferences>) => {
      setPrefs((prev) => {
        const next = { ...prev, ...patch };
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const toggleSoundEffect = useCallback(
    (effect: SoundEffectName, enabled: boolean) => {
      setPrefs((prev) => {
        const next: UserPreferences = {
          ...prev,
          soundEffects: { ...prev.soundEffects, [effect]: enabled },
        };
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const playSound = useCallback(
    (effect: SoundEffectName) => {
      if (!prefs.soundEnabled) return;
      if (!prefs.soundEffects[effect]) return;
      soundManager.play(effect, prefs.soundVolume);
    },
    [prefs.soundEnabled, prefs.soundEffects, prefs.soundVolume],
  );

  const previewSound = useCallback(
    (effect: SoundEffectName) => {
      soundManager.play(effect, prefs.soundVolume);
    },
    [prefs.soundVolume],
  );

  const shouldReduceMotion = !prefs.animationsEnabled || prefs.reducedMotion || osReducedMotion;

  const value = useMemo<PreferencesContextValue>(
    () => ({
      prefs,
      resolvedTheme,
      shouldReduceMotion,
      updatePrefs,
      toggleSoundEffect,
      playSound,
      previewSound,
    }),
    [prefs, resolvedTheme, shouldReduceMotion, updatePrefs, toggleSoundEffect, playSound, previewSound],
  );

  return (
    <PreferencesContext.Provider value={value}>
      <MotionConfig reducedMotion={shouldReduceMotion ? 'always' : 'user'}>
        {children}
      </MotionConfig>
    </PreferencesContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error('usePreferences must be used within PreferencesProvider');
  }
  return ctx;
}
