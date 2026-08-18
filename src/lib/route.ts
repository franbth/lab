export type AppRoute = "signal" | "tuner"

export function parseRoute(): AppRoute {
  const hash = window.location.hash.slice(1) || "/"
  if (hash === "/signal") return "signal"
  return "tuner"
}

export function routeHref(route: AppRoute) {
  return route === "signal" ? "#/signal" : "#/"
}

export function navigateRoute(route: AppRoute) {
  window.location.hash = route === "signal" ? "/signal" : "/"
}

/** Spotify OAuth lands on `/` — send user to the tuner view. */
export function ensureTunerForOAuthCallback() {
  const params = new URLSearchParams(window.location.search)
  if (params.get("code") || params.get("error")) {
    navigateRoute("tuner")
  }
}
