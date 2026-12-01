# The Quest Board

A planning board for a group of friends. Members pitch fully worked-out ideas (trips, outings, anything). They rank the pitches privately, and an organizer picks the winner. The winner becomes a Side Quest with a private date poll, a date an organizer confirms, and RSVPs. There is also a Quest Log for someday ideas, a calendar, likes and comments, and a shared expense list.

There are no accounts. Each browser gets a private member key, and people join a group with an invite link or code.

## Run it locally

Requires Node 22 or newer (the app uses the built-in `node:sqlite`).

```bash
npm install
npm run build
npm start          # http://localhost:3001
```

For development with hot reload, use `npm run dev`. The client runs on :5173 and the API on :3001.

The database is a single SQLite file. It defaults to `data/quest-board.db`; set `DB_PATH` to put it somewhere else.

## Tests

```bash
npm test           # API tests: privacy, manual-decision rules, validation
npm run test:e2e   # builds the app, then drives two browser members end to end (uses Playwright)
```

## Install it like an app

The Quest Board is an installable web app:
- **Android / desktop Chrome or Edge:** use the "Install app" button on the home page, or the browser's install menu.
- **iPhone / iPad:** open it in Safari, tap **Share**, then **Add to Home Screen**.

The service worker caches only the app shell and static files. Group data (ballots, RSVPs, everything under `/api`) is **never cached**, so it is always live. When you're offline, the app says so instead of showing stale plans.

Installing requires HTTPS, which every host below provides.

## Deploy

The app is one Node process that serves the API and the built client. **It needs a persistent disk**, because the SQLite file is the database. Hosts or free tiers without a persistent disk will wipe all groups on every restart or redeploy.

### Railway (recommended)

`railway.json` sets up the Docker build, the `/api/health` check and restart-on-failure.

1. At railway.com, sign in with GitHub and choose the Hobby plan.
2. **New Project**, then **Deploy from GitHub repo**, then pick this repo. Every push to `main` redeploys.
3. Open the service, then **Add Volume** with mount path **`/data`**. This is required: without it, every restart wipes all groups.
4. **Settings**, **Networking**, then **Generate Domain** to get a free HTTPS URL. Installing to the home screen needs HTTPS.
5. Optional: set a usage limit under the workspace's billing settings.

Railway sets `PORT` itself. You don't need any other variables.

### Other hosts

- **Docker:** `docker build -t quest-board .`, then `docker run -p 3001:3001 -v quest-data:/data quest-board`. The database lives at `/data/quest-board.db`.
- **Render:** create a Web Service from this repo using the Docker runtime. Attach a Disk mounted at `/data`; this needs a paid instance.
- **Fly.io:** `fly launch` (it detects the Dockerfile). Create a volume and mount it at `/data`.

Health check: `GET /api/health`.

Back up the app by copying the database file. Do it while the app is stopped, or use `sqlite3 quest-board.db ".backup backup.db"`.

## How privacy and decisions work

- **Ballots are private.** The server only ever returns aggregate instant-runoff counts. You can see your own ranking; nobody can see anyone else's.
- **Date polls are private.** Each date shows a count, plus a check mark for your own picks. No endpoint reveals who picked which date.
- **Drafts are private.** A draft pitch is invisible to everyone except its author until they publish it.
- **Nothing is decided automatically.** Organizers choose winners, close or reopen voting, turn a winner into a quest, confirm dates, and pin the Main Quest. A voting deadline is shown as information only.
- **Expenses are records only.** Nothing is charged, split or settled. Totals are shown per currency, with no conversion.
- **Known limits:**
  - In very small groups, totals can still hint at how someone voted.
  - Organizer status is tied to a browser key, which is a soft permission.
  - Clearing your browser storage loses your membership. You can rejoin with the invite link, but you'll be a new member.

## Sample group

The first start creates a shared sample group with fictional people and plans. After that the app never resets or overwrites it, so content visitors add stays. Everyone who joins the sample group is an organizer, so they can try every feature.
