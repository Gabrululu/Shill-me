"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { LanguageSwitch, useI18n } from "../lib/i18n";
import type { MessageKey } from "../lib/messages";

export type ScreenName = "dashboard" | "campaigns" | "creator" | "agent";

export const links: { screen: ScreenName; href: string; label: MessageKey }[] = [
  { screen: "dashboard", href: "/", label: "navHome" },
  { screen: "campaigns", href: "/campaigns", label: "navCampaigns" },
  { screen: "creator", href: "/creator", label: "navCreator" },
  { screen: "agent", href: "/agent", label: "navResults" },
];

export function Header({ screen, children }: { screen: ScreenName; children?: React.ReactNode }) {
  const { t } = useI18n();
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
        <Link href="/" className="flex items-center gap-2.5">
          <span aria-hidden className="grid size-9 place-items-center rounded-sm bg-primary font-display text-xl text-primary-foreground">S</span>
          <span className="font-serif text-3xl">Shill me</span>
        </Link>
        <span className="rounded-sm border border-primary/40 bg-primary/10 px-2 py-1 font-mono text-xs uppercase text-primary">{t("testMode")}</span>
        <nav aria-label={t("mainNav")} className="order-last flex w-full gap-1 overflow-auto md:order-none md:ml-auto md:w-auto">
          {links.map((link) => (
            <Link key={link.screen} href={link.href} aria-current={screen === link.screen ? "page" : undefined} className={`shrink-0 px-2 py-2 text-sm font-semibold uppercase md:px-3 ${screen === link.screen ? "text-primary" : "text-muted-foreground hover:text-foreground"}`}>
              {t(link.label)}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex flex-wrap items-center gap-2 md:ml-0"><LanguageSwitch />{children}</div>
      </div>
    </header>
  );
}

export function Hero() {
  const { t } = useI18n();
  return (
    <section className="relative overflow-hidden border-b border-border bg-glow">
      <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-12 md:py-20 lg:grid-cols-[1.5fr_1fr]">
        <div>
          <h1 className="font-display text-[clamp(3.1rem,6.5vw,6.75rem)] leading-[.98] tracking-tight">
            <span className="block text-primary">{t("heroTitle1")}</span>
            <span className="block">{t("heroTitle2")}</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">{t("heroBody")}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/campaigns/" className="rounded-sm bg-primary px-5 py-3 font-semibold text-primary-foreground">{t("heroCampaigns")}</Link>
            <Link href="/creator/" className="rounded-sm border border-border px-5 py-3 font-semibold hover:border-primary">{t("heroHow")}</Link>
          </div>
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
  loading: () => <p className="mx-auto max-w-7xl px-5 py-10 text-muted-foreground">Shill me…</p>,
});

export function Shell({ screen }: { screen: ScreenName }) {
  return <Connected screen={screen} />;
}
