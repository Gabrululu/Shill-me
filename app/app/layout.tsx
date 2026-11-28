import type { Metadata } from "next";
import "@solana/wallet-adapter-react-ui/styles.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Shill me", template: "%s · Shill me" },
  description: "Post for Shill me campaigns and get paid when your post is approved. · Publica para las campañas de Shill me y cobra si tu publicación se aprueba.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className="dark">
      <head>
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anton&family=Archivo:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=UnifrakturMaguntia&display=swap" />
      </head>
      <body>{children}</body>
    </html>
  );
}
