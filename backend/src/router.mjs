/**
 * Tiny dependency-free router: "/donations/:id" style patterns, method matching.
 */
export function createRouter() {
  const routes = [];

  function add(method, pattern, handler) {
    const paramNames = [];
    const source = pattern
      .split('/')
      .map((segment) => {
        if (segment.startsWith(':')) {
          paramNames.push(segment.slice(1));
          return '([^/]+)';
        }
        return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('/');
    routes.push({
      method: method.toUpperCase(),
      regex: new RegExp(`^${source}/?$`),
      paramNames,
      handler,
    });
  }

  /**
   * Returns { handler, params } when a route matches, { methodNotAllowed: true }
   * when only the method differs, or null when the path is unknown.
   */
  function match(method, path) {
    const upper = method.toUpperCase();
    let pathMatched = false;
    for (const route of routes) {
      const found = route.regex.exec(path);
      if (!found) continue;
      pathMatched = true;
      if (route.method !== upper) continue;
      const params = {};
      route.paramNames.forEach((name, index) => {
        params[name] = decodeURIComponent(found[index + 1]);
      });
      return { handler: route.handler, params };
    }
    return pathMatched ? { methodNotAllowed: true } : null;
  }

  return { add, match };
}
