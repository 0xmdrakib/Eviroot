'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  CircleDot,
  FileText,
  GitMerge,
  LockKeyhole,
  Menu,
  Search,
  X,
} from 'lucide-react';
import {
  getCurrentUser,
  getGoogleSignInHref,
  subscribeToSignOut,
} from '@/lib/account';
import { ClayScene } from '@/components/clay-scene';
import './landing.css';

const links = [
  ['Tools', '#tools'],
  ['How it works', '#workflow'],
  ['FAQ', '#faq'],
];
const modules = [
  {
    key: 'recorder',
    name: 'Flight Recorder',
    path: '/recorder',
    question: 'What happened?',
    body: 'Replay recorded events in order. See what triggered each step, where delivery failed and which actions needed approval.',
  },
  {
    key: 'memory',
    name: 'MemoryMerge',
    path: '/memory',
    question: 'What changed?',
    body: 'Compare two edits against a shared JSON snapshot. Combine independent changes and inspect competing values before you decide.',
  },
  {
    key: 'jury',
    name: 'Research Jury',
    path: '/jury/new',
    question: 'What holds up?',
    body: 'Follow a question through three roles. Inspect the sources, the counterevidence and the claims that still need proof.',
  },
] as const;
const steps = [
  {
    icon: Search,
    label: 'Find sources',
    detail: 'Two sources found',
    note: 'A release note and a pricing page mention the new plan.',
  },
  {
    icon: GitMerge,
    label: 'Compare',
    detail: 'One conflict found',
    note: 'The release note says June. The pricing page still says July.',
  },
  {
    icon: FileText,
    label: 'Review',
    detail: 'Date unresolved',
    note: 'The sources disagree. Keep the launch date out of the report.',
  },
];
const questions = [
  [
    'Do I need to install anything?',
    'Eviroot runs in your browser. Sign in with Google to run research or save work. You don’t need a database or an API key of your own.',
  ],
  [
    'Does replay run the agent again?',
    'Replay reads the events already recorded. It won’t repeat an API call, send a message or change a file.',
  ],
  [
    'Who can see my work?',
    'Private history is encrypted in your browser before upload. Review the redacted report before publishing. Anyone with its public link can read that report.',
  ],
  [
    'Where can I check my limits?',
    'Open Settings in the dashboard to see storage usage and how many research runs you have left today and this month.',
  ],
];

function Trace({ ready }: { ready: boolean }) {
  const [index, setIndex] = useState(1);
  return (
    <section className="trace" aria-label="Interactive example">
      <div className="traceHead">
        <span>
          <CircleDot size={17} /> Sample run
        </span>
        <code>EV–024</code>
      </div>
      <h2>When does the new plan launch?</h2>
      <div className="wires" aria-hidden="true">
        <svg viewBox="0 0 440 130" preserveAspectRatio="none">
          <path
            d="M0 65H73C135 65 115 18 161 18H298C342 18 309 65 366 65H440"
            stroke="#a3ddc7"
          />
          <path
            d="M73 65C135 65 115 112 161 112H298C342 112 309 65 366 65"
            stroke="#baa8f8"
          />
          <path d="M73 65H366" stroke="#ff8577" strokeDasharray="4 5" />
          <circle cx="168" cy="18" r="5" fill="#a3ddc7" />
          <circle cx="275" cy="112" r="5" fill="#baa8f8" />
        </svg>
        {steps.map(({ icon: Icon, label }, i) => (
          <span key={label} className={i === index ? 'current' : ''}>
            <Icon size={23} />
          </span>
        ))}
      </div>
      <div className="choices">
        {steps.map(({ label }, i) => (
          <button
            key={label}
            type="button"
            disabled={!ready}
            aria-pressed={i === index}
            onClick={() => setIndex(i)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="finding" aria-live="polite">
        <strong>{steps[index].detail}</strong>
        <p>{steps[index].note}</p>
      </div>
    </section>
  );
}

export default function Landing() {
  const [ready, setReady] = useState(false);
  const [member, setMember] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setReady(true);
    let revision = 0;
    function refresh() {
      const current = ++revision;
      void getCurrentUser().then((user) => {
        if (current === revision) setMember(Boolean(user));
      });
    }
    function scroll() {
      setScrolled(window.scrollY > 24);
    }
    function escape(e: KeyboardEvent) {
      if (
        e.key === 'Escape' &&
        document
          .getElementById('landing-toggle')
          ?.getAttribute('aria-expanded') === 'true'
      ) {
        setOpen(false);
        document.getElementById('landing-toggle')?.focus();
      }
    }
    function outside(e: Event) {
      if (e.target instanceof Element && !e.target.closest('.evHeader'))
        setOpen(false);
    }
    document.addEventListener('pointerdown', outside);
    scroll();
    refresh();
    const unsubscribe = subscribeToSignOut(() => {
      revision++;
      setMember(false);
    });
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    window.addEventListener('keydown', escape);
    return () => {
      revision++;
      document.removeEventListener('pointerdown', outside);
      unsubscribe();
      window.removeEventListener('scroll', scroll);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('keydown', escape);
    };
  }, []);
  const entry = member ? '/dashboard' : getGoogleSignInHref('/dashboard');
  const brand = (
    <a
      className="evBrand"
      href="#top"
      onClick={() => setOpen(false)}
      aria-label="Eviroot home"
    >
      <Image
        unoptimized
        src="/brand/eviroot-logo.svg"
        width="128"
        height="40"
        alt="Eviroot"
      />
    </a>
  );
  const nav = links.map(([name, href]) => (
    <a key={name} href={href} onClick={() => setOpen(false)}>
      {name}
    </a>
  ));
  return (
    <div className="evLanding" id="top">
      <header
        className={scrolled || open ? 'evHeader pinned' : 'evHeader'}
        onBlur={(e) => {
          if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget))
            setOpen(false);
        }}
      >
        <div className="evWrap evNav">
          {brand}
          <nav aria-label="Sections">{nav}</nav>
          <a className="evAction" href={entry}>
            {member ? 'Dashboard' : 'Sign in'}
            <ArrowUpRight size={17} />
          </a>
          <button
            type="button"
            disabled={!ready}
            id="landing-toggle"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="landing-menu"
            onClick={() => setOpen(!open)}
          >
            {open ? <X /> : <Menu />}
          </button>
        </div>
        <nav id="landing-menu" aria-label="Mobile sections" hidden={!open}>
          {nav}
        </nav>
      </header>
      <main className="evWrap">
        <section className="evHero">
          <div>
            <div className="evLabel">AI agent workspace</div>
            <h1>
              Trace every
              <br />
              agent <em>decision.</em>
            </h1>
            <p>
              Replay what your agents did, resolve conflicting edits and check
              research against its sources. All in one workspace.
            </p>
            <div className="evActions">
              <a className="evAction" href={entry}>
                {member ? 'Open dashboard' : 'Sign in with Google'}
                <ArrowRight size={19} />
              </a>
              <a href="#tools">
                Explore tools <ArrowDown size={16} />
              </a>
            </div>
          </div>
          <Trace ready={ready} />
        </section>
        <section id="tools" className="evBlock">
          <div className="evLabel">The toolkit</div>
          <h2>Three ways to check the work.</h2>
          <div className="evCards">
            {modules.map((m) => (
              <a key={m.key} href={m.path}>
                <ClayScene module={m.key} />
                <div className="evDetails">
                  <small>{m.question}</small>
                  <h3>
                    {m.name}
                    <ArrowUpRight size={22} />
                  </h3>
                  <p>{m.body}</p>
                </div>
              </a>
            ))}
          </div>
        </section>
        <section id="workflow" className="evBlock evSplit">
          <div>
            <div className="evLabel">How it works</div>
            <h2>
              From a question
              <br />
              to a verdict.
            </h2>
            <p>Inside a Research Jury run</p>
          </div>
          <ol>
            {[
              [
                'Researcher',
                'Collects sources and links each claim to the evidence behind it.',
              ],
              [
                'Challenger',
                'Looks for outdated information, missing context and contradictory sources.',
              ],
              [
                'Adjudicator',
                'Reviews both sides and marks each claim supported, disputed or unresolved.',
              ],
            ].map(([name, text], i) => (
              <li key={name}>
                <span>0{i + 1}</span>
                <div>
                  <h3>{name}</h3>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
        <section id="faq" className="evBlock evSplit">
          <div>
            <div className="evLabel">FAQ</div>
            <h2>Good to know.</h2>
          </div>
          <div>
            {questions.map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <ChevronDown size={20} />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
        <section className="evEnd">
          <div>
            <h2>Review your next run.</h2>
            <p>
              <LockKeyhole size={16} /> Encrypted private history
            </p>
          </div>
          <a className="evAction" href={entry}>
            {member ? 'Open dashboard' : 'Sign in with Google'}
            <ArrowRight size={19} />
          </a>
        </section>
      </main>
      <footer className="evWrap">
        <div>
          {brand}
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <a href="https://github.com/0xmdrakib/Eviroot">
            GitHub <ArrowUpRight size={15} />
          </a>
        </div>
        <p>© 2026 Md. Rakib • made with love and passion.</p>
      </footer>
    </div>
  );
}
