# TG Voice

A polished React + TypeScript voice-room dashboard starter designed for GitHub Pages and Supabase.

## Included
- Responsive English UI with dark blue glass-inspired styling.
- Onboarding, generated six-digit public ID, OS/architecture detection.
- Create/join room flows, room directory, password prompt, copy room ID.
- Microphone permission, mute/unmute and local voice activity detection.
- Supabase client setup, starter SQL schema and GitHub Pages workflow.

## Important implementation status
This ZIP is a **front-end starter**, not yet a production multi-user voice service. In local preview, rooms are stored in browser `localStorage`; separate users/devices do not share them. The microphone is captured locally and voice activity is detected locally, but remote participants do not hear one another yet. Supabase client/schema scaffolding is provided, but authentication, server-side room password verification, presence synchronization, WebRTC offer/answer/ICE exchange and TURN credential issuance still need to be implemented and tested before production use.

For true group voice:
1. Enable Supabase Auth and require an authenticated user session. A six-digit public ID is an identifier, **not** a password or authentication credential.
2. Use a Supabase Edge Function to create/join rooms and verify password hashes server-side. Never store plaintext room passwords or expose a service-role key.
3. Use Supabase Realtime Broadcast/Presence or the signaling table to exchange WebRTC offers, answers and ICE candidates.
4. Implement an RTCPeerConnection for each remote participant for small rooms. For larger rooms, use an SFU such as LiveKit; mesh WebRTC does not scale efficiently.
5. Provision STUN/TURN. TURN credentials should be short-lived and issued by a trusted server/Edge Function.
6. Test with at least two separate devices/browsers over different networks. HTTPS is required for microphone access.

## Local development
```bash
cp .env.example .env
# Fill in your Supabase project URL and publishable/anon key
npm install
npm run dev
```
Open the URL printed by Vite.

## Supabase
Run `supabase/schema.sql` in the Supabase SQL Editor. Review and harden RLS policies for your product requirements. Enable Realtime for signaling/presence. The included SQL is a starter, not a complete security audit.

## GitHub Pages
1. Create a GitHub repository named `TG-Voice` (or update `base` in `vite.config.ts`).
2. Add repository Actions secrets `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Push this project to the `main` branch.
4. In repository Settings → Pages, select GitHub Actions as the build/deploy source.
5. Ensure the `base` path in `vite.config.ts` matches the repository name.

Only the Supabase publishable/anon key belongs in the browser. **Never** add `service_role`, database passwords, private TURN secrets or other server secrets to `VITE_*` variables.

## Attribution
Powered by [TahaGhasemi](https://tahaghasemi-official.github.io/about).
