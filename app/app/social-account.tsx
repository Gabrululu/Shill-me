"use client";

import { PrivyProvider, usePrivy } from "@privy-io/react-auth";
import { useSignTransaction, useWallets } from "@privy-io/react-auth/solana";
import { createSolanaRpc, createSolanaRpcSubscriptions } from "@solana/kit";
import { PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import { useMemo } from "react";
import type { ReactNode } from "react";
import { AppError, endpoint } from "../lib/shill-me";
import type { Wallet } from "../lib/shill-me";
import type { Social } from "./account-button";

type Props = { children: (social?: Social) => ReactNode };
type SolanaTransaction = Transaction | VersionedTransaction;

function messageBytes(tx: SolanaTransaction) {
  return tx instanceof Transaction ? tx.serializeMessage() : tx.message.serialize();
}

export default function SocialAccount({ children }: Props) {
  const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID?.trim();
  const config = useMemo(() => {
    const rpc = new URL(endpoint);
    const subscriptions = new URL(rpc);
    subscriptions.protocol = rpc.protocol === "https:" ? "wss:" : "ws:";
    return {
      loginMethods: ["google", "apple"] as ("google" | "apple")[],
      appearance: { theme: "dark" as const, walletChainType: "solana-only" as const },
      embeddedWallets: { solana: { createOnLogin: "users-without-wallets" as const } },
      solana: {
        rpcs: {
          "solana:devnet": {
            rpc: createSolanaRpc(rpc.href),
            rpcSubscriptions: createSolanaRpcSubscriptions(subscriptions.href),
          },
        },
      },
    };
  }, []);
  if (!appId) return children();
  return <PrivyProvider appId={appId} config={config}><Session>{children}</Session></PrivyProvider>;
}

function Session({ children }: Props) {
  const { ready, authenticated, user, login, logout } = usePrivy();
  const { wallets, ready: accountsReady } = useWallets();
  const { signTransaction } = useSignTransaction();
  const linked = user?.linkedAccounts.find((item) =>
    item.type === "wallet" && item.chainType === "solana" && item.walletClientType === "privy");
  const embedded = linked && "address" in linked ? wallets.find((item) => item.address === linked.address) : undefined;
  const account = useMemo<Wallet | undefined>(() => {
    if (!authenticated || !embedded) return undefined;
    const activeAccount = embedded;

    async function sign<T extends SolanaTransaction>(tx: T): Promise<T> {
      const bytes = tx instanceof Transaction
        ? tx.serialize({ requireAllSignatures: false, verifySignatures: false })
        : tx.serialize();
      const originalMessage = messageBytes(tx);
      const { signedTransaction } = await signTransaction({
        chain: "solana:devnet",
        wallet: activeAccount,
        transaction: new Uint8Array(bytes),
        options: { uiOptions: { showWalletUIs: true } },
      });
      const parsed = tx instanceof Transaction ? Transaction.from(signedTransaction) : VersionedTransaction.deserialize(signedTransaction);
      const signedMessage = messageBytes(parsed);
      if (originalMessage.length !== signedMessage.length || !originalMessage.every((byte, index) => byte === signedMessage[index])) {
        throw new AppError("signedRequestChanged");
      }
      return parsed as T;
    }

    return {
      publicKey: new PublicKey(embedded.address),
      signTransaction: sign,
      async signAllTransactions<T extends SolanaTransaction>(transactions: T[]) {
        const signed: T[] = [];
        for (const transaction of transactions) signed.push(await sign(transaction));
        return signed;
      },
    };
  }, [authenticated, embedded, signTransaction]);

  const social = useMemo<Social>(() => ({
    ready, authenticated, account, accountsReady,
    login: () => login(),
    logout: () => logout(),
  }), [ready, authenticated, account, accountsReady, login, logout]);

  return children(social);
}
