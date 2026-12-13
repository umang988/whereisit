export interface DeepLinkConfig {
  /** Custom URL scheme without the colon, for example `whereisit`. */
  scheme: string;
  /** Web hosts whose https links belong to the app. */
  webHosts: readonly string[];
}

/**
 * Turns a link that opened the app into an in-app path, or null if the link
 * isn't ours. Accepts `whereisit://requests/123`, `whereisit:///requests/123`
 * and `https://<our host>/requests/123`. The result is always a path inside
 * the app, so a link can never navigate somewhere else; unknown paths fall
 * through to the router's catch-all.
 */
export function parseDeepLink(link: string, config: DeepLinkConfig): string | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }

  let path: string;
  if (url.protocol === `${config.scheme}:`) {
    // In a custom scheme the first path segment parses as the host.
    path = `${url.host}${url.pathname}`;
  } else if (url.protocol === 'https:' && config.webHosts.includes(url.hostname)) {
    path = url.pathname;
  } else {
    return null;
  }

  const segments = path.split('/').filter(Boolean);
  return `/${segments.join('/')}${url.search}${url.hash}`;
}
