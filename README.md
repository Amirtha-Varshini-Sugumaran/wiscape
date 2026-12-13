# 🌄 Wiscape

**Your landscape of wisdom.** Wiscape is a personal, Obsidian-style notebook that works on any device. It's built for people who'd rather see a table, chart or diagram than read a paragraph.

- 📓 **Notebooks → pages → subpages**, nested as deep as you like, with drag-and-drop
- ✍️ **Write / Split / Read** modes: Markdown on one side, visuals on the other
- ▦ Tables, ☑ checklists you can tick, `</>` code with highlighting, ∑ math (LaTeX)
- 📦 **Callout boxes**: Note, Important, Tip, Warning, Danger, Success, Question, Example, Summary, Quote, collapsible boxes and fully custom ones
- 📊 **Charts** (bar, line, pie, doughnut, radar, polar) from a few lines of text
- 🔀 **Diagrams**: flowcharts, mind maps, timelines, sequence, class, ER and Gantt (Mermaid)
- 🖼 Paste or drop images
- 🔗 `[[Wiki links]]` between pages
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
| Offline storage | IndexedDB via Dexie, Service Worker (vite-plugin-pwa) |
| Backend | Supabase (Postgres, Auth, Storage) with Row Level Security |
| Hosting | Vercel |

### How sync works
Every change is saved instantly to the device's local database (IndexedDB) and marked *dirty*. A sync engine pushes dirty rows to Postgres, uploads pending images, then pulls anything changed on other devices. It uses a server-stamped `synced_at` column, so wrong device clocks can't cause missed updates. Conflicts are resolved by last edit wins. Nothing is ever hard-deleted: the trash is just a flag, so everything can be restored.

---

## Setup (about 15 minutes, one time only)

### 1. Supabase (database + login)
1. Go to <https://supabase.com> → **Start your project** → sign in with GitHub.
2. **New project** → name it `wiscape`, choose a strong database password (save it somewhere safe), region **West EU (Ireland)** → Create.
3. When it's ready, open **SQL Editor** → **New query**, paste everything from [`supabase/schema.sql`](supabase/schema.sql), and press **Run**. You should see "Success".
4. Go to **Project Settings → API** and copy:
   - **Project URL**
   - **anon public** key

### 2. Vercel (hosting the website)
1. Go to <https://vercel.com> → sign up with GitHub.
2. **Add New → Project** → import the `wiscape` repo.
3. Under **Environment Variables** add:
   - `VITE_SUPABASE_URL` = your Project URL
   - `VITE_SUPABASE_ANON_KEY` = your anon public key
4. Press **Deploy**. You'll get a link like `wiscape-yourname.vercel.app`.

### 3. Tell Supabase your website's address
Supabase → **Authentication → URL Configuration**:
- **Site URL**: your Vercel link
- **Redirect URLs**: add your Vercel link too

### 4. (Optional) Google sign-in
Supabase → **Authentication → Providers → Google**, then follow its guide to create a Google OAuth client and paste in the Client ID and Secret.

### 5. Install on your phone
Open your Vercel link in **Safari (iPhone)** → Share → **Add to Home Screen**, or in **Chrome (Android)** → ⋮ → **Install app**.

---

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
- **Stage 2:** `/` slash menu while typing, live preview editing, more chart options
- **Stage 3:** backlinks panel, **graph view** of how notes connect, tags, full-text search improvements
- **Stage 4:** Java Spring Boot API (Spring Security + PostgreSQL) as an alternative backend
