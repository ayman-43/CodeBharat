'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { User } from 'firebase/auth';
import { TOOL_GROUPS } from '@/lib/tools';
import { BhaBadge } from '@/components/cb/hero-bits';

const QUICK = [
  { name: 'Resume', href: '/resume', bg: 'bg-rani-200', hover: 'hover:bg-rani-200' },
  { name: 'Skill gap', href: '/skill-gap', bg: 'bg-haldi-200', hover: 'hover:bg-haldi-200' },
  { name: 'Roadmap', href: '/roadmap', bg: 'bg-peacock-200', hover: 'hover:bg-peacock-200' },
  { name: 'Free courses', href: '/resources', bg: 'bg-bsky-200', hover: 'hover:bg-bsky-200' },
];

type Props = { user: User; onLogout: () => void; loggingOut: boolean };

export function TopBar({ user, onLogout, loggingOut }: Props) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const closeRef = useRef<HTMLButtonElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const initial = (user.displayName || user.email || '?').trim().charAt(0).toUpperCase();

  // Close on route change; Esc closes; focus moves into the panel and back
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      menuBtnRef.current?.focus();
    };
  }, [open]);

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-40 h-16 border-b-[2.5px] border-ink bg-paper">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" className="group flex items-center gap-2.5 text-ink" aria-label="CodeBharat home">
            <BhaBadge className="group-hover:rotate-6" />
            <span className="font-display text-lg font-extrabold tracking-tight sm:text-xl">
              CodeBharat<span className="text-rani">.</span>
            </span>
          </Link>

          <nav aria-label="Popular tools" className="hidden items-center gap-1 lg:flex">
            {QUICK.map((q) => {
              const here = pathname === q.href;
              return (
                <Link
                  key={q.href}
                  href={q.href}
                  aria-current={here ? 'page' : undefined}
                  className={`rounded-full border-[2.5px] px-4 py-1.5 font-semibold text-ink transition-colors ${
                    here ? `border-ink ${q.bg}` : `border-transparent hover:border-ink ${q.hover}`
                  }`}
                >
                  {q.name}
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-3">
            <button
              ref={menuBtnRef}
              onClick={() => setOpen(true)}
              aria-expanded={open}
              aria-controls="cb-menu"
              className="flex h-10 items-center gap-2 rounded-xl border-[2.5px] border-ink bg-ink px-3 font-display text-sm font-bold text-paper shadow-[3px_3px_0_0_#FF3D8B] transition-transform hover:-translate-y-px active:translate-y-[2px] active:shadow-none sm:px-4"
            >
              <span aria-hidden className="grid grid-cols-2 gap-[3px]">
                <i className="h-[5px] w-[5px] rounded-full bg-haldi" />
                <i className="h-[5px] w-[5px] rounded-full bg-rani" />
                <i className="h-[5px] w-[5px] rounded-full bg-peacock-400" />
                <i className="h-[5px] w-[5px] rounded-full bg-bsky-300" />
              </span>
              <span className="whitespace-nowrap sm:hidden">Tools</span>
              <span className="hidden whitespace-nowrap sm:inline">All tools</span>
            </button>
            <Link
              href="/profile"
              aria-label="Your profile"
              className="grid h-10 w-10 place-items-center rounded-full border-[2.5px] border-ink bg-rani font-display text-sm font-bold text-ink"
            >
              {initial}
            </Link>
          </div>
        </div>
      </header>

      {open && (
        <div id="cb-menu" role="dialog" aria-modal="true" aria-label="All tools" className="fixed inset-0 z-50 overflow-y-auto bg-haldi text-ink">
          <div className="mx-auto max-w-6xl px-4 pb-16 pt-4 sm:px-6">
            <div className="flex h-12 items-center justify-between">
              <span className="font-display text-lg font-extrabold">CodeBharat<span className="text-rani">.</span></span>
              <button
                ref={closeRef}
                onClick={() => setOpen(false)}
                className="grid h-11 w-11 place-items-center rounded-xl border-[2.5px] border-ink bg-paper shadow-sticker-sm"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="mt-8 grid gap-x-10 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
              {TOOL_GROUPS.map((g) => (
                <section key={g.id}>
                  <h2 className="border-b-[2.5px] border-ink pb-2 font-display text-base font-bold">{g.title}</h2>
                  <ul className="mt-3 space-y-1">
                    {g.tools.map((t) => {
                      const here = pathname === t.href;
                      return (
                        <li key={t.href}>
                          <Link
                            href={t.href}
                            aria-current={here ? 'page' : undefined}
                            className={`block rounded-lg px-2 py-1.5 text-lg font-semibold leading-snug hover:bg-paper ${here ? 'bg-paper underline decoration-rani decoration-[3px] underline-offset-4' : ''}`}
                          >
                            {t.name}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
            </nav>

            <div className="mt-12 flex flex-wrap items-center gap-3 border-t-[2.5px] border-ink pt-6">
              <Link href="/" className="rounded-xl border-[2.5px] border-ink bg-paper px-4 py-2 font-semibold shadow-sticker-sm">
                Home
              </Link>
              <Link href="/profile" className="rounded-xl border-[2.5px] border-ink bg-paper px-4 py-2 font-semibold shadow-sticker-sm">
                Profile
              </Link>
              <button
                onClick={onLogout}
                disabled={loggingOut}
                className="rounded-xl border-[2.5px] border-ink bg-ink px-4 py-2 font-semibold text-paper shadow-sticker-sm disabled:opacity-60"
              >
                {loggingOut ? 'Logging out…' : 'Log out'}
              </button>
              <span className="ml-auto truncate text-sm">{user.email}</span>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
