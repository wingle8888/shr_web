export const CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "script-src 'self' https://cdn.jsdelivr.net",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net",
  "font-src 'self' https://fonts.gstatic.com data:",
  "img-src 'self' data: blob: https:",
  "connect-src 'self'",
  "upgrade-insecure-requests",
].join("; ");

export const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Content-Security-Policy": CSP,
  "Strict-Transport-Security": "max-age=15552000; includeSubDomains",
};

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|svg|ico|avif|bmp)$/i;

export function applySecurityHeaders(headers) {
  const out = headers instanceof Headers ? headers : new Headers(headers || {});
  Object.keys(SECURITY_HEADERS).forEach((key) => {
    if (!out.has(key)) out.set(key, SECURITY_HEADERS[key]);
  });
  return out;
}

export function isImageRequest(url) {
  const path = String(url.pathname || "").toLowerCase();
  if (IMAGE_EXT.test(path)) return true;
  if (path === "/api/downloads") {
    const file = String(url.searchParams.get("file") || "");
    return IMAGE_EXT.test(file);
  }
  return false;
}

export function allowImageFetch(request, url) {
  const dest = String(request.headers.get("Sec-Fetch-Dest") || "").toLowerCase();
  const site = String(request.headers.get("Sec-Fetch-Site") || "").toLowerCase();
  const mode = String(request.headers.get("Sec-Fetch-Mode") || "").toLowerCase();
  if (mode === "navigate" || dest === "document" || dest === "embed" || dest === "iframe" || dest === "object") {
    return false;
  }
  if (site === "cross-site") return false;
  if (dest === "image" && (site === "same-origin" || site === "same-site")) return true;
  const referer = request.headers.get("Referer") || "";
  if (!referer) return false;
  try {
    return new URL(referer).host === url.host;
  } catch (_) {
    return false;
  }
}

export function withSecurityHeaders(response) {
  if (!response) return response;
  const headers = applySecurityHeaders(response.headers);
  const type = headers.get("content-type") || "";
  if (/^image\//i.test(type) || /svg/i.test(type)) {
    headers.set("Cross-Origin-Resource-Policy", "same-origin");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  CSP,
  SECURITY_HEADERS,
  applySecurityHeaders,
  withSecurityHeaders,
  isImageRequest,
  allowImageFetch,
};
