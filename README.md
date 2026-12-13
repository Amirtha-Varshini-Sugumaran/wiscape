# 🌄 Wiscape

**Your landscape of wisdom.** Wiscape is a personal, Obsidian-style notebook that works on any device. It's built for people who'd rather see a table, chart or diagram than read a paragraph.

- 📓 **Notebooks → pages → subpages**, nested as deep as you like, with drag-and-drop
- ✍️ **Write / Split / Read** modes: Markdown on one side, visuals on the other
- ▦ Tables, ☑ checklists you can tick, `</>` code with highlighting, ∑ math (LaTeX)
- 📦 **Callout boxes**: Note, Important, Tip, Warning, Danger, Success, Question, Example, Summary, Quote, collapsible boxes and fully custom ones
- 📊 **Charts** (bar, line, pie, doughnut, radar, polar) from a few lines of text
- 🔀 **Diagrams**: flowcharts, mind maps, timelines, sequence, class, ER and Gantt (Mermaid)
- 🖼 Paste or drop images
- 🔗 `[[Wiki links]]` between pages, a **Connections** panel showing what links where, and an Obsidian-style **🕸 graph view**
- ⌨️ Type `/` while writing to insert a table, box, chart or diagram
- 🔐 Login (email/password or Google); your notes are private to you
- 📴 **Works offline** and installs like an app on your phone, then syncs when you're back online
- ⬆ **Import** from Obsidian vaults, Notion exports or any `.md` files
- ⬇ **Export** everything as plain Markdown, which opens in Obsidian or any editor (your 20-year safety net)
- 🌗 Dark / light toggle

## Tech stack

| Layer | Tech |
| --- | --- |
| Frontend | React 18 (JavaScript), Vite, CodeMirror 6 |
| Rendering | react-markdown, remark-gfm, KaTeX, highlight.js, Mermaid, Chart.js |
| Graph | d3-force on a canvas |
| Offline storage | IndexedDB via Dexie, Service Worker (vite-plugin-pwa) |
| Backend | Supabase (Postgres, Auth, Storage) with Row Level Security |
| Hosting | GitHub Pages (GitHub Actions), or Vercel |

### How sync works
Every change is saved instantly to the device's local database (IndexedDB) and marked *dirty*. A sync engine pushes dirty rows to Postgres, uploads pending images, then pulls anything changed on other devices. It uses a server-stamped `synced_at` column, so wrong device clocks can't cause missed updates. Conflicts are resolved by last edit wins. Nothing is ever hard-deleted: the trash is just a flag, so everything can be restored.

---

## Live site

**https://amirtha-varshini-sugumaran.github.io/wiscape/**

It's hosted free on GitHub Pages and rebuilds automatically every time code is pushed to `main` (see `.github/workflows/deploy.yml`).
Until cloud sync is switched on, notes are saved in the browser of each device ("Local mode"). Use **Export** now and then as a backup.

### Install on your phone
Open the link in **Safari (iPhone)** → Share → **Add to Home Screen**, or in **Chrome (Android)** → ⋮ → **Install app**.

## Turn on login + cloud sync (one time, about 10 minutes)

### 1. Supabase (database + login)
1. Go to <https://supabase.com> → **Start your project** → sign in with GitHub.
2. **New project** → name it `wiscape`, choose a strong database password (save it somewhere safe), region **West EU (Ireland)** → Create.
3. When it's ready, open **SQL Editor** → **New query**, paste everything from [`supabase/schema.sql`](supabase/schema.sql), and press **Run**. You should see "Success".
4. Go to **Project Settings → API** and copy the **Project URL** and the **anon public** key.
5. **Authentication → URL Configuration**: set **Site URL** to the live site link above, and add it to **Redirect URLs** too.
6. (Optional) **Authentication → Providers → Google** to allow "Continue with Google".

### 2. Give the keys to GitHub
In this repo: **Settings → Secrets and variables → Actions → New repository secret**, add:
- `VITE_SUPABASE_URL` = your Project URL
- `VITE_SUPABASE_ANON_KEY` = your anon public key

Then **Actions → Deploy Wiscape to GitHub Pages → Run workflow**. The site now shows a login screen, and notes sync across every device.

> Notes written in Local mode stay in that browser. To bring them into your account: **Export** before switching, then **Import** the ZIP after signing in.

### Alternative: Vercel
The same code also runs on Vercel: import the repo, add the two `VITE_SUPABASE_*` environment variables, and deploy.

## Run on your computer

```bash
npm install
cp .env.example .env    # then paste your Supabase URL and key
npm run dev
```

Without a `.env` file, Wiscape runs in **local mode**: notes are saved in that browser only. That's handy for trying it out.

## Writing cheat sheet

````markdown
> [!important] Title
> Body of the box

> [!tip]- Collapsible (closed)
> Hidden content

> [!exam|#e91e63 🎓] Custom colour + emoji

```chart
type: bar
title: Study hours
labels: Mon, Tue, Wed
Hours: 2, 3, 1
```

```mermaid
flowchart LR
  A --> B
```

- [ ] To-do
| a | b |
|---|---|
$$ E = mc^2 $$
[[Another page]]
````

You don't need to memorise any of these. The **＋ Insert** button adds them for you.

## Roadmap
- ✅ **Done:** graph view, Connections panel (backlinks) on every page, `/` slash menu
- **Next:** tags, live-preview editing, better full-text search
- **Stage 4:** Java Spring Boot API (Spring Security + PostgreSQL) as an alternative backend
