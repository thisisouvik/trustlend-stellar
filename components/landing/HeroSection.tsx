import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Check, CodeXml, Layers, ShieldCheck, Wallet } from "lucide-react";
import { buttonClasses } from "@/components/ui/button";
import type { HeroContent } from "@/types/landing";
import "./hero.css";

const features = [
  { icon: Wallet, title: "Self-custody", detail: "Your keys stay in your wallet." },
  { icon: Layers, title: "Peer-to-peer", detail: "Fund loans directly or through pools." },
  { icon: CodeXml, title: "Open source", detail: "Inspect the contracts on GitHub." },
];

export function HeroSection({ content, isAuthenticated }: { content: HeroContent; isAuthenticated: boolean }) {
  return (
    <section id="home" className="intro">
      <div className="crypto-container">
        <div className="intro-layout">
          <div className="intro-copy">
            <span className="inline-flex items-center gap-2 rounded-full border border-primary/15 bg-primary-soft/60 px-3 py-1.5 text-sm font-semibold text-primary-soft-fg">
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <circle cx="10" cy="10" r="6.8" />
                <path d="M1 13 19 4M1 16 19 7" />
              </svg>
              {content.eyebrow}
            </span>
            <h1 className="font-display">{content.titleMain} <span>{content.titleAccent}</span></h1>
            <p className="max-w-[485px] text-base leading-relaxed text-fg-muted sm:text-lg">{content.description}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={isAuthenticated ? "/dashboard" : "/auth?role=borrower"} className={buttonClasses({size:"lg", className:"max-sm:px-4 max-sm:text-sm"})}>
                {isAuthenticated ? "Open dashboard" : "Borrow funds"} <ArrowRight size={18} />
              </Link>
              <Link href={isAuthenticated ? "#how-it-works" : "/auth?role=lender"} className={buttonClasses({size:"lg", variant:"outline", className:"max-sm:px-4 max-sm:text-sm"})}>
                {isAuthenticated ? "How it works" : "Start lending"} <ArrowUpRight size={18} />
              </Link>
            </div>
          </div>
          <div className="intro-art" aria-hidden="true">
            <Image priority src="/assets/stellar.png" width={1254} height={1254} sizes="(max-width: 800px) 90vw, 540px" alt="" />
            <div className="satellites"><i /><i /></div>
            <div className="example score">
              <span className="flex items-center gap-2"><ShieldCheck size={17} className="text-primary" />Trust score</span>
              <strong>820 <small>/ 1,000</small></strong>
              <div><i /></div>
            </div>
            <div className="example paid">
              <span><Check size={18} strokeWidth={3} /></span>
              Loan repaid
            </div>
          </div>
        </div>
        <ul className="grid gap-6 border-t border-border py-9 md:grid-cols-3">
          {features.map(({ icon: Icon, title, detail }) => (
            <li key={title} className="flex items-center gap-4 md:justify-center md:first:justify-start md:last:justify-end">
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary"><Icon size={23} /></span>
              <div>
                <h2 className="font-display font-bold">{title}</h2>
                <p className="mt-1 text-sm text-fg-muted">{detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
