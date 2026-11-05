'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BookOpen,
  BrainCircuit,
  BriefcaseBusiness,
  ChevronDown,
  Database,
  Factory,
  Landmark,
  Menu,
  Package,
  SearchCheck,
  ShieldCheck,
  Sparkles,
  Waypoints,
  X,
} from 'lucide-react';
import { aiNavLinks } from '@/lib/aiForPE';

export function ClientNav() {
  const pathname = usePathname();
  const mobileMenuButton = useRef<HTMLButtonElement>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [knowledgeMenuOpen, setKnowledgeMenuOpen] = useState(false);
  const [aiMenuOpen, setAiMenuOpen] = useState(false);

  const knowledgeLinks = [
    { href: '/', label: 'Library Home', icon: BookOpen },
    { href: '/fundamentals', label: 'Fundamentals', icon: Database },
    { href: '/playbooks', label: 'Playbooks', icon: BriefcaseBusiness },
    { href: '/industries', label: 'Industries', icon: Factory },
    { href: '/kpis', label: 'KPIs', icon: Activity },
  ];

  const isActive = (href: string) => {
    if (href === '/') return pathname === '/';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const isAiLinkActive = (href: string) => {
    if (href === '/ai-for-pe-professionals') {
      return pathname === href;
    }
    return isActive(href);
  };

  const knowledgeActive = knowledgeLinks.some((link) => isActive(link.href));
  const aiActive = isActive('/ai-for-pe-professionals');
  const atlasActive = pathname.startsWith('/atlas-iq');
  const offeringsActive = pathname.startsWith('/offerings');
  const aiIcons = {
    '/ai-for-pe-professionals': Sparkles,
    '/ai-for-pe-professionals/use-cases': Waypoints,
    '/ai-for-pe-professionals/tool-landscape': SearchCheck,
    '/ai-for-pe-professionals/guardrails': ShieldCheck,
  };

  return (
    <>
      <nav aria-label="Primary navigation" className="nav hidden lg:flex" onKeyDown={(event) => {
        if (event.key === 'Escape') {
          setKnowledgeMenuOpen(false);
          setAiMenuOpen(false);
          const disclosure = (event.target as HTMLElement).closest('.relative')?.querySelector('button');
          disclosure?.focus();
        }
      }}>
        <div className="nav__group relative">
          <button
            type="button"
            onClick={() => {
              setKnowledgeMenuOpen((open) => !open);
              setAiMenuOpen(false);
            }}
            className={`nav-link ${
              knowledgeActive || pathname === '/' || knowledgeMenuOpen ? 'is-active' : ''
            }`}
            aria-expanded={knowledgeMenuOpen}
            aria-controls="knowledge-navigation"
          >
            <BookOpen size={14} strokeWidth={1.7} aria-hidden="true" />
            Knowledge Base
            <ChevronDown size={13} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <div
            id="knowledge-navigation"
            className={`nav-menu ${
              knowledgeMenuOpen
                ? 'visible opacity-100'
                : 'invisible opacity-0'
            }`}
          >
            {knowledgeLinks.map((link) => {
              const active = isActive(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setKnowledgeMenuOpen(false)}
                  className="nav-menu__item"
                  aria-current={active ? 'page' : undefined}
                >
                  <link.icon size={15} strokeWidth={1.7} aria-hidden="true" />
                  {link.label}
                </Link>
              );
            })}
          </div>
        </div>

        <div className="nav__group relative">
          <button
            type="button"
            onClick={() => {
              setAiMenuOpen((open) => !open);
              setKnowledgeMenuOpen(false);
            }}
            className={`nav-link ${aiActive || aiMenuOpen ? 'is-active' : ''}`}
            aria-expanded={aiMenuOpen}
            aria-controls="ai-navigation"
          >
            <BrainCircuit size={14} strokeWidth={1.7} aria-hidden="true" />
            AI for PE Professionals
            <ChevronDown size={13} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <div
            id="ai-navigation"
            className={`nav-menu nav-menu--wide ${
              aiMenuOpen ? 'visible opacity-100' : 'invisible opacity-0'
            }`}
          >
            {aiNavLinks.map((link) => {
              const active = isAiLinkActive(link.href);
              const Icon = aiIcons[link.href as keyof typeof aiIcons] ?? Landmark;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setAiMenuOpen(false)}
                  className="nav-menu__item"
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon size={15} strokeWidth={1.7} aria-hidden="true" />
                  {link.label}
                </Link>
              );
            })}
          </div>
        </div>

        <span className="nav-divider" aria-hidden="true" />

        <Link
          href="/offerings#toolkit"
          className={`nav-link ${offeringsActive ? 'is-active' : ''}`}
          aria-current={offeringsActive ? 'page' : undefined}
        >
          Toolkit
        </Link>

        <Link
          href="/atlas-iq/chat"
          className={`nav-action nav-action--atlas ${atlasActive ? 'is-active' : ''}`}
          aria-current={atlasActive ? 'page' : undefined}
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 2L2 7l10 5 10-5-10-5z" />
            <path d="M2 17l10 5 10-5" />
            <path d="M2 12l10 5 10-5" />
          </svg>
          <span>Atlas IQ</span>
        </Link>
      </nav>

      <div className="lg:hidden flex items-center gap-1">
        <Link
          href="/atlas-iq/chat"
          onClick={() => setMobileMenuOpen(false)}
          className={`nav-link nav-link--atlas ${atlasActive ? 'is-active' : ''}`}
          aria-current={atlasActive ? 'page' : undefined}
        >
          <Sparkles size={14} strokeWidth={1.7} aria-hidden="true" />
          Atlas IQ
        </Link>
        <button
          ref={mobileMenuButton}
          type="button"
          onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
          className="icon-button"
          aria-label={mobileMenuOpen ? "Close navigation" : "Open navigation"}
          aria-controls="mobile-navigation"
          aria-expanded={mobileMenuOpen}
        >
          {mobileMenuOpen ? <X size={20} strokeWidth={1.5} /> : <Menu size={20} strokeWidth={1.5} />}
        </button>
      </div>

      {mobileMenuOpen && (
        <nav
          id="mobile-navigation"
          aria-label="Mobile navigation"
          className="nav-mobile lg:hidden"
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              setMobileMenuOpen(false);
              mobileMenuButton.current?.focus();
            }
          }}
        >
          <Link
            href="/"
            onClick={() => setMobileMenuOpen(false)}
            className={`nav-link ${pathname === '/' ? 'is-active' : ''}`}
            aria-current={pathname === '/' ? 'page' : undefined}
          >
            <BookOpen size={15} strokeWidth={1.7} aria-hidden="true" />
            Knowledge Base
          </Link>
          <div className="nav-mobile__sub">
            {knowledgeLinks.slice(1).map((link) => {
              const active = isActive(link.href);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`nav-link ${active ? 'is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                >
                  <link.icon size={15} strokeWidth={1.7} aria-hidden="true" />
                  {link.label}
                </Link>
              );
            })}
          </div>

          <Link
            href="/ai-for-pe-professionals"
            onClick={() => setMobileMenuOpen(false)}
            className={`nav-link ${aiActive ? 'is-active' : ''}`}
            aria-current={aiActive ? 'page' : undefined}
          >
            <BrainCircuit size={15} strokeWidth={1.7} aria-hidden="true" />
            AI for PE Professionals
          </Link>
          <div className="nav-mobile__sub">
            {aiNavLinks.slice(1).map((link) => {
              const active = isActive(link.href);
              const Icon = aiIcons[link.href as keyof typeof aiIcons] ?? Landmark;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`nav-link ${active ? 'is-active' : ''}`}
                  aria-current={active ? 'page' : undefined}
                >
                  <Icon size={15} strokeWidth={1.7} aria-hidden="true" />
                  {link.label}
                </Link>
              );
            })}
          </div>

          <Link
            href="/atlas-iq/chat"
            onClick={() => setMobileMenuOpen(false)}
            className={`nav-link nav-link--atlas ${pathname.startsWith('/atlas-iq') ? 'is-active' : ''}`}
            aria-current={pathname.startsWith('/atlas-iq') ? 'page' : undefined}
          >
            <Sparkles size={15} strokeWidth={1.7} aria-hidden="true" />
            Atlas IQ
          </Link>

          {[
            { href: '/offerings#toolkit', label: 'Toolkit', icon: Package, active: offeringsActive },
          ].map((link) => (
            <Link
              key={link.href}
              href={link.href}
              onClick={() => setMobileMenuOpen(false)}
              className={`nav-link ${link.active ? 'is-active' : ''}`}
              aria-current={link.active ? 'page' : undefined}
            >
              <link.icon size={15} strokeWidth={1.7} aria-hidden="true" />
              {link.label}
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}
