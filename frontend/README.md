# CampusWatch — Remote Network Monitoring Frontend

React + Vite dashboard for the CampusWatch remote network monitoring system
(Delta State Polytechnic, Otefe-Oghara). This is the cloud-hosted React
frontend deployed to Vercel, talking to the Node.js backend on Render.

## Local development

```bash
npm install
npm run dev     # starts Vite on http://localhost:5173
```

In development the Vite proxy forwards `/api` and `/socket.io` to the backend
at `http://localhost:4000`, so no env file is required. If your backend runs
elsewhere, create `.env.local`:

```env
VITE_API_BASE=http://localhost:4000
```

> Note: `VITE_SOCKET_BASE` defaults to `VITE_API_BASE` when not set.

## Production build

```bash
npm run build     # outputs to dist/
npm run preview   # serve the production build locally
```

## Deploying to Vercel

1. Push the repo to GitHub and import the **frontend/** directory in Vercel
   (Framework preset: Vite).
2. Add the environment variable in Vercel's dashboard:

   | Name | Value |
   |------|-------|
   | `VITE_API_BASE` | `https://<your-backend>.onrender.com` |

   > Vite inlines `import.meta.env.*` values at build time, so set this **before**
   > the production build runs. Pick one env (Production; preview/feature envs
   > only if your backend permits those origins too).
3. The build command is `npm install && npm run build`, output `dist/`.

No rewrite rules are needed beyond `vercel.json` because the app uses
hash-based routing (`#/dashboard`).

## Environment variables

| Var | Purpose | Required |
|-----|---------|----------|
| `VITE_API_BASE` | Origin of the backend (e.g. `https://api.onrender.com`). Blank in dev (uses Vite proxy). | prod: yes |
| `VITE_SOCKET_BASE` | Origin for the live socket feed. Defaults to `VITE_API_BASE`. | no |

## Backend

See the root project README (or the backend folder) for the Node/Express backend,
MongoDB Atlas, and Brevo alert configuration, and the Render deployment steps.