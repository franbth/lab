# TERM://SIGNAL

Landing personal de Francisco: terminal retro, onda senoidal reactiva, osciloscopio analógico 3D que se desarma al scrollear, receptor Spotify.

Sitio: [franbth.github.io/lab](https://franbth.github.io/lab/)

```powershell
npm install
npm run dev
```

Stack: Vite, React, TypeScript, Tailwind v4, [Anime.js](https://animejs.com/documentation/) v4, Three.js.

## TUNER / Spotify

La sección **TUNER** lee [Currently Playing](https://developer.spotify.com/documentation/web-api/reference/get-the-users-currently-playing-track) con OAuth PKCE (sin secret en el cliente). Cuando la app tiene acceso, también pide [Audio Analysis](https://developer.spotify.com/documentation/web-api/reference/get-audio-analysis) para beats reales por pista; si Spotify responde 403, cae a BPM estimado.

1. Creá una app en el [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).
2. Redirect URIs:
   - `http://127.0.0.1:5173/` (Spotify no acepta `localhost`)
   - `https://franbth.github.io/lab/`
3. Scopes: `user-read-currently-playing`, `user-read-playback-state`, `user-modify-playback-state`.
4. Pegá el Client ID en TUNER, o definí `VITE_SPOTIFY_CLIENT_ID` en `.env.local` (ver `.env.example`).
5. **ARM RECEIVER**, autorizá, dale play en Spotify. Controles **prev / play / pause / next** en TUNER (remoto al dispositivo Spotify activo; requiere Premium).
