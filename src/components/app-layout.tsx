'use client';
import { TopBar } from '@/components/cb/top-bar';
import { BhaBadge } from '@/components/cb/hero-bits';
import { useAuth } from '@/hooks/use-auth';
import { useRouter, usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { signOut } from 'firebase/auth';
import { auth } from '@/lib/firebase';

export function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const isAuthPage = pathname === '/login' || pathname === '/signup';

  useEffect(() => {
    if (!authLoading && !user && !isAuthPage) {
      router.replace('/login');
    }
  }, [authLoading, user, router, isAuthPage, pathname]);

  const handleLogout = async () => {
    if (!auth) return;
    setIsLoggingOut(true);
    try {
      await signOut(auth);
      router.replace('/login');
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      setIsLoggingOut(false);
    }
  };

  if (authLoading || (!user && !isAuthPage)) {
    return (
      <>
        {/* Same frame as the real header, so the page doesn't flash blank while sign-in is checked */}
        <header className="fixed inset-x-0 top-0 z-40 h-16 border-b-[2.5px] border-ink bg-paper">
          <div className="mx-auto flex h-full max-w-6xl items-center gap-2.5 px-4 sm:px-6">
            <BhaBadge />
            <span className="font-display text-lg font-extrabold tracking-tight text-ink sm:text-xl">
              CodeBharat<span className="text-rani">.</span>
            </span>
          </div>
        </header>
        <main className="graph-paper grid min-h-screen place-items-center pt-16">
          <Loader2 className="h-8 w-8 animate-spin text-ink" aria-label="Loading" />
        </main>
      </>
    );
  }

  if (isAuthPage) {
    return <div className="flex min-h-screen items-center justify-center">{children}</div>;
  }

  if (user) {
    return (
      <>
        <TopBar user={user} onLogout={handleLogout} loggingOut={isLoggingOut} />
        <main className="min-h-screen pt-16">{children}</main>
      </>
    );
  }

  return null;
}
