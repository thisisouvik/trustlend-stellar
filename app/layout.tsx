import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { ThemeProvider } from "@/components/ThemeProvider";
import { ToastProvider } from "@/components/ui/ToastContext";

const inter = localFont({
  src: "../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2",
  variable: "--font-inter",
  weight: "100 900",
});

const jakarta = localFont({
  src: "../node_modules/@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2",
  variable: "--font-jakarta",
  weight: "200 800",
});

const jetbrains = localFont({
  src: "../node_modules/@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-wght-normal.woff2",
  variable: "--font-jetbrains",
  weight: "100 800",
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: "TrustLend — Reputation-Based Micro-Lending for Everyone",
  description:
    "Borrow and fund peer-to-peer loans on Stellar. Explore repayment history, lending pools and open-source contracts.",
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
    icon: "/mark.svg",
    shortcut: "/mark.svg",
    apple: "/logo.png",
  },
  openGraph: {
    title: "TrustLend — Reputation-Based Micro-Lending",
    description:
      "Explore reputation-based loans and lending pools on Stellar.",
    type: "website",
    images: [{ url: "/assets/stellar.png", alt: "Stellar coin on glass layers" }],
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
      <body className={`${inter.variable} ${jakarta.variable} ${jetbrains.variable} flex min-h-full flex-col bg-bg font-sans text-fg antialiased`}>
        <ThemeProvider
          attribute="class"
          defaultTheme="light"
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
