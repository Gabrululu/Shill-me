"use client";

import dynamic from "next/dynamic";
import Link from "next/link";

export type ScreenName = "dashboard" | "campaigns" | "creator" | "agent";

export const links: { screen: ScreenName; href: string; label: string }[] = [
  { screen: "dashboard", href: "/", label: "Dashboard" },
  { screen: "campaigns", href: "/campaigns", label: "Campaigns" },
  { screen: "creator", href: "/creator", label: "Creator" },
  { screen: "agent", href: "/agent", label: "Agent log" },
];

export function Header({ screen, children }: { screen: ScreenName; children?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
        <Link href="/" className="flex items-center gap-2.5">
          <span aria-hidden className="grid size-9 place-items-center rounded-sm bg-primary font-display text-xl text-primary-foreground">S</span>
          <span className="font-serif text-3xl">Shill me</span>
        </Link>
        <span className="rounded-sm border border-primary/40 bg-primary/10 px-2 py-1 font-mono text-xs uppercase text-primary">Devnet</span>
        <nav aria-label="Main navigation" className="order-last flex w-full gap-1 overflow-auto md:order-none md:ml-auto md:w-auto">
          {links.map((link) => (
            <Link key={link.screen} href={link.href} aria-current={screen === link.screen ? "page" : undefined} className={`shrink-0 px-2 py-2 text-sm font-semibold uppercase md:px-3 ${screen === link.screen ? "text-primary" : "text-muted-foreground hover:text-foreground"}`}>
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto md:ml-0">{children}</div>
      </div>
    </header>
  );
}

export function Hero() {
  return (
    <section className="relative overflow-hidden border-b border-border bg-glow">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-12 md:py-20 lg:grid-cols-[1.5fr_1fr]">
        <div>
          <h1 className="font-display text-[clamp(3.1rem,6.5vw,6.75rem)] leading-[.98] tracking-tight">
            <span className="block text-primary">Marketing paid by</span>
            <span className="block">the market.</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">Trading fees fund a treasury on Solana. The treasury pays vetted creators after the verifier approves each post.</p>
        </div>
        <div className="relative hidden min-h-64 items-center justify-center lg:flex" aria-hidden>
          <div className="halftone absolute inset-0 opacity-40 [mask-image:radial-gradient(ellipse,black,transparent_70%)]" />
          <span className="relative font-serif text-[8rem] leading-none text-primary">Shill me</span>
        </div>
      </div>
    </section>
  );
}

const Connected = dynamic(() => import("./workspace"), {
  ssr: false,
  loading: () => <p className="mx-auto max-w-7xl px-5 py-10 text-muted-foreground">Loading wallet and Solana connection…</p>,
});

export function Shell({ screen }: { screen: ScreenName }) {
  return <Connected screen={screen} />;
}
