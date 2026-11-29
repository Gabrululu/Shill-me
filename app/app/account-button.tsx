"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { useEffect, useId, useRef, useState } from "react";
import { useI18n } from "../lib/i18n";
import type { MessageKey } from "../lib/messages";
import type { Wallet } from "../lib/shill-me";

/** Google / Apple session from Privy, when NEXT_PUBLIC_PRIVY_APP_ID is configured. */
export type Social = {
  ready: boolean;
  authenticated: boolean;
  /** The embedded Solana account; undefined while Privy is still creating or loading it. */
  account?: Wallet;
  accountsReady: boolean;
  login: () => void;
  logout: () => Promise<void>;
};

const trigger = "inline-flex min-h-11 items-center gap-2 rounded-sm px-4 py-2 text-sm font-bold";
const item = "flex w-full flex-col items-start gap-0.5 rounded-sm px-3 py-2.5 text-left hover:bg-secondary focus-visible:bg-secondary disabled:hover:bg-transparent";

/**
 * One "Connect" entry point for both sign-in paths: Google / Apple (Privy embedded account)
 * or an existing Solana wallet (wallet adapter). Once connected it shows the short address.
 */
export function AccountButton({ social, align = "end" }: { social?: Social; align?: "start" | "end" }) {
  const { t } = useI18n();
  const adapter = useWallet();
  const { setVisible } = useWalletModal();
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState<MessageKey>();
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const viaSocial = !!social?.authenticated;
  const address = (viaSocial ? social?.account?.publicKey : adapter.publicKey)?.toBase58();
  const pending: MessageKey | undefined = viaSocial && !address
    ? (social?.accountsReady ? "preparingAccount" : "loadingAccount")
    : !address && adapter.connecting ? "walletConnecting" : undefined;

  function connectWallet() {
    setOpen(false);
    setVisible(true);
  }

  async function copy() {
    setOpen(false);
    try {
      await navigator.clipboard.writeText(address!);
      setFeedback("copied");
    } catch {
      setFeedback("copyManually");
    }
  }

  async function disconnect() {
    setOpen(false);
    setFeedback(undefined);
    try {
      await (viaSocial ? social!.logout() : adapter.disconnect());
    } catch {
      setFeedback("signOutFailed");
    }
  }

  // Without Privy there is only one way in, so the button opens the wallet list directly.
  const directWallet = !address && !social;

  return (
    <div ref={root} className="relative inline-block">
      {pending ? (
        <span role="status" className={trigger + " border border-border text-muted-foreground"}>{t(pending)}</span>
      ) : (
        <button type="button" aria-haspopup={directWallet ? "dialog" : "menu"} aria-expanded={directWallet ? undefined : open}
          aria-controls={open ? menuId : undefined}
          className={trigger + (address ? " border border-border font-mono hover:border-primary" : " bg-primary text-primary-foreground hover:brightness-110")}
          onClick={() => {
            setFeedback(undefined);
            if (directWallet) connectWallet();
            else setOpen((value) => !value);
          }}>
          {address ? <><span aria-hidden className="size-2 rounded-full bg-success" />{address.slice(0, 4)}…{address.slice(-4)}</> : t("connect")}
          {!directWallet && <span aria-hidden className="text-xs">▾</span>}
        </button>
      )}
      {open && (
        <div id={menuId} role="menu" aria-label={t(address ? "accountMenu" : "connect")}
          className={`absolute top-full z-50 mt-2 w-72 rounded-sm border border-border bg-popover p-1 text-popover-foreground shadow-lg ${align === "end" ? "right-0" : "left-0"}`}>
          {address ? (
            <>
              <p className="px-3 py-2 text-xs text-muted-foreground">{t(viaSocial ? "connectedSocial" : "connectedWallet")}</p>
              <button type="button" role="menuitem" className={item} onClick={() => void copy()}>
                <span className="font-semibold">{t("walletCopy")}</span>
                <span className="break-all font-mono text-xs text-muted-foreground">{address}</span>
              </button>
              <button type="button" role="menuitem" className={item} onClick={() => void disconnect()}>
                <span className="font-semibold">{t(viaSocial ? "signOut" : "walletDisconnect")}</span>
              </button>
            </>
          ) : (
            <>
              <button type="button" role="menuitem" className={item} disabled={!social?.ready} onClick={() => { setOpen(false); social?.login(); }}>
                <span className="font-semibold">{t("connectSocial")}</span>
                <span className="text-xs text-muted-foreground">{t(social?.ready ? "connectSocialHint" : "loadingSocial")}</span>
              </button>
              <button type="button" role="menuitem" className={item} onClick={connectWallet}>
                <span className="font-semibold">{t("connectWallet")}</span>
                <span className="text-xs text-muted-foreground">{t("connectWalletHint")}</span>
              </button>
            </>
          )}
        </div>
      )}
      {feedback && <span role="status" className="absolute top-full right-0 mt-1 whitespace-nowrap text-xs text-muted-foreground">{t(feedback)}</span>}
    </div>
  );
}
