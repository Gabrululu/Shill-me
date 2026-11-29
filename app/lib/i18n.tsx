"use client";

import type { BN } from "@anchor-lang/core";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { format, languages } from "./messages";
import type { Lang, MessageKey } from "./messages";

function amountText(raw: bigint, decimals: number) {
  const digits = raw.toString().padStart(decimals + 1, "0");
  if (decimals === 0) return digits;
  const whole = digits.slice(0, -decimals);
  const fraction = digits.slice(-decimals).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

const storageKey = "shill-me-lang";

/** `?lang=` wins, then the saved choice, then the browser language. Spanish browsers get Spanish. */
function initialLang(): Lang {
  const query = new URLSearchParams(location.search).get("lang");
  if (languages.includes(query as Lang)) return query as Lang;
  try {
    const saved = localStorage.getItem(storageKey);
    if (languages.includes(saved as Lang)) return saved as Lang;
  } catch {
    // Storage can be unavailable in private windows.
  }
  return navigator.language.toLowerCase().startsWith("es") ? "es" : "en";
}

type I18n = {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: MessageKey, vars?: Record<string, string | number>) => string;
  /** Formats a raw token amount with the language's digit grouping and decimal separator. */
  amount: (value: bigint | BN, decimals: number) => string;
  date: (value: Date) => string;
};

const Context = createContext<I18n | null>(null);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("es");
  useEffect(() => { setLangState(initialLang()); }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // The choice still applies for this visit.
    }
  }, []);
  const value = useMemo<I18n>(() => {
    const integers = new Intl.NumberFormat(lang);
    const separator = lang === "es" ? "," : ".";
    return {
      lang, setLang,
      t: (key, vars) => format(lang, key, vars),
      amount(value, decimals) {
        const raw = BigInt(value.toString());
        const [whole, fraction] = amountText(raw < 0n ? -raw : raw, decimals).split(".");
        const grouped = (raw < 0n ? "−" : "") + integers.format(BigInt(whole));
        return fraction ? grouped + separator + fraction : grouped;
      },
      date: (value) => value.toLocaleString(lang),
    };
  }, [lang, setLang]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useI18n() {
  const value = useContext(Context);
  if (!value) throw new Error("useI18n must be used inside I18nProvider");
  return value;
}

export function LanguageSwitch() {
  const { lang, setLang, t } = useI18n();
  return (
    <div role="group" aria-label={t("language")} className="flex rounded-sm border border-border font-mono text-xs uppercase">
      {languages.map((option) => (
        <button key={option} type="button" aria-pressed={lang === option} onClick={() => setLang(option)}
          className={`min-h-11 px-3 ${lang === option ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
          {option}
        </button>
      ))}
    </div>
  );
}
