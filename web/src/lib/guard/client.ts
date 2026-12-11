/**
 * Who is calling: the caller's IP as the hosting proxy reports it. Used for anonymous
 * allowances, rate limits and the audit log.
 *
 * Only trust a header the proxy in front of SKEPTIC overwrites: on Vercel that is
 * x-forwarded-for (the default here). Behind another proxy set CLIENT_IP_HEADER (for
 * example cf-connecting-ip on Cloudflare); otherwise a caller could send a fake
 * x-forwarded-for and escape per-IP limits.
 */
export function clientIp(request: Request): string | null {
  const h = request.headers;
  const configured = process.env.CLIENT_IP_HEADER?.trim().toLowerCase();
  const raw = configured ? h.get(configured) : (h.get("x-forwarded-for") ?? h.get("x-real-ip"));
  const ip = raw?.split(",")[0]?.trim() || null;
  // keep it a plausible address, never arbitrary header text
  return ip && /^[0-9a-fA-F:.]{2,45}$/.test(ip) ? ip : null;
}
