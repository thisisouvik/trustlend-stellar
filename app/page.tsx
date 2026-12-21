import {
  FaqSection,
  HeroSection,
  HowItWorksSection,
  SiteFooter,
  SiteHeader,
  TrustBadgesSection,
} from "@/components/landing";
import { LandingShell } from "@/components/PageMotion";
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
  let isAuthenticated = false;
  try {
    isAuthenticated = Boolean(await getSessionUser());
  } catch {
    isAuthenticated = false;
  }

  return (
    <LandingShell>
      <SiteHeader items={navItems} isAuthenticated={isAuthenticated} />

      <main>
        <HeroSection content={heroContent} isAuthenticated={isAuthenticated} />
        <HowItWorksSection steps={howItWorksSteps} isAuthenticated={isAuthenticated} />
        <TrustBadgesSection badges={trustBadges} />
        <FaqSection items={faqItems} />
      </main>

      <SiteFooter links={footerLinks} />
    </LandingShell>
  );
}
