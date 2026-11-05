import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check } from "lucide-react";
import { PageHeader } from "@/components/Cards";
import {
  offeringCollections,
  productLines,
  type Offering,
} from "@/lib/offerings";
import { pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  title: "PE Operating Assets, Excel Models, AI Project Kits, and Skill Packages",
  description:
    "Downloadable private equity operating assets for EBITDA improvement, value creation planning, portfolio diagnostics, AI workflows, and executive-ready operating work.",
  path: "/offerings",
  keywords: [
    "PE operating assets",
    "private equity Excel models",
    "AI project kits for private equity",
    "PE skill packages",
  ],
});

function OfferButton({ offering }: { offering: Offering }) {
  if (!offering.checkoutHref) {
    return (
      <button type="button" disabled className="btn btn--ghost offer__buy">
        <span>{offering.ctaFallbackLabel}</span>
        <ArrowRight size={15} strokeWidth={1.8} aria-hidden="true" />
      </button>
    );
  }

  return (
    <a
      href={offering.checkoutHref}
      target="_blank"
      rel="noreferrer"
      className={`btn offer__buy ${offering.featured ? "btn--primary" : "btn--ghost"}`}
    >
      <span>{offering.ctaLabel}</span>
      <ArrowRight size={15} strokeWidth={1.8} aria-hidden="true" />
    </a>
  );
}

function OfferCard({
  offering,
  showBestFor = true,
}: {
  offering: Offering;
  showBestFor?: boolean;
}) {
  return (
    <article className={`offer ${offering.featured ? "offer--featured" : ""}`}>
      <div className="offer__meta">
        <span>{offering.category}</span>
        {offering.badge ? <span className="offer__badge">{offering.badge}</span> : null}
      </div>
      <h3>{offering.title}</h3>
      <p className="offer__price">{offering.price}</p>
      <p className="offer__desc">{offering.description}</p>
      {showBestFor ? (
        <p className="offer__desc">
          <strong className="font-medium text-ink">Best for: </strong>
          {offering.bestFor}
        </p>
      ) : null}
      <ul>
        {offering.items.map((item) => (
          <li key={item}>
            <Check size={14} strokeWidth={2} aria-hidden="true" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
      <OfferButton offering={offering} />
    </article>
  );
}

export default function OfferingsPage() {
  return (
    <div className="wrap pb-[var(--section-gap-s)]">
      <PageHeader
        eyebrow="Offerings"
        title="A simpler toolkit for PE operating work."
        summary="Start with one of three categories: Models for the math, Projects for repeat workflows, and Skills for better AI output. Bundles are still available, but they no longer need to be the first decision."
      />

      <section id="toolkit" className="scroll-mt-24" aria-labelledby="toolkit-heading">
        <div className="catalog-head">
          <h2 id="toolkit-heading">Pick the type of help you need.</h2>
          <p>
            The catalog is organized around the job in front of you. Quantify
            the case, set up a repeatable workflow, or make AI produce cleaner
            work.
          </p>
        </div>

        <div className="line-grid">
          {productLines.map((line) => (
            <article key={line.title} className="line">
              <div className="line__head">
                <h3>{line.title}</h3>
                <p className="line__price">{line.price}</p>
              </div>
              <p className="line__desc">{line.description}</p>
              <dl>
                <div>
                  <dt>Value</dt>
                  <dd>{line.value}</dd>
                </div>
                <div>
                  <dt>How to use</dt>
                  <dd>
                    <ol>
                      {line.howToUse.map((step) => (
                        <li key={step}>{step}</li>
                      ))}
                    </ol>
                  </dd>
                </div>
              </dl>
              <div className="line__links">
                {line.shopHref ? (
                  <Link href={line.shopHref} className="btn btn--ghost">
                    {line.shopLabel}
                  </Link>
                ) : null}
                {line.learnHref ? (
                  <Link href={line.learnHref} className="text-link self-center">
                    {line.learnLabel}
                  </Link>
                ) : null}
              </div>
              {line.bundleHref ? (
                <a
                  href={line.bundleHref}
                  target="_blank"
                  rel="noreferrer"
                  className="text-link"
                >
                  {line.bundleLabel}
                  <ArrowRight size={13} strokeWidth={1.8} aria-hidden="true" />
                </a>
              ) : (
                <span className="line__bundle">{line.bundleFallbackLabel}</span>
              )}
            </article>
          ))}
        </div>
      </section>

      <section className="prose-row mt-[var(--section-gap-s)]" aria-labelledby="catalog-heading">
        <div className="catalog-head mb-0">
          <h2 id="catalog-heading">Browse individual assets when you know the job.</h2>
          <p>
            These sections stay intentionally direct: choose the exact model,
            project, or skill package that matches the current work.
          </p>
        </div>
      </section>

      {offeringCollections.map((collection) => (
        <section
          key={collection.id}
          id={collection.id}
          className="prose-row scroll-mt-24"
          aria-labelledby={`${collection.id}-heading`}
        >
          <div className="catalog-head">
            <h2 id={`${collection.id}-heading`}>{collection.title}</h2>
            <p>
              <strong className="catalog-head__count">{collection.eyebrow}.</strong>{" "}
              {collection.summary}
            </p>
          </div>

          <div className="offer-grid">
            {collection.offers.map((offering) => (
              <OfferCard
                key={offering.slug}
                offering={offering}
                showBestFor={false}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
