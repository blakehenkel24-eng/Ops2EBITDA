"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { aiNavLinks } from "@/lib/aiForPE";

export function AIPillarNav() {
  const pathname = usePathname();

  return (
    <nav className="pillar-tabs" aria-label="AI for PE Professionals sections">
      {aiNavLinks.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          aria-current={pathname === link.href ? "page" : undefined}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}

export function SourceList({
  sources,
}: {
  sources: Array<{ label: string; href: string }>;
}) {
  return (
    <section className="sources" aria-labelledby="sources-heading">
      <h2 id="sources-heading">Sources</h2>
      <ul>
        {sources.map((source) => (
          <li key={source.href}>
            <a href={source.href} target="_blank" rel="noreferrer">
              {source.label}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
