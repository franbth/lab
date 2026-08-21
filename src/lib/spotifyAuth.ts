import { spotifyClientId } from "./spotifyApp"

const TOKEN_KEY = "term.signal.spotify.tokens"
const VERIFIER_KEY = "term.signal.spotify.verifier"
const STATE_KEY = "term.signal.spotify.state"

const SCOPES =
  "user-read-currently-playing user-read-playback-state user-modify-playback-state"

export type SpotifyTokens = {
  accessToken: string
  refreshToken: string
  expiresAt: number
}

let handshake: Promise<boolean> | null = null

function ensureTrailingSlash(href: string) {
  return href.endsWith("/") ? href : `${href}/`
}

/**
 * Spotify requires an exact redirect URI match. With Vite `base: './'` (used by
 * the committed `site/` build on GitHub Pages), resolving against origin alone
 * yields `https://franbth.github.io/` instead of `/lab/` — which Spotify rejects.
 */
export function redirectUri() {
  const base = import.meta.env.BASE_URL as string

  if (/^https?:\/\//i.test(base)) {
    return ensureTrailingSlash(base)
  }

  // Absolute path base from CI (`/lab/`) — resolve against origin.
  if (base.startsWith("/")) {
    const url = new URL(base, window.location.origin)
    if (url.hostname === "localhost") url.hostname = "127.0.0.1"
    return ensureTrailingSlash(url.href)
  }

  // Relative base (`./`): resolve against the app directory, not the host root.
  // `/lab` (no trailing slash) must become `/lab/`, not `/`.
  const path = window.location.pathname
  const dir = path.endsWith("/")
    ? path
    : /\.[^/]+$/.test(path)
      ? path.replace(/\/[^/]+$/, "/") || "/"
      : `${path}/`
  const url = new URL(base, `${window.location.origin}${dir}`)
  // Spotify rejects the `localhost` alias — always send 127.0.0.1 in local dev.
  if (url.hostname === "localhost") url.hostname = "127.0.0.1"
  url.search = ""
  url.hash = ""
  return ensureTrailingSlash(url.href)
}

export function getClientId() {
  return spotifyClientId()
}

export function readTokens(): SpotifyTokens | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as SpotifyTokens
    if (!parsed.accessToken) return null
    return parsed
  } catch {
    return null
  }
}

export function clearTokens() {
  try {
    localStorage.removeItem(TOKEN_KEY)
  } catch {
    /* private mode */
  }
}

function writeTokens(tokens: SpotifyTokens) {
  localStorage.setItem(TOKEN_KEY, JSON.stringify(tokens))
}

function randomUrlToken(bytes = 64) {
  const buf = crypto.getRandomValues(new Uint8Array(bytes))
  return base64Url(buf)
}

function base64Url(bytes: ArrayBuffer | Uint8Array) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  let bin = ""
  for (let i = 0; i < view.length; i += 1) bin += String.fromCharCode(view[i]!)
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}

async function sha256(text: string) {
  const data = new TextEncoder().encode(text)
  return crypto.subtle.digest("SHA-256", data)
}

export async function beginLogin() {
  const clientId = getClientId()
  if (!clientId) throw new Error("missing client id")

  const verifier = randomUrlToken(64)
  const state = randomUrlToken(16)
  const challenge = base64Url(await sha256(verifier))

  sessionStorage.setItem(VERIFIER_KEY, verifier)
  sessionStorage.setItem(STATE_KEY, state)

  const url = new URL("https://accounts.spotify.com/authorize")
  url.searchParams.set("client_id", clientId)
  url.searchParams.set("response_type", "code")
  url.searchParams.set("redirect_uri", redirectUri())
  url.searchParams.set("scope", SCOPES)
  url.searchParams.set("code_challenge_method", "S256")
  url.searchParams.set("code_challenge", challenge)
  url.searchParams.set("state", state)
  url.searchParams.set("show_dialog", "true")

  window.location.assign(url.toString())
}

export function consumeCallback() {
  if (handshake) return handshake
  handshake = runCallback().finally(() => {
    handshake = null
  })
  return handshake
}

async function runCallback() {
  const url = new URL(window.location.href)
  const code = url.searchParams.get("code")
  const state = url.searchParams.get("state")
  const error = url.searchParams.get("error")

  if (code || state || error) {
    url.search = ""
    history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`)
  }

  if (error || !code) return false

  const expected = sessionStorage.getItem(STATE_KEY)
  const verifier = sessionStorage.getItem(VERIFIER_KEY)
  sessionStorage.removeItem(STATE_KEY)
  sessionStorage.removeItem(VERIFIER_KEY)

  if (!verifier || !expected || expected !== state) {
    throw new Error("handshake mismatch")
  }

  const tokens = await tokenRequest({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri(),
    client_id: getClientId(),
    code_verifier: verifier,
  })
  writeTokens(tokens)
  return true
}

async function tokenRequest(body: Record<string, string>): Promise<SpotifyTokens> {
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
  })
  if (!res.ok) {
    throw new Error(`token ${res.status}`)
  }
  const json = (await res.json()) as {
    access_token: string
    refresh_token?: string
    expires_in: number
  }
  const prev = readTokens()
  const refreshToken = json.refresh_token ?? prev?.refreshToken ?? ""
  if (!refreshToken) throw new Error("no refresh token")
  return {
    accessToken: json.access_token,
    refreshToken,
    expiresAt: Date.now() + json.expires_in * 1000,
  }
}

export async function forceRefreshAccessToken() {
  const tokens = readTokens()
  if (!tokens?.refreshToken) {
    clearTokens()
    return null
  }
  try {
    const next = await tokenRequest({
      grant_type: "refresh_token",
      refresh_token: tokens.refreshToken,
      client_id: getClientId(),
    })
    writeTokens(next)
    return next.accessToken
  } catch {
    clearTokens()
    return null
  }
}

export async function ensureAccessToken() {
  const tokens = readTokens()
  if (!tokens) return null
  if (Date.now() < tokens.expiresAt - 60_000) return tokens.accessToken

  if (!tokens.refreshToken) {
    clearTokens()
    return null
  }

  try {
    const next = await tokenRequest({
      grant_type: "refresh_token",
      refresh_token: tokens.refreshToken,
      client_id: getClientId(),
    })
    writeTokens(next)
    return next.accessToken
  } catch {
    clearTokens()
    return null
  }
}

export function isLinked() {
  return Boolean(readTokens())
}
