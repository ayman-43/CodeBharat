'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { TOOL_GROUPS, GROUP_STYLE } from '@/lib/tools';
import { PuffyHeadline, StickerBoard, CareerTicker, LanguageStamp } from '@/components/cb/hero-bits';

function firstName(name?: string | null, email?: string | null) {
  const raw = name || email?.split('@')[0] || '';
  const word = raw.split(/[\s._-]+/)[0] || '';
  return word ? word.charAt(0).toUpperCase() + word.slice(1) : '';
}

/** The numbered lines of an answer; falls back to every non-salary line if the AI didn't number them. */
function planSteps(lines: string[]) {
  const numbered = lines.filter((l) => /^\s*\d+[.)]/.test(l));
  return numbered.length ? numbered : lines.filter((l) => !/salary/i.test(l));
}

export function Home() {
  const { user } = useAuth();
  const [goal, setGoal] = useState('');
  const [asked, setAsked] = useState('');
  const [steps, setSteps] = useState<string[]>([]);
  const [status, setStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const name = firstName(user?.displayName, user?.email);
  const formRef = useRef<HTMLFormElement>(null);

  // Stickers and the ticker ask straight away and bring the answer into view
  function pick(career: string) {
    ask(career);
    requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }


  async function ask(text: string) {
    const g = text.trim();
    if (!g || status === 'loading') return;
    setGoal(g);
    setAsked(g);
    setSteps([]);
    setStatus('loading');
    try {
      const res = await fetch('/api/gemini', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt:
            `You are a friendly career guide for Indian college students. The student wants to become: "${g}". ` +
            'Reply in the same language and script they used (English, Hindi or Hinglish). ' +
            'Give exactly 4 numbered steps they can start this week, each under 20 words. ' +
            'Then one final line starting with "Starting salary in India:" and a realistic range. ' +
            'Plain text only: no headings, no bold, no extra lines.',
          options: { temperature: 0.5 },
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.response) throw new Error(data.message || 'No answer');
      const lines = String(data.response)
        .replace(/\*\*/g, '')
        .split('\n')
        .map((l: string) => l.trim())
        .filter(Boolean);
      setSteps(lines);
      setStatus('idle');
    } catch {
      setStatus('error');
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
      {/* Hero: the one loud moment, on a full-width sheet of notebook graph paper */}
      <section aria-labelledby="ask-heading">
        <div className="graph-paper relative left-1/2 w-screen -translate-x-1/2 border-b-[3px] border-ink">
          <div className="mx-auto grid max-w-6xl gap-6 px-4 pb-12 pt-10 sm:px-6 sm:pb-16 sm:pt-14 lg:grid-cols-[1.55fr_1fr] lg:gap-8">
            <div className="relative">
              {name && (
                <p className="speech-bubble inline-block -rotate-2 rounded-2xl border-[2.5px] border-ink bg-paper px-4 py-1.5 text-lg font-semibold shadow-sticker-sm">
                  Namaste, {name}
                </p>
              )}
              <div className="relative mt-5">
                <PuffyHeadline id="ask-heading" lines={['Kya banna', 'hai?']} />
                <LanguageStamp />
              </div>
              <p className="mt-6 max-w-xl text-xl font-medium">Tell us the job you want. We'll tell you where to start this week.</p>

              <form
                ref={formRef}
                className="mt-7 flex max-w-2xl items-stretch rounded-2xl border-[3px] border-ink bg-paper p-1.5 shadow-sticker-lg focus-within:ring-[3px] focus-within:ring-bsky focus-within:ring-offset-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  ask(goal);
                }}
              >
                <label htmlFor="goal" className="sr-only">
                  The job you want
                </label>
                <input
                  id="goal"
                  value={goal}
                  onChange={(e) => setGoal(e.target.value)}
                  placeholder="e.g. Data scientist"
                  maxLength={120}
                  className="h-14 min-w-0 flex-1 bg-transparent px-4 text-lg placeholder:text-ink/40 focus:outline-none sm:text-xl"
                />
                <button
                  type="submit"
                  disabled={status === 'loading' || !goal.trim()}
                  className="h-14 shrink-0 rounded-xl border-[2.5px] border-ink bg-rani px-5 font-display text-base font-bold text-ink transition-transform active:translate-y-0.5 disabled:bg-rani-200 sm:px-7 sm:text-lg"
                >
                  {status === 'loading' ? 'Thinking…' : 'Show me'}
                </button>
              </form>
            </div>

            <StickerBoard onPick={pick} disabled={status === 'loading'} />
          </div>
        </div>
        <CareerTicker onPick={pick} />

        {/* Answer */}
        <div aria-live="polite">
          {status === 'error' && (
            <p className="mt-8 max-w-3xl rounded-2xl border-[3px] border-ink bg-paper p-5 text-lg shadow-sticker">
              The AI didn't answer. It's sometimes busy for a minute, so press "Show me" again.
            </p>
          )}
          {status === 'loading' && <p className="mt-8 max-w-3xl font-display text-lg font-bold">Working out your first week…</p>}
          {steps.length > 0 && (
            <article className="mt-8 max-w-3xl rounded-2xl border-[3px] border-ink bg-paper p-6 shadow-sticker-lg sm:p-8">
              <h2 className="font-display text-xl font-bold sm:text-2xl">Your first week: {asked}</h2>
              <ul className="mt-4 space-y-3 text-lg leading-relaxed">
                {planSteps(steps).map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
                {steps
                  .filter((s) => /salary/i.test(s))
                  .map((s) => (
                    <li key={s} className="border-t-2 border-ink/15 pt-3 font-semibold">
                      {s}
                    </li>
                  ))}
              </ul>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/skill-gap" className="rounded-xl border-[2.5px] border-ink bg-haldi px-4 py-2 font-semibold shadow-sticker-sm">
                  Check my skill gap
                </Link>
                <Link href="/roadmap" className="rounded-xl border-[2.5px] border-ink bg-paper px-4 py-2 font-semibold shadow-sticker-sm">
                  Make a roadmap
                </Link>
                <Link href="/resources" className="rounded-xl border-[2.5px] border-ink bg-paper px-4 py-2 font-semibold shadow-sticker-sm">
                  Free courses
                </Link>
              </div>
            </article>
          )}
        </div>
      </section>

      {/* Tools: four stickers slapped onto the page */}
      <section className="mt-16 sm:mt-24" aria-labelledby="tools-heading">
        <h2 id="tools-heading" className="font-display text-2xl font-bold sm:text-3xl">
          Everything else
        </h2>
        <div className="mt-8 grid gap-8 md:grid-cols-2 md:gap-10">
          {TOOL_GROUPS.map((g, i) => {
            const st = GROUP_STYLE[g.colour];
            return (
              <section
                key={g.id}
                aria-labelledby={`grp-${g.id}`}
                className={`animate-slap rounded-3xl border-[3px] border-ink p-6 shadow-sticker-lg sm:p-7 ${st.bg} ${st.text}`}
                style={{ ['--tilt' as string]: `${g.tilt}deg`, animationDelay: `${150 + i * 110}ms` }}
              >
                <h3 id={`grp-${g.id}`} className="font-display text-2xl font-extrabold sm:text-3xl">
                  {g.title}
                </h3>
                <ul className="mt-4 divide-y-2 divide-ink/20">
                  {g.tools.map((t) => (
                    <li key={t.href}>
                      <Link href={t.href} className="group flex flex-col py-2.5 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                        <span className="text-lg font-semibold group-hover:underline group-hover:decoration-[3px] group-hover:underline-offset-4 sm:whitespace-nowrap">
                          {t.name}
                        </span>
                        <span className="text-sm opacity-80 sm:text-right">{t.does}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </section>
    </div>
  );
}
