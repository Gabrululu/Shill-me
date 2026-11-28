const domains = ["dev.to", "hashnode.com", "hashnode.dev", "substack.com", "gist.github.com", "x.com"];

export function postUrl(raw: string): URL {
  const url = new URL(raw.trim());
  const host = url.hostname.replace(/^www\./, "");
  const allowed = domains.some((domain) => host === domain ||
    (["hashnode.com", "hashnode.dev", "substack.com"].includes(domain) && host.endsWith("." + domain)));
  if (!allowed || url.protocol !== "https:" || url.username || url.password || url.port) {
    throw new Error("Use an HTTPS post URL from dev.to, Hashnode, Substack, GitHub Gist, or X.");
  }
  url.hostname = host;
  url.search = "";
  url.hash = "";
  url.pathname = url.pathname.replace(/\/+$/, "") || "/";
  if (url.pathname === "/" || new TextEncoder().encode(url.href).length > 200) {
    throw new Error("Enter a specific post URL up to 200 bytes.");
  }
  return url;
}

export function walletCode(wallet: string) {
  return wallet.slice(0, 6);
}

export const rejectionReasons: Record<number, string> = {
  1: "Unsupported or noncanonical URL",
  2: "Post did not return HTTP 200 at the submitted URL",
  3: "Required campaign or wallet code is missing",
  4: "Post author does not match the vetted handle",
  5: "Post failed relevance or spam review",
  6: "Campaign has ended or reached its payout cap",
  7: "Creator is no longer vetted",
};
