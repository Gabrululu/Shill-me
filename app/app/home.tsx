"use client";

import Link from "next/link";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { useI18n } from "../lib/i18n";
import type { MessageKey } from "../lib/messages";

const section = "mx-auto max-w-7xl px-5 py-14 md:py-20";
const card = "rounded-sm border border-border bg-card p-6";

/** Animated explainer of the money flow. Static for visitors who prefer reduced motion. */
function FlowDiagram() {
  const { t } = useI18n();
  const node = (x: number, y: number, title: MessageKey, sub: MessageKey | null, strong = false) => (
    <g transform={`translate(${x} ${y})`}>
      <rect width="150" height="58" rx="4" className={strong ? "fill-primary/15 stroke-primary" : "fill-card stroke-border"} strokeWidth={strong ? 2 : 1} />
      <text x="75" y={sub ? 25 : 34} textAnchor="middle" className="fill-foreground text-[15px] font-bold uppercase">{t(title)}</text>
      {sub && <text x="75" y="44" textAnchor="middle" className="fill-muted-foreground text-[12.5px]">{t(sub)}</text>}
    </g>
  );
  const label = (x: number, y: number, text: MessageKey) => (
    <text x={x} y={y} textAnchor="middle" className="fill-primary font-mono text-[12px] uppercase">{t(text)}</text>
  );
  // Each moving token follows one of these paths. Ids are referenced by <mpath>.
  const paths = {
    fee: "M95 88 C95 120 150 130 175 152",
    budget: "M305 88 C305 120 250 130 225 152",
    post: "M305 282 C300 260 140 260 95 282",
    pay: "M200 210 C200 240 260 250 290 280",
  };
  return (
    <svg viewBox="0 0 400 350" role="img" aria-label={t("flowAlt")} className="h-auto w-full max-w-md font-sans">
      {Object.entries(paths).map(([id, d]) => (
        <path key={id} id={`flow-${id}`} d={d} fill="none" className="stroke-primary/45" strokeWidth="2" strokeDasharray="4 5" />
      ))}
      {node(20, 30, "flowTrades", "flowTradesSub")}
      {node(230, 30, "flowStartups", "flowStartupsSub")}
      {node(125, 152, "flowFund", "flowFundSub", true)}
      {node(20, 280, "flowAgent", "flowAgentSub")}
      {node(230, 280, "flowCreator", "flowCreatorSub")}
      {label(112, 126, "flowFee")}
      {label(290, 126, "flowBudget")}
      {label(200, 256, "flowPost")}
      {label(282, 238, "flowPay")}
      <g className="flow-motion">
        {(["fee", "budget"] as const).map((id, index) => (
          <circle key={id} r="6" className="fill-primary" visibility="hidden">
            <set attributeName="visibility" to="visible" begin={`${index * 0.8}s`} />
            <animateMotion dur="3.2s" begin={`${index * 0.8}s`} repeatCount="indefinite" calcMode="spline" keyTimes="0;1" keySplines="0.4 0 0.2 1">
              <mpath href={`#flow-${id}`} />
            </animateMotion>
          </circle>
        ))}
        <rect width="12" height="15" x="-6" y="-7.5" rx="1.5" className="fill-foreground" visibility="hidden">
          <set attributeName="visibility" to="visible" begin="1.6s" />
          <animateMotion dur="3.2s" begin="1.6s" repeatCount="indefinite" calcMode="spline" keyTimes="0;1" keySplines="0.4 0 0.2 1">
            <mpath href="#flow-post" />
          </animateMotion>
        </rect>
        <circle r="7" className="fill-success" visibility="hidden">
          <set attributeName="visibility" to="visible" begin="2.4s" />
          <animateMotion dur="3.2s" begin="2.4s" repeatCount="indefinite" calcMode="spline" keyTimes="0;1" keySplines="0.4 0 0.2 1">
            <mpath href="#flow-pay" />
          </animateMotion>
        </circle>
      </g>
    </svg>
  );
}

export function Hero() {
  const { t } = useI18n();
  return (
    <section className="relative overflow-hidden border-b border-border bg-glow">
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-12 md:py-20 lg:grid-cols-[1.25fr_1fr]">
        <div>
          <p className="label-caps text-primary">{t("heroEyebrow")}</p>
          <h1 className="mt-4 font-display text-[clamp(2.8rem,6vw,6rem)] leading-[.98] tracking-tight">
            <span className="block">{t("heroTitle1")}</span>
            <span className="block text-primary">{t("heroTitle2")}</span>
          </h1>
          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">{t("heroBody")}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href="/creator/" className="inline-flex min-h-11 items-center rounded-sm bg-primary px-5 py-3 font-semibold text-primary-foreground transition-[filter] duration-100 hover:brightness-110">{t("heroHow")}</Link>
            <Link href="/campaigns/" className="inline-flex min-h-11 items-center rounded-sm border border-border px-5 py-3 font-semibold transition-colors duration-100 hover:border-primary">{t("heroCampaigns")}</Link>
          </div>
          <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
            {(["perkFree", "perkGoogle", "perkNoInstall"] as const).map((perk) => (
              <li key={perk} className="flex items-center gap-2"><span aria-hidden className="text-success">✓</span>{t(perk)}</li>
            ))}
          </ul>
        </div>
        <div className="flex justify-center"><FlowDiagram /></div>
      </div>
    </section>
  );
}

/** Line icons drawn on a 48-unit grid; decorative, so hidden from assistive tech. */
const icons: Record<string, ReactNode> = {
  trades: <><path d="M10 18h26l-6-6M38 30H12l6 6" /><circle cx="24" cy="24" r="4" className="fill-primary stroke-none" /></>,
  campaign: <><path d="M10 20v8h6l14 8V12l-14 8h-6z" /><path d="M34 18a8 8 0 0 1 0 12M16 28l3 10h4" /></>,
  post: <><path d="M14 8h14l8 8v24H14z" /><path d="M28 8v8h8M19 24h12M19 30h8" /></>,
  verify: <><circle cx="24" cy="24" r="14" /><path d="m17 24 5 5 9-10" className="stroke-success" /></>,
};

function Icon({ name }: { name: keyof typeof icons }) {
  return (
    <svg aria-hidden viewBox="0 0 48 48" className="size-12 fill-none stroke-primary" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
      {icons[name]}
    </svg>
  );
}

export function HowItWorks() {
  const { t } = useI18n();
  const steps: [keyof typeof icons, MessageKey, MessageKey][] = [
    ["trades", "how1Title", "how1Body"],
    ["campaign", "how2Title", "how2Body"],
    ["post", "how3Title", "how3Body"],
    ["verify", "how4Title", "how4Body"],
  ];
  return (
    <section id="como-funciona" aria-labelledby="how-title" className={section + " scroll-mt-20"}>
      <h2 id="how-title" className="font-display text-4xl md:text-5xl">{t("howTitle")}</h2>
      <p className="mt-3 max-w-2xl text-muted-foreground">{t("howLead")}</p>
      <ol className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map(([icon, title, body], index) => (
          <li key={title} className={card + " relative space-y-4"}>
            <span aria-hidden className="absolute top-4 right-5 font-display text-5xl text-primary/20">{index + 1}</span>
            <Icon name={icon} />
            <h3 className="text-lg font-bold normal-case">{t(title)}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{t(body)}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function Trust({ guard }: { guard: ReactNode }) {
  const { t } = useI18n();
  return (
    <section aria-labelledby="trust-title" className="border-y border-border bg-card/40">
      <div className={section}>
        <h2 id="trust-title" className="font-display text-4xl md:text-5xl">{t("trustTitle")}</h2>
        <div className="mt-10 grid gap-4 lg:grid-cols-3">
          <article className={card + " space-y-3"}>
            <h3 className="text-lg font-bold normal-case">{t("trust1Title")}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{t("trust1Body")}</p>
            {guard}
          </article>
          <article className={card + " space-y-3"}>
            <h3 className="text-lg font-bold normal-case">{t("trust2Title")}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{t("trust2Body")}</p>
            <Link href="/agent/" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary underline underline-offset-4">{t("trustSee")}</Link>
          </article>
          <article className={card + " space-y-3"}>
            <h3 className="text-lg font-bold normal-case">{t("trust3Title")}</h3>
            <p className="text-sm leading-relaxed text-muted-foreground">{t("trust3Body")}</p>
          </article>
        </div>
      </div>
    </section>
  );
}

export function Audiences() {
  const { t } = useI18n();
  return (
    <section aria-labelledby="for-title" className={section}>
      <h2 id="for-title" className="font-display text-4xl md:text-5xl">{t("forTitle")}</h2>
      <div className="mt-10 grid gap-4 md:grid-cols-2">
        {([
          ["forCreatorsTitle", "forCreatorsBody", "forCreatorsCta", "/creator/"],
          ["forStartupsTitle", "forStartupsBody", "forStartupsCta", "/campaigns/"],
        ] as const).map(([title, body, cta, href]) => (
          <article key={title} className={card + " flex flex-col gap-4"}>
            <h3 className="font-display text-3xl">{t(title)}</h3>
            <p className="flex-1 leading-relaxed text-muted-foreground">{t(body)}</p>
            <Link href={href} className="inline-flex min-h-11 w-fit items-center rounded-sm border border-border px-4 py-2 text-sm font-bold transition-colors duration-100 hover:border-primary">{t(cta)} →</Link>
          </article>
        ))}
      </div>
    </section>
  );
}

export function Faq() {
  const { t } = useI18n();
  // Links like /#faq-modo-de-prueba open the matching answer, not just scroll to it.
  useEffect(() => {
    const reveal = () => {
      const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (!(target instanceof HTMLDetailsElement)) return;
      target.open = true;
      target.scrollIntoView({ block: "start" });
    };
    reveal();
    window.addEventListener("hashchange", reveal);
    return () => window.removeEventListener("hashchange", reveal);
  }, []);
  const items: [string, MessageKey, MessageKey][] = [
    ["que-es", "faq1Q", "faq1A"],
    ["modo-de-prueba", "faq2Q", "faq2A"],
    ["billetera", "faq3Q", "faq3A"],
    ["codigos", "faq4Q", "faq4A"],
    ["ia", "faq5Q", "faq5A"],
    ["pago", "faq6Q", "faq6A"],
    ["solana", "faq7Q", "faq7A"],
  ];
  return (
    <section id="faq" aria-labelledby="faq-title" className={section + " scroll-mt-20"}>
      <h2 id="faq-title" className="font-display text-4xl md:text-5xl">{t("faqTitle")}</h2>
      <div className="mt-8 divide-y divide-border border-y border-border">
        {items.map(([id, question, answer]) => (
          <details key={id} id={`faq-${id}`} className="group scroll-mt-24">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
              {t(question)}
              <span aria-hidden className="text-2xl text-primary motion-safe:transition-transform motion-safe:duration-150 group-open:rotate-45">+</span>
            </summary>
            <p className="max-w-3xl pb-5 leading-relaxed text-muted-foreground">{t(answer)}</p>
          </details>
        ))}
      </div>
    </section>
  );
}

/** Peru's flag: red-white-red vertical bands. Official red is #D91023. */
function PeruFlag() {
  return (
    <svg aria-hidden viewBox="0 0 3 2" className="h-3.5 w-auto rounded-[1px]">
      <rect width="3" height="2" fill="#D91023" />
      <rect x="1" width="1" height="2" fill="#FFFFFF" />
    </svg>
  );
}

export function Footer({ program }: { program: ReactNode }) {
  const { t } = useI18n();
  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-8 text-sm text-muted-foreground md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <span className="font-serif text-2xl text-foreground">Shill me</span>
          <span className="flex items-center gap-2 font-semibold text-foreground"><PeruFlag />Minted in Peru</span>
        </div>
        <nav aria-label={t("footerNav")} className="flex flex-wrap gap-x-5 gap-y-2">
          <a href="/#faq" className="inline-flex min-h-11 items-center hover:text-foreground">{t("faqTitle")}</a>
          <a href="https://github.com/Gabrululu/Shill-me" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center hover:text-foreground">{t("footerCode")}</a>
          <span className="inline-flex min-h-11 items-center">{program}</span>
        </nav>
      </div>
    </footer>
  );
}
