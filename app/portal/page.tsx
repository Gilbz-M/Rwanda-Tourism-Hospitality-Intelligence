import SiteHeader from "@/components/public/site-header";
import SiteFooter from "@/components/public/site-footer";
import PortalForms from "@/components/public/portal-forms";

export default function PortalPage() {
  return (
    <main className="min-h-screen bg-[#f7f5ef] text-[#252b27]">
      <SiteHeader />

      <section className="bg-[#173d32] px-[7%] py-16 text-white">
        <div className="eyebrow">
          <span className="eyebrow-line" />
          RESEARCH SERVICES &amp; ACADEMIC SUPPORT
        </div>
        <h1 className="mt-4 font-['Playfair_Display',Georgia,serif] text-4xl font-medium sm:text-5xl">
          Research Request <em className="text-[#b89a5b]">Portal</em>
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-relaxed text-[#d5ddd7]">
          Commission independent tourism, hospitality or aviation research — or
          use our integrity-focused dissertation structure planner grounded in
          official institutional sources.
        </p>
      </section>

      <section className="px-[7%] py-12">
        <PortalForms />
      </section>

      <SiteFooter />
    </main>
  );
}
