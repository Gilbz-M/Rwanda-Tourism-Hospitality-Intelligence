import Link from "next/link";

const NAV_ITEMS = [
  { label: "Research Reviews", href: "/research" },
  { label: "Data & Reports", href: "/reports" },
  { label: "Opportunities", href: "/opportunities" },
  { label: "Research Portal", href: "/portal" },
  { label: "About", href: "/about" },
];

export default function SiteHeader() {
  return (
    <header className="site-header">
      <Link
        className="brand"
        href="/"
        aria-label="Rwanda Tourism Intelligence home"
      >
        <span className="brand-mark">R</span>
        <span className="brand-name">
          RWANDA
          <strong>TOURISM INTELLIGENCE</strong>
        </span>
      </Link>

      <nav className="main-nav" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => (
          <Link key={item.href} href={item.href}>
            {item.label}
          </Link>
        ))}
      </nav>

      <div className="flex items-center gap-3">
        <Link className="header-link" href="/research">
          Explore reviews <span aria-hidden="true">↗</span>
        </Link>
        <Link
          href="/login"
          className="text-xs font-semibold text-[#173d32] hover:text-[#b89a5b]"
        >
          Admin
        </Link>
      </div>
    </header>
  );
}
