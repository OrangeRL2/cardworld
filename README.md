# CardWorld clean rebuild

This is a clean reset package. It includes a complete API and web app with matching auth, menu, town, NPC dialogue, quest progress, avatar spritesheets, and binder.

## Install

```bash
npm install
cp .env.example apps/api/.env
cp .env.example apps/web/.env
npm run dev:api
npm run dev:web
```

Open `http://localhost:5173/?devUserId=123` for local dev login.

Discord OAuth falls back to a dev token if Discord env vars are not set.

## Controls

- WASD / arrows: move
- Shift: run
- I: menu
- E: talk / advance dialogue
