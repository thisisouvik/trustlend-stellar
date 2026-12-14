import {
  FaqSection,
  HeroSection,
  HowItWorksSection,
  SiteFooter,
  SiteHeader,
  TrustBadgesSection,
} from "@/components/landing";
import { getSessionUser } from "@/lib/auth/session";
import {
  faqItems,
  footerLinks,
  heroContent,
  howItWorksSteps,
  navItems,
  trustBadges,
} from "@/lib/content/landing-content";

export default async function Home() {
  const isAuthenticated = Boolean(await getSessionUser());

  return (
    <div className="site-shell bg-surface">
      <SiteHeader items={navItems} isAuthenticated={isAuthenticated} />

      <main>
        <HeroSection content={heroContent} isAuthenticated={isAuthenticated} />
        <HowItWorksSection steps={howItWorksSteps} isAuthenticated={isAuthenticated} />
        <TrustBadgesSection badges={trustBadges} />
        <FaqSection items={faqItems} />
      </main>

      <SiteFooter links={footerLinks} />
    </div>
  );
}
