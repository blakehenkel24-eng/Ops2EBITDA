import Link from 'next/link';
import { Ops2EBITDALogo } from './Ops2EBITDALogo';
import { ClientNav } from './ClientNav';
import { PRODUCT_CHAT_PATH, PRODUCT_NAME } from "@/lib/product";
import { BRAND_ONLINESS, BRAND_THESIS } from "@/lib/brand";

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
            {BRAND_THESIS}
          </p>

          <div className="footer__grid">
            <div>
              <Link href="/" aria-label="Ops2EBITDA home">
                <Ops2EBITDALogo />
              </Link>
              <p className="footer__about mt-4">
                {BRAND_ONLINESS}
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
                <FooterLink href={PRODUCT_CHAT_PATH}>Ask {PRODUCT_NAME}</FooterLink>
                <FooterLink href="/samples">Sample memos</FooterLink>
                <FooterLink href="/method">How a memo is built</FooterLink>
                <FooterLink href="/ai-for-pe-professionals">AI for PE</FooterLink>
              </ul>
            </nav>
          </div>

          <div className="footer__legal">
            <p>© {new Date().getFullYear()} Ops2EBITDA</p>
            <p>Operating research for private equity</p>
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
