import { lookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

/**
 * Outbound POSTs to a URL an organisation chose (AI endpoint, Sentry DSN). Unless the
 * operator allows it, they reach public addresses only.
 */

const nonPublicV4 = new BlockList();
for (const [network, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // carrier NAT, Tailscale, some cloud metadata services
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["224.0.0.0", 3], // multicast and reserved
  ["168.63.129.16", 32], // Azure platform endpoint
] as const) {
  nonPublicV4.addSubnet(network, prefix);
}
const globalV6 = new BlockList();
globalV6.addSubnet("2000::", 3, "ipv6");
// Teredo and 6to4 wrap an IPv4 address, private ones included.
const tunnelV6 = new BlockList();
tunnelV6.addSubnet("2001::", 32, "ipv6");
tunnelV6.addSubnet("2002::", 16, "ipv6");

export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !nonPublicV4.check(address);
    case 6:
      return globalV6.check(address, "ipv6") && !tunnelV6.check(address, "ipv6");
    default:
      return false;
  }
}

const hostOf = (url: URL) => url.hostname.replace(/^\[(.*)\]$/, "$1");

/** The obvious cases, for an answer at save time. Names are checked when they resolve, in post. */
export function isLocalUrl(url: URL): boolean {
  const host = hostOf(url);
  return host === "localhost" || host.endsWith(".localhost") || (isIP(host) !== 0 && !isPublicAddress(host));
}

export class BlockedAddressError extends Error {
  constructor() {
    super("Refused to connect to a non-public address");
  }
}

/**
 * Checks the addresses the socket is about to use, so a name cannot pass a check
 * and then resolve somewhere else (DNS rebinding).
 */
const publicLookup: LookupFunction = (hostname, options, callback) => {
  lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error, "", 0);
    if (!addresses.every((a) => isPublicAddress(a.address))) return callback(new BlockedAddressError(), "", 0);
    if (options.all) return callback(null, addresses);
    callback(null, addresses[0].address, addresses[0].family);
  });
};

/** node:http rather than fetch: it takes the lookup above and never follows a redirect. */
export function post(
  url: URL,
  {
    headers,
    body,
    signal,
    allowPrivate,
  }: { headers?: Record<string, string>; body: string | Uint8Array; signal: AbortSignal; allowPrivate: boolean },
): Promise<http.IncomingMessage> {
  // An address literal is never looked up, so it is checked here.
  const host = hostOf(url);
  if (!allowPrivate && isIP(host) && !isPublicAddress(host)) return Promise.reject(new BlockedAddressError());
  return new Promise((resolve, reject) => {
    const transport = url.protocol === "https:" ? https : http;
    // agent: false, because a pooled socket would skip the lookup.
    const options = { method: "POST", headers, signal, agent: false, lookup: allowPrivate ? undefined : publicLookup };
    transport.request(url, options, resolve).on("error", reject).end(body);
  });
}
