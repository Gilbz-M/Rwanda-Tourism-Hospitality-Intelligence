import Link from "next/link";

export default function SiteFooter() {
  return (
    <footer className="site-footer">
      <Link className="brand footer-brand" href="/">
        <span className="brand-mark">R</span>
        <span className="brand-name">
          RWANDA
          <strong>TOURISM INTELLIGENCE</strong>
        </span>
      </Link>

      <div className="flex flex-wrap gap-6 text-xs text-[#c5d1c8]">
        <Link href="/research" className="hover:text-[#b89a5b]">
          Research Reviews
        </Link>
        <Link href="/reports" className="hover:text-[#b89a5b]">
          Data &amp; Reports
        </Link>
        <Link href="/opportunities" className="hover:text-[#b89a5b]">
          Opportunities
        </Link>
        <Link href="/portal" className="hover:text-[#b89a5b]">
          Request Research
        </Link>
        <Link href="/about" className="hover:text-[#b89a5b]">
          Methodology &amp; About
        </Link>
        <Link href="/login" className="hover:text-[#b89a5b]">
          Admin Portal
        </Link>
      </div>

      <span className="copyright">
        © {2026} Rwanda Tourism &amp; Hospitality Intelligence
      </span>
    </footer>
  );
}
