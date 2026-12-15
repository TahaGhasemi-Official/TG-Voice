# TG Voice — v1.0.0

TG Voice is a responsive React + TypeScript web application for creating and discovering shared voice rooms. The same web app can be opened on modern Windows, macOS, Linux, Android and iOS devices. No operating-system-specific desktop installer is required.

## What's updated in this build
- App/package version remains **1.0.0**.
- Removed the Windows-only health check; other operating systems are no longer marked DOWN.
- Responsive desktop, tablet and mobile browser layout.
- Shared room directory backed by Supabase functions rather than browser-only `localStorage`.
- Room creation, password verification, joining, member listing and leaving run through server-side PostgreSQL functions. Passwords are stored as salted hashes.
- Room directory refreshes every five seconds so rooms created on another device appear automatically.
- Local preview fallback remains available without Supabase, but preview rooms are local to that browser and are not shared.

## One-time Supabase setup
1. In Supabase, open **Authentication → Providers** and enable **Anonymous Sign-Ins**. TG Voice creates an anonymous Supabase Auth identity for each browser/device. The six-digit public ID is only a display identifier, not an authentication credential.
2. Open **SQL Editor** and run the complete `supabase/schema.sql` file from this release.
3. Copy the Supabase Project URL and publishable/anon key. Add them to a local `.env` file in the project root:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
```

4. In GitHub repository **Settings → Secrets and variables → Actions**, create secrets named `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` with those values.
5. Push the updated project. GitHub Actions will build and publish the site.

Never put a Supabase `service_role` key, database password, private TURN credential or other server secret in a `VITE_*` variable or browser code.

## Run locally

```bash
npm install
npm run dev
```

Open the URL printed by Vite. Microphone access requires HTTPS or `localhost` because browsers block microphone access on insecure non-local origins.

## Build

```bash
npm run build
```

## GitHub Pages

The Vite base path is configured for repository `TG-Voice`. In repository **Settings → Pages**, choose **GitHub Actions** as the deployment source. The workflow is in `.github/workflows/deploy.yml`.

## Device/browser compatibility

The web UI is designed for current desktop and mobile browsers, including current Chrome, Edge, Firefox and Safari. Microphone access depends on browser support, user permission and a secure HTTPS context. Older browsers and embedded in-app browsers may not provide the required media APIs.

## Voice transport status

This 1.0.0 update fixes shared room discovery and membership metadata. It still captures and analyzes the local microphone only. Remote participants do **not** yet hear one another: production group audio requires the WebRTC peer/media layer, signaling lifecycle, STUN/TURN configuration and cross-network testing. Do not treat the current room member list as proof that remote audio transport is implemented.
