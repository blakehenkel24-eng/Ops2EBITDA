import { metaFor, tagFor } from "@/lib/format";
import { hrefFor } from "@/lib/routes";
import Link from "next/link";
import type { Route } from "next";
import type { Metadata } from "next";
import { ContentCard, ContentIndex } from "@/components/Cards";
import { absoluteUrl, pageMetadata, siteDescription, siteName } from "@/lib/seo";
import {
  getAllContent,
  getContentStats,
  getIndustries,
  getPlaybooks,
} from "@/lib/content";
import { SearchPanel } from "@/components/SearchPanel";
import { ArrowRight, BridgeMark, ReportMark } from "@/components/icons";
import { PRODUCT_CHAT_PATH, PRODUCT_NAME } from "@/lib/product";
import { BRAND_THESIS, RECEIPT } from "@/lib/brand";

const homeDescription =
  "Operating research for private equity: value creation playbooks, KPI logic, industry briefings, and Bridge research memos with a receipt for every claim.";

const SAMPLES_PATH = "/samples" as Route;
const METHOD_PATH = "/method" as Route;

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
          <h1>{BRAND_THESIS}</h1>
          <p className="lead">
            {PRODUCT_NAME} researches the market or company you name and writes the memo, with a
            receipt behind every figure.
          </p>
          <div className="actions">
            <Link href={PRODUCT_CHAT_PATH} className="btn btn--primary">
              Ask {PRODUCT_NAME}
              <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
            </Link>
            <Link href={SAMPLES_PATH} className="btn btn--ghost">
              Read a sample memo
            </Link>
          </div>
        </div>
      </section>

      <section className="section section--navy" aria-labelledby="atlas-heading">
        <div className="wrap split">
          <div className="split__text">
            <div className="section-head">
              <p className="product-mark">
                <BridgeMark size={18} aria-hidden="true" />
                {PRODUCT_NAME}
              </p>
              <h2 id="atlas-heading" className="mt-5">A memo you can take to IC, receipts attached.</h2>
              <p className="lead">
                Ask about a market or a company. {PRODUCT_NAME} plans the research, reads the
                filings and data, checks each figure against its quote, and writes the memo.
                Export it to PDF or Word for the deck.
              </p>
            </div>
            <div className="actions">
              <Link href={PRODUCT_CHAT_PATH} className="btn btn--on-navy">
                Ask {PRODUCT_NAME}
                <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
              </Link>
              <Link href={METHOD_PATH} className="home-navy-link">
                How a memo is built
              </Link>
            </div>
          </div>

          <figure className="m-0">
            <div className="answer">
              <div className="answer__bar">
                <span className="answer__mode">
                  <ReportMark size={14} strokeWidth={1.8} aria-hidden="true" />
                  Market report
                </span>
                <span>{PRODUCT_NAME}</span>
              </div>
              <p className="answer__query">Landscape: tech-enabled HCM platforms, mid-market</p>
              <div className="answer__body">
                <div className="answer__block">
                  <h3>Executive summary</h3>
                  <p>
                    A fragmented field where payroll-led suites are moving into benefits and
                    compliance. Consolidation favours platforms whose workflows are embedded in
                    the customer&rsquo;s month-end close.
                  </p>
                </div>
                <div className="answer__block">
                  <h3>Competitive map</h3>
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
                  <h3>Operating levers</h3>
                  <ul className="answer__levers">
                    <li><ArrowRight size={13} strokeWidth={2} aria-hidden="true" />Attach benefits administration to the payroll base</li>
                    <li><ArrowRight size={13} strokeWidth={2} aria-hidden="true" />Price on modules, not seats</li>
                  </ul>
                </div>
                <div className="answer__sources" aria-label={RECEIPT.title}>
                  <span className="source-tag">sec.gov · 10-K</span>
                  <span className="source-tag">bls.gov · QCEW</span>
                  <span className="source-tag">advocacy.sba.gov</span>
                </div>
              </div>
            </div>
            <figcaption className="answer-caption">An example memo, shortened. A full memo links a receipt to every figure.</figcaption>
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
              <h2 id="agenda-heading">Most value creation plans stall on ownership, not ideas.</h2>
              <p className="lead">
                <strong>{stats.fundamentals} fundamentals, {stats.playbooks} playbooks and {stats.industries} industry briefings</strong>, written for the people who own the plan.
              </p>
            </div>
            <ul className="index">
              {[
                {
                  title: "Underwrite the value creation agenda",
                  detail: "Sources of return, diligence, thesis quality and the first 100 days.",
                  href: "/fundamentals/value-creation-planning" as Route,
                },
                {
                  title: "Pressure-test operating levers",
                  detail: "From diagnosis to action, the KPI that moves, the EBITDA logic and the buyer story.",
                  href: "/playbooks" as Route,
                },
                {
                  title: "Read industries like an operator",
                  detail: "Business model quality, cost structure, the usual operating problems and exit readiness.",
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
                <h3>Playbooks</h3>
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
                <h3>Industry briefings</h3>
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
              <h2 id="cycle-heading">A fix is worth what the next buyer will pay for it.</h2>
              <p className="lead">
                Every briefing follows the same cycle: find the leak, find the cause,
                run the play, measure it in EBITDA and cash, then sell it at exit.
              </p>
            </div>
          </div>
          <ol className="steps">
            {[
              { label: "Find the leak", desc: "Margin erosion, or cash trapped in working capital." },
              { label: "Find the cause", desc: "The process, data gap or incentive behind it." },
              { label: "Run the play", desc: "One owner, a weekly cadence, a re-baseline at day 60." },
              { label: "Measure it", desc: "EBITDA lift and cash conversion against the entry baseline." },
              { label: "Sell it", desc: "Show the fix as a repeatable capability a buyer will underwrite." },
            ].map((step) => (
              <li key={step.label}>
                <h3>{step.label}</h3>
                <p>{step.desc}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section section--band" aria-labelledby="close-heading">
        <div className="wrap split split--even">
          <div className="split__text">
            <div className="section-head">
              <h2 id="close-heading">Bring a market or a company. Leave with a memo.</h2>
              <p className="lead">
                The knowledge base is free to read. {PRODUCT_NAME} researches the market or
                company you name and shows its receipts.
              </p>
            </div>
            <div className="actions">
              <Link href={PRODUCT_CHAT_PATH} className="btn btn--ghost">
                Ask {PRODUCT_NAME}
                <ArrowRight size={16} strokeWidth={2} aria-hidden="true" />
              </Link>
              <Link href={SAMPLES_PATH} className="text-link">
                Read a sample memo
              </Link>
            </div>
          </div>
          <ul className="quick-links">
            {([
              ["How a memo is built", METHOD_PATH],
              ["KPI reference", "/kpis" as Route],
              ["The 100-day plan", "/playbooks/100-day-value-creation-plan" as Route],
              ["Where AI moves EBITDA", "/playbooks/ai-opportunity-identification" as Route],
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
