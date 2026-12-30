# CSE-DS-SEM-3-FSD

Full Stack Development (Semester 3) lab exercises, experiments (1–10), and assignments.

**Author:** Saksham Sharma  
**Roll No:** `2500321540159`  
**Program / Section:** B.Tech CSE-DS (Sec C)  
**College:** ABES Engineering College  
**GitHub:** [https://github.com/SAKSHAM237](https://github.com/SAKSHAM237)

---

## Repository Index

### `EXPERIMENTS/`

| Item | Path | Description |
| --- | --- | --- |
| Experiment 1 | `EXPERIMENTS/EXPERIMENT-1.js` | Node.js `EventEmitter` custom/DOM-like events and event loop execution order |
| Experiment 2 | `EXPERIMENTS/EXPERIMENT - 2 (FS MODULES)/` | Node.js `fs` module demos (`SYNC/`, `ASYNC/`, `PROMISES/`) |
| Experiment 3 | `EXPERIMENTS/EXPERIMENT-3.js` | Basic Node.js `http` server on port `3001` |
| Experiment 4 | `EXPERIMENTS/EXPERIMENT-4/` | Express 5 + `express-graphql` + `graphql` API on port `4000` (`/graphql`) |
| Experiment 5 | `EXPERIMENTS/EXPERIMENT-5.js` | Node.js `http` CRUD server on port `3000` (`/data`) |
| Experiment 6 | `EXPERIMENTS/EXPERIMENT-6/` | Express 5 multi-page static website (`home.html`, `about.html`, `contact.html`) |
| Experiment 7 | `EXPERIMENTS/EXPERIMENT-7/exp7.js` | `mongosh` script to create `studentDB.students` |
| Experiment 8 | `EXPERIMENTS/EXPERIMENT-8/exp8.js` | `mongosh` CRUD operations on `studentDB.students` |
| Experiment 9 | `EXPERIMENTS/EXPERIMENT-9/` | Express 5 + Mongoose 8 Student REST API on port `3000` |
| **Experiment 10 (Zenith)** | `EXPERIMENTS/EXPERIMENT-10-ZENITH/` | **Replaces Experiment 10** — Zenith 3D astronomical tracker (React/Vite/Three.js client + Express/Apollo GraphQL/Mongoose/`node-cron` server). Includes 28,583 Stellarium catalog records in `client/src/data/` (`stars.json`, `dsos.json`, `minorBodies.json`, `constellations.json`), `Experiment 10_ Zenith.pdf` (19-page report), `Zenith_Project_File.html`, and 9 screenshots in `op/`. Live app: [https://zenith.saksham.software](https://zenith.saksham.software) \| Standalone repo: [https://github.com/SAKSHAM237/ZENITH](https://github.com/SAKSHAM237/ZENITH) |
| Student REST API | `EXPERIMENTS/student-rest-api/` | Standalone Express 4 + Mongoose 8 Student REST API (`POST/GET/PUT/DELETE /students`) |

### `FSD Assignment/`

| Item | Path | Description |
| --- | --- | --- |
| Assignment 1 | `FSD Assignment/Assignment_1/` | Timed HTML/CSS/JS quiz app with keyboard navigation |
| Assignment 2 | `FSD Assignment/Assignment-2/assignment-2.js` | Node.js `EventEmitter` student activity demo |
| Assignment 3 | `FSD Assignment/Assignment-3/` | Express 5 multi-page site with CSS (`public/style.css`) and logging middleware |
| Assignment 4 | `FSD Assignment/Assignment-4/` | Express 5 Router REST API for students |
| Assignment 4 Archive | `FSD Assignment/Assignment-4.zip` | Clean archive of `Assignment-4` source files |

### Other Lab Folders & Root Exercises

| Item | Path | Description |
| --- | --- | --- |
| Student Registration Form | `Student Registration Form/` | Registration form (`index.html`, `js.js`, `style.css`) and window open/close demo (renamed to `saksham.html` and `saksham.js`) |
| Root HTML/CSS/JS Labs | `./` | `CALCULATOR.html`, `EVENTS.{html,css}`, `Intro.html`, `Keyboardevents.html`, `keyboardevents.css`, `Multiply.html`, `WEBPAGE_EASY.html`, `calendar.html`, `emmiter.js`, `functions.html`, `stundent.html`, `windows_event.html` |
| Early Express Draft | `try/` | Early multi-page Express draft (`server.js` stub + HTML pages) |

---

## Deliberately Excluded Files

The following artifacts are intentionally excluded from this repository:

- `node_modules/` directories across all subprojects
- Build outputs (`dist/`, `build/`)
- Local environment files containing secrets (`server/.env`, `server/.env.atlas`) — only `server/.env.example` is committed
- Stale `EXPERIMENTS.zip` archive (previously bundled `node_modules/` and outdated source copies)

---

## Local Setup

Install dependencies inside the individual subproject you want to run rather than at the repository root.

### Standalone Experiments & Assignments

```bash
# Example: Experiment 4, 6, 9, student-rest-api, Assignment-3, or Assignment-4
cd "EXPERIMENTS/EXPERIMENT-9"
npm install
node server.js
```

For `EXPERIMENTS/EXPERIMENT-7/exp7.js` and `EXPERIMENTS/EXPERIMENT-8/exp8.js`, run with `mongosh`:

```bash
mongosh --file "EXPERIMENTS/EXPERIMENT-8/exp8.js"
```

### Experiment 10 — Zenith (`EXPERIMENTS/EXPERIMENT-10-ZENITH`)

1. Configure backend environment variables by copying the placeholder template:

   ```bash
   cd "EXPERIMENTS/EXPERIMENT-10-ZENITH"
   cp server/.env.example server/.env
   ```

   Update `MONGODB_URI` and `NASA_API_KEY` in `server/.env` with your local/Atlas MongoDB URI and NASA API key (never commit `.env`).

2. Install dependencies for the client and server:

   ```bash
   npm install --prefix server
   npm install --prefix client
   ```

3. Run the server and client in separate terminals:

   ```bash
   npm run dev:server
   npm run dev:client
   ```
