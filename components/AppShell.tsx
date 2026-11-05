import Link from 'next/link';
import { Ops2EBITDALogo } from './Ops2EBITDALogo';
import { ClientNav } from './ClientNav';

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col">
      <header className="site-header topbar">
        <div className="wrap topbar__inner">
          <Link href="/" aria-label="Ops2EBITDA home" className="shrink-0">
            <Ops2EBITDALogo />
          </Link>
          <ClientNav />
        </div>
      </header>
      <main className="flex-1 w-full">
        {children}
      </main>
      <footer className="site-footer footer">
        <div className="wrap">
          <p className="footer__statement">
            Knowledge, tools, and intelligence in one platform.
          </p>

          <div className="footer__grid">
            <div>
              <Link href="/" aria-label="Ops2EBITDA home">
                <Ops2EBITDALogo />
              </Link>
              <p className="footer__about mt-4">
                Private equity operations knowledge base and AI-powered research tools for value creation.
              </p>
            </div>

            <nav className="footer__col" aria-label="Knowledge">
              <h2>Knowledge</h2>
              <ul>
                <FooterLink href="/fundamentals">Fundamentals</FooterLink>
                <FooterLink href="/playbooks">Playbooks</FooterLink>
                <FooterLink href="/industries">Industries</FooterLink>
                <FooterLink href="/kpis">KPIs</FooterLink>
              </ul>
            </nav>

            <nav className="footer__col" aria-label="Product">
              <h2>Product</h2>
              <ul>
                <FooterLink href="/atlas-iq/chat">Atlas IQ</FooterLink>
                <FooterLink href="/offerings#toolkit">Operating Assets</FooterLink>
                <FooterLink href="/ai-for-pe-professionals">AI for PE</FooterLink>
              </ul>
            </nav>

            <nav className="footer__col" aria-label="Company">
              <h2>Company</h2>
              <ul>
                <FooterLink href="/offerings#toolkit">Pricing</FooterLink>
              </ul>
            </nav>
          </div>

          <div className="footer__legal">
            <p>© {new Date().getFullYear()} Ops2EBITDA</p>
            <p>Private Equity Operations Knowledge Base</p>
          </div>
        </div>
      </footer>
    </div>
  );
}

function FooterLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <li>
      <Link href={href}>{children}</Link>
    </li>
  );
}
