import { metaFor, tagFor } from "@/lib/format";
import { hrefFor } from "@/lib/routes";
import Link from "next/link";
import type { Route } from "next";
import type { Metadata } from "next";
import { ContentCard, ContentIndex } from "@/components/Cards";
import { featuredOfferings, productLines } from "@/lib/offerings";
import { absoluteUrl, pageMetadata, siteDescription, siteName } from "@/lib/seo";
import {
  getAllContent,
  getContentStats,
  getIndustries,
  getPlaybooks,
} from "@/lib/content";
import { SearchPanel } from "@/components/SearchPanel";
import { ArrowRight, Check, Layers, Sparkles } from "lucide-react";

const homeDescription =
  "A private equity operations field guide for value creation, KPI logic, industry dynamics, portfolio company playbooks, and AI-enabled operating assets.";

const heroProofPoints = [
  "Source-backed research",
  "Model-ready assets",
  "PE workflow logic",
  "Board-ready outputs",
];

export const metadata: Metadata = pageMetadata({
  title: "Private Equity Operations Field Guide",
  description: homeDescription,
  path: "/",
  keywords: [
    "private equity operating partner",
    "value creation playbooks",
    "PE operating assets",
    "portfolio operations",
  ],
});

export default function Home() {
  const stats = getContentStats();
  const playbooks = getPlaybooks().slice(0, 4);
  const industries = getIndustries().slice(0, 4);
  const allContent = getAllContent();
  const leadOffering = featuredOfferings[0];

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${absoluteUrl("/")}#organization`,
        name: siteName,
        url: absoluteUrl("/"),
        description: siteDescription,
      },
      {
        "@type": "WebSite",
        "@id": `${absoluteUrl("/")}#website`,
        name: siteName,
        url: absoluteUrl("/"),
        description: siteDescription,
        publisher: { "@id": `${absoluteUrl("/")}#organization` },
      },
      {
        "@type": "WebPage",
        "@id": `${absoluteUrl("/")}#webpage`,
        name: "Private Equity Operations Field Guide",
        url: absoluteUrl("/"),
        description: homeDescription,
        isPartOf: { "@id": `${absoluteUrl("/")}#website` },
        about: [
          "Private equity operations",
          "Value creation",
          "Operating partner workflows",
          "EBITDA improvement",
          "Portfolio company KPIs",
        ],
      },
      {
        "@type": "ItemList",
        "@id": `${absoluteUrl("/offerings")}#paid-operating-assets`,
        name: "Paid operating assets for private equity value creation",
        itemListElement: productLines.map((line, index) => ({
          "@type": "ListItem",
          position: index + 1,
          name: line.title,
          description: line.description,
          url: absoluteUrl("/offerings"),
        })),
      },
    ],
  };

  return (
    <div className="home-page">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <section className="hero">
        <div className="wrap hero__inner">
          <h1>Private equity operations, from thesis to exit.</h1>
          <p className="lead">
            Atlas IQ researches markets and companies, grounded in PE operating briefings.
          </p>
          <div className="actions">
            <Link href="/atlas-iq/chat" className="btn btn--primary">
              Try Atlas IQ
              <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
            </Link>
            <Link href="/fundamentals" className="btn btn--ghost">
              Explore the Knowledge Base
            </Link>
          </div>
          <ul className="hero__proof" aria-label="Platform strengths">
            {heroProofPoints.map((point) => (
              <li key={point}>
                <Check size={14} strokeWidth={2.2} aria-hidden="true" />
                {point}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section section--navy" aria-labelledby="atlas-heading">
        <div className="wrap split">
          <div className="split__text">
            <div className="section-head">
              <p className="product-mark">
                <Layers size={18} strokeWidth={1.8} aria-hidden="true" />
                Atlas IQ
              </p>
              <h2 id="atlas-heading" className="mt-5">AI-powered PE research, grounded in real sources.</h2>
              <p className="lead">
                Atlas IQ delivers consulting-grade market landscape analysis and company
                deep-dives. Every claim is sourced. Export to PDF or Word when you need
                the deliverable, not the conversation.
              </p>
            </div>
            <ol className="feature-list">
              {[
                "Market landscape research with competitive positioning",
                "Company deep-dives across financials, operations, and strategy",
                "Source-verified analysis with confidence scoring",
                "PDF and Word export for board packs and memos",
              ].map((text) => (
                <li key={text}>{text}</li>
              ))}
            </ol>
            <div className="actions">
              <Link href="/atlas-iq/chat" className="btn btn--on-navy">
                Try Atlas IQ
                <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
              </Link>
            </div>
          </div>

          <figure className="m-0">
            <div className="answer">
              <div className="answer__bar">
                <span className="answer__mode">
                  <Sparkles size={14} strokeWidth={1.8} aria-hidden="true" />
                  Market Mode
                </span>
                <span>Atlas IQ</span>
              </div>
              <p className="answer__query">Landscape: tech-enabled HCM platforms, mid-market</p>
              <div className="answer__body">
                <div className="answer__block">
                  <h3>Executive Summary</h3>
                  <p>
                    A fragmented field where payroll-led suites are moving into benefits and
                    compliance. Consolidation favours platforms whose workflows are embedded in
                    the customer&rsquo;s month-end close.
                  </p>
                </div>
                <div className="answer__block">
                  <h3>Competitive Map</h3>
                  <table className="answer__table">
                    <thead>
                      <tr>
                        <th scope="col">Segment</th>
                        <th scope="col">Position</th>
                        <th scope="col">Diligence question</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr>
                        <td>Payroll-led suites</td>
                        <td>Sticky core, broad attach</td>
                        <td>How much revenue is modules?</td>
                      </tr>
                      <tr>
                        <td>Workforce management</td>
                        <td>Deep in scheduling</td>
                        <td>Can it own payroll?</td>
                      </tr>
                      <tr>
                        <td>Point solutions</td>
                        <td>Fast, narrow</td>
                        <td>Who absorbs them?</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <div className="answer__block">
                  <h3>Operating Levers</h3>
                  <ul className="answer__levers">
                    <li><ArrowRight size={13} strokeWidth={2} aria-hidden="true" />Attach benefits administration to the payroll base</li>
                    <li><ArrowRight size={13} strokeWidth={2} aria-hidden="true" />Price on modules, not seats</li>
                  </ul>
                </div>
                <div className="answer__sources" aria-label="Sources">
                  <span className="source-tag">SEC 10-K</span>
                  <span className="source-tag">Gartner</span>
                  <span className="source-tag">S&amp;P Cap IQ</span>
                </div>
              </div>
            </div>
            <figcaption className="answer-caption">An example answer, shortened. Your questions get the full report with every source linked.</figcaption>
          </figure>
        </div>
      </section>

      <section className="section section--band" aria-label="Search the knowledge base">
        <div className="wrap">
          <SearchPanel items={allContent} />
        </div>
      </section>

      <section className="section" aria-labelledby="agenda-heading">
        <div className="wrap split">
          <div className="split__text split__text--sticky">
            <div className="section-head">
              <h2 id="agenda-heading">Operating agendas, not modules.</h2>
              <p className="lead">
                <strong>{stats.fundamentals} fundamentals, {stats.playbooks} playbooks, and {stats.industries} industry briefings</strong> on PE operations.
              </p>
            </div>
            <ul className="index">
              {[
                {
                  title: "Underwrite the value creation agenda",
                  detail: "Start with sources of return, diligence, thesis quality, and the first 100 days.",
                  href: "/fundamentals/value-creation-planning" as Route,
                },
                {
                  title: "Pressure-test operating levers",
                  detail: "Move from problem diagnosis to action, KPI movement, EBITDA logic, and buyer narrative.",
                  href: "/playbooks" as Route,
                },
                {
                  title: "Read industries like an operator",
                  detail: "Understand business model quality, cost structure, operating issues, and exit readiness.",
                  href: "/industries" as Route,
                },
              ].map((agenda) => (
                <li key={agenda.title}>
                  <Link href={agenda.href} className="index__row index__row--plain">
                    <span className="min-w-0">
                      <span className="index__title">{agenda.title}</span>
                      <span className="index__summary">{agenda.detail}</span>
                    </span>
                    <ArrowRight size={18} strokeWidth={1.6} className="index__go" aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div className="index-group">
              <div className="index-group__head">
                <h3>Featured briefings</h3>
                <Link href="/playbooks" className="text-link">View all</Link>
              </div>
              <ContentIndex columns={2}>
                {playbooks.map((item) => (
                  <ContentCard key={item.slug} title={item.title} description={item.summary} href={hrefFor(item)} tag={tagFor(item)} meta={metaFor(item)} />
                ))}
              </ContentIndex>
            </div>
            <div className="index-group">
              <div className="index-group__head">
                <h3>Industry intelligence</h3>
                <Link href="/industries" className="text-link">View all</Link>
              </div>
              <ContentIndex columns={2}>
                {industries.map((item) => (
                  <ContentCard key={item.slug} title={item.title} description={item.summary} href={hrefFor(item)} tag={tagFor(item)} meta={metaFor(item)} />
                ))}
              </ContentIndex>
            </div>
          </div>
        </div>
      </section>

      <section className="section section--band" aria-labelledby="cycle-heading">
        <div className="wrap split">
          <div className="split__text split__text--sticky">
            <div className="section-head">
              <h2 id="cycle-heading">From operating issue to exit narrative.</h2>
              <p className="lead">
                Built around the actual PE operating cycle: diagnose the issue,
                understand the lever, generate the work product, and connect the
                output to EBITDA, cash, or exit value.
              </p>
            </div>
          </div>
          <ol className="steps">
            {[
              { label: "Identify Leakage", desc: "Pinpoint margin degradation or trapped working capital." },
              { label: "Root Cause", desc: "Isolate the operational friction or data gap." },
              { label: "Execute Playbook", desc: "Deploy standard operating procedures and tech." },
              { label: "Track Impact", desc: "Measure EBITDA lift and cash conversion." },
              { label: "Exit Narrative", desc: "Frame the fix as a de-risked, scalable capability." },
            ].map((step) => (
              <li key={step.label}>
                <h3>{step.label}</h3>
                <p>{step.desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section" aria-labelledby="assets-heading">
        <div className="wrap">
          <div className="catalog-head">
            <h2 id="assets-heading">Paid assets for the workflows behind the briefings.</h2>
            <p>
              Excel models, AI project kits, and skill packages for the workflows behind the briefings.
            </p>
          </div>

          <table className="price-table price-table--compact">
            <thead>
              <tr>
                <th scope="col">Asset</th>
                <th scope="col">What you get</th>
                <th scope="col">Price</th>
              </tr>
            </thead>
            <tbody>
              {productLines.map((line) => (
                <tr key={line.title}>
                  <td className="price-table__name">{line.title}</td>
                  <td>
                    <p className="price-table__desc">{line.description}</p>
                    <ul className="price-table__examples">
                      {line.examples.slice(0, 2).map((example) => (
                        <li key={example}>{example}</li>
                      ))}
                    </ul>
                  </td>
                  <td className="price-table__price">{line.price}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {leadOffering && (
            <p className="bundle-line">
              <span>
                <strong>{leadOffering.title}</strong>, {leadOffering.price}. {leadOffering.description}
              </span>
              <span className="actions">
                <Link href="/offerings#toolkit" className="text-link">
                  Get the Toolkit
                  <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
                </Link>
                <Link href="/offerings#toolkit" className="text-link">Shop bundles</Link>
              </span>
            </p>
          )}
        </div>
      </section>

      <section className="section section--band" aria-labelledby="close-heading">
        <div className="wrap split split--even">
          <div className="split__text">
            <div className="section-head">
              <h2 id="close-heading">Start building your operating edge.</h2>
              <p className="lead">
                Explore the knowledge base for free, or get the full toolkit with models,
                projects, and skills for PE value creation.
              </p>
            </div>
            <div className="actions">
              <Link href="/atlas-iq/chat" className="btn btn--ghost">
                Ask Atlas IQ
                <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
              </Link>
              <Link href="/fundamentals" className="text-link">
                Explore Knowledge Base
              </Link>
            </div>
          </div>
          <ul className="quick-links">
            {([
              ["KPI Reference", "/kpis" as Route],
              ["AI Opportunity Lens", "/playbooks/ai-opportunity-identification" as Route],
              ["100-Day Plan", "/playbooks/100-day-value-creation-plan" as Route],
            ] as const).map(([label, href]) => (
              <li key={label}>
                <Link href={href}>
                  {label}
                  <ArrowRight size={20} strokeWidth={1.6} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
