/** Spotify PKCE client id — public in the browser; not a secret. */
const DEFAULT_CLIENT_ID = "23854f68f55a4b888ce73777a5972996"

export function spotifyClientId() {
  const fromEnv = import.meta.env.VITE_SPOTIFY_CLIENT_ID?.trim()
  return fromEnv || DEFAULT_CLIENT_ID
}

export function hasSpotifyClientId() {
  return Boolean(spotifyClientId())
}
