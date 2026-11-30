"use client";

import Link from "next/link";
import type { Route } from "next";
import { useDeferredValue, useState } from "react";
import { ArrowRight, Search } from "@/components/icons";
import { labelForType } from "@/lib/format";
import { hrefFor } from "@/lib/routes";
import type { AnyContent } from "@/lib/types";

export function SearchPanel({ items }: { items: AnyContent[] }) {
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query.toLowerCase().trim());

  const results =
    deferredQuery.length < 2
      ? items.slice(0, 8)
      : items
          .filter((item) =>
            [item.title, item.summary, item.type, item.tags?.join(" ")]
              .join(" ")
              .toLowerCase()
              .includes(deferredQuery),
          )
          .slice(0, 10);

  return (
    <div className="split">
      <div className="split__text split__text--sticky">
        <div className="section-head">
          <h2>Find a lever, KPI, or industry</h2>
          <p className="lead">Search the knowledge base by topic, metric or sector.</p>
        </div>
        <div className="grid gap-3">
          <label className="sr-only" htmlFor="knowledge-search">
            Search PE operations topics
          </label>
          <div className="search-field">
            <Search size={18} strokeWidth={1.8} aria-hidden="true" />
            <input
              id="knowledge-search"
              type="search"
              autoComplete="off"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Try: churn, procurement, SaaS, DSO…"
            />
          </div>
          <p className="search-meta" role="status">
            Showing {results.length} {deferredQuery.length < 2 ? "starter briefings" : "matched briefings"}
          </p>
        </div>
      </div>
      <ul className="index">
        {results.map((item) => (
          <li key={`${item.type}-${item.slug}`}>
            <Link href={hrefFor(item) as Route} className="index__row">
              <span className="index__type">{labelForType(item.type)}</span>
              <span className="index__title">{item.title}</span>
              <ArrowRight size={18} strokeWidth={1.6} className="index__go" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
