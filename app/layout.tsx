import type { Metadata } from "next";
import { IBM_Plex_Sans, JetBrains_Mono, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ToastProvider } from "@/components/ui/ToastContext";

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-plex",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-space-grotesk",
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "TrustLend — Reputation-Based Micro-Lending for Everyone",
  description:
    "TrustLend is a decentralized micro-lending marketplace that empowers unbanked gig workers and freelancers in emerging markets to access credit based on real financial behavior — not collateral or credit history.",
  keywords: [
    "TrustLend",
    "micro-lending",
    "DeFi",
    "blockchain",
    "Stellar",
    "reputation score",
    "unbanked",
    "gig economy",
    "crypto lending",
  ],
  authors: [{ name: "TrustLend" }],
  icons: {
    icon: "/logo.png",
    shortcut: "/logo.png",
    apple: "/logo.png",
  },
  openGraph: {
    title: "TrustLend — Reputation-Based Micro-Lending",
    description:
      "Access credit based on real financial behavior. 1.7 billion unbanked adults deserve better.",
    type: "website",
    images: [{ url: "/logo.png", width: 512, height: 512, alt: "TrustLend Logo" }],
  },
};

/**
 * RootLayout – Server Component
 *
 * The app-wide HTML shell. Loads the Inter / Plus Jakarta Sans / JetBrains Mono
 * fonts, then wraps every page
 * in {@link ThemeProvider} configured for class-based theming
 * (`attribute="class"`) with the preference persisted under the
 * `trustlend-theme` localStorage key. `suppressHydrationWarning` on `<html>` is
 * required because next-themes mutates the `class` before React hydrates.
 *
 * @param props - Layout props.
 * @param props.children - The active route's rendered page.
 * @returns The root `<html>`/`<body>` document for the application.
 */
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full" data-scroll-behavior="smooth" suppressHydrationWarning>
      <body className={`${ibmPlexSans.variable} ${spaceGrotesk.variable} ${jetbrains.variable} flex min-h-full flex-col bg-bg font-sans text-fg antialiased`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          storageKey="trustlend-theme"
          disableTransitionOnChange
        >
          <ToastProvider>
            {children}
          </ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
