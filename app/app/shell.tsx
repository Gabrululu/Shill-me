"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import idl from "../../shared/shill_me.json";
import { Footer, Hero, HowItWorks } from "./home";
import { I18nProvider, LanguageSwitch, useI18n } from "../lib/i18n";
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
          <Image src="/logo.svg" alt="" aria-hidden="true" width={36} height={36} priority className="size-9 rounded-sm" />
          <span className="font-serif text-3xl">Shill me</span>
        </Link>
        <a href="/#faq-modo-de-prueba" title={t("testModeHint")} aria-label={`${t("testMode")}: ${t("testModeHint")}`}
          className="rounded-sm border border-primary/40 bg-primary/10 px-2 py-1 font-mono text-xs uppercase text-primary transition-colors duration-100 hover:bg-primary/20">
          {t("testMode")} <span aria-hidden>?</span>
        </a>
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

const Connected = dynamic(() => import("./workspace"), {
  ssr: false,
  loading: WorkspaceLoading,
});

function WorkspaceLoading() {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-7xl space-y-4 px-5 py-10">
      <p role="status" className="text-sm text-muted-foreground">{t("loadingData")}</p>
      <div aria-hidden="true" className="h-24 rounded-sm border border-border bg-card motion-safe:animate-pulse" />
    </div>
  );
}

function Site({ screen }: { screen: ScreenName }) {
  const { t } = useI18n();
  const [accountSlot, setAccountSlot] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <Header screen={screen}>
        <div ref={setAccountSlot} className="min-h-11 min-w-24 empty:rounded-sm empty:bg-secondary" />
      </Header>
      <main>
        {screen === "dashboard" && <><Hero /><HowItWorks /></>}
        <Connected screen={screen} accountSlot={accountSlot} loading={<WorkspaceLoading />} />
      </main>
      <Footer program={
        <a className="text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
          href={`https://explorer.solana.com/address/${idl.address}?cluster=devnet`} target="_blank" rel="noreferrer">
          {t("footerProgram")}
        </a>
      } />
    </>
  );
}

export function Shell({ screen }: { screen: ScreenName }) {
  return <I18nProvider><Site screen={screen} /></I18nProvider>;
}
