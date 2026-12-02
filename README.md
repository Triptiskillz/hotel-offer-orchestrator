# Hotel Offer Orchestrator

Collects hotel offers from two mock suppliers, removes duplicate hotels, and keeps the cheapest offer for each hotel name. Temporal runs the process, Redis stores the result, and Redis also does the price filtering.

**Stack:** Node.js 20 · TypeScript · Express · Temporal · Redis · Docker / Docker Compose

---

## Table of contents
1. [Features](#features)
2. [Architecture](#architecture)
3. [Prerequisites](#prerequisites)
4. [Quick start](#quick-start)
5. [How to run](#how-to-run)
   - [Option 1: Everything in Docker](#option-1-everything-in-docker)
   - [Option 2: Locally without Docker (Homebrew)](#option-2-locally-without-docker-homebrew)
   - [Option 3: Locally, with Temporal and Redis in Docker](#option-3-locally-with-temporal-and-redis-in-docker)
6. [npm scripts](#npm-scripts)
7. [Environment variables](#environment-variables)
8. [API reference](#api-reference)
9. [Mock supplier data](#mock-supplier-data)
10. [Testing](#testing)
11. [Logging and error handling](#logging-and-error-handling)
12. [Project structure](#project-structure)
13. [Assignment requirements checklist](#assignment-requirements-checklist)
14. [Troubleshooting](#troubleshooting)

---

## Features
- `GET /api/hotels?city=delhi` returns one entry per hotel name, with the cheapest offer from Supplier A or Supplier B.
- `GET /api/hotels?city=delhi&minPrice=3000&maxPrice=6000` filters by price **inside Redis**, using a sorted set.
- A **Temporal workflow** calls both suppliers in parallel, retries failures, and keeps working when one supplier is down.
- **Mock supplier APIs** (`/supplierA/hotels`, `/supplierB/hotels`) run in the same service and share some hotel names.
- **`/health`** reports both suppliers, plus Redis and Temporal.
- Structured JSON logging and central error handling.
- Dockerfile, Docker Compose, a Postman collection with tests, and unit tests.

---

## Architecture

```
                 ┌──────────────────────────────────────────────────┐
  Client ──HTTP──►  Express API              src/server.ts, app.ts   │
  (Postman)      │  routes → controllers → services                  │
                 │  /api/hotels  /health  /supplierA|B/hotels        │
                 └───────────────┬──────────────────────────────────┘
                                 │ client.workflow.execute()
                                 ▼
                 ┌──────────────────────────────────────────────────┐
                 │  Temporal Server   (task queue "hotel-offers")    │
                 └───────────────┬──────────────────────────────────┘
                                 ▼
                 ┌──────────────────────────────────────────────────┐
                 │  Temporal Worker           src/temporal/worker.ts │
                 │  hotelOffersWorkflow                              │
                 │   ├─ fetchSupplierHotels('A') ┐ in parallel       │
                 │   ├─ fetchSupplierHotels('B') ┘                   │
                 │   ├─ selectBestOffers  (dedupe, cheapest wins)    │
                 │   ├─ saveOffersToRedis                            │
                 │   └─ filterOffersInRedis (only if min/max given)  │
                 └──────┬──────────────────────────────┬────────────┘
                        │ HTTP                         │
                        ▼                              ▼
              Supplier A / Supplier B                Redis
              (mock endpoints in the API)    (ZSET by price + HASH)
```

**Architecture style:** orchestration with Temporal. The workflow is the one place that controls the flow. Supplier calls are made in parallel (fan-out/fan-in), and the Express code uses the standard **Route → Controller → Service** layers.

### Workflow steps (`src/temporal/workflows/hotelOffers.workflow.ts`)
1. Calls **Supplier A** and **Supplier B** in parallel as Temporal activities. Each call has a 5s timeout and up to 3 attempts, with backoff starting at 300ms and doubling.
2. If one supplier still fails after its retries, the workflow logs a warning and continues with the other one. If **both** fail, the workflow fails with `AllSuppliersDown` and the API returns **502**.
3. Removes duplicates by hotel name, ignoring case and extra spaces:
   - If the hotel is in both lists, the **cheaper** offer wins.
   - If only one supplier has the hotel, that offer is used.
4. Saves the de-duplicated list to **Redis**.
5. If `minPrice` and/or `maxPrice` were given, filters **inside Redis** and returns that result. Otherwise it returns the full list, sorted by price.

### Redis layout
| Key | Type | Content |
|---|---|---|
| `hotels:{city}:by_price` | ZSET | member = hotel name (lowercase), score = price |
| `hotels:{city}:data` | HASH | hotel name → JSON `{name, price, supplier, commissionPct}` |

The price filter runs `ZRANGEBYSCORE hotels:{city}:by_price <min> <max>`, then `HMGET` on the hash. Both keys are written in one `MULTI` transaction and expire after `CACHE_TTL_SECONDS` (600 by default).

You can inspect the data yourself:
```bash
redis-cli ZRANGE hotels:delhi:by_price 0 -1 WITHSCORES
redis-cli ZRANGEBYSCORE hotels:delhi:by_price 3000 6000
```

---

## Prerequisites

| Tool | Version | Needed for |
|---|---|---|
| Node.js | 20 or newer | Running the app locally |
| npm | 10 or newer | Installing packages |
| Docker Desktop | Recent | Option 1 and Option 3 |
| Homebrew (macOS) | Recent | Option 2: installing `temporal` and `redis` |

**Why Temporal and Redis are needed:** `npm start` runs only the Node.js code (the API and the worker). Temporal and Redis are separate servers, like a database, so they have to be running before the app starts. Docker or Homebrew provides them.

---

## Quick start

```bash
git clone https://github.com/triptiskillz/hotel-offer-orchestrator.git
cd hotel-offer-orchestrator
docker compose up --build -d
# wait ~30 seconds on the first run
curl "http://localhost:3000/api/hotels?city=delhi"
```

---

## How to run

### Option 1: Everything in Docker
Runs the API, worker, Temporal (with Postgres), Temporal UI and Redis.

```bash
docker compose up --build -d
docker compose ps                 # all services should be "Up"
docker compose logs -f api worker # follow the logs (Ctrl+C to exit)
```

| Service | URL / port |
|---|---|
| API | http://localhost:3000 |
| Temporal Web UI | http://localhost:8080 |
| Temporal gRPC | localhost:7233 |
| Redis | localhost:6379 |

If a port is already in use on your machine, change the host ports:
```bash
API_PORT=3100 TEMPORAL_UI_PORT=8180 REDIS_PORT=6380 TEMPORAL_PORT=7234 docker compose up --build -d
```

**Stop:**
```bash
docker compose down      # stop and remove containers
docker compose down -v   # also delete the Temporal database volume
```

The same Docker image runs both the API (`node dist/server.js`) and the worker (`node dist/temporal/worker.js`). It is based on `node:20-bookworm-slim`, because the Temporal worker needs glibc and does not run on Alpine.

### Option 2: Locally without Docker (Homebrew)

**One-time setup:**
```bash
brew install temporal redis
npm install
cp .env.example .env          # API runs on port 3100
```

**Each time you run it:**
```bash
# Terminal 1: Temporal dev server (leave it running)
temporal server start-dev     # gRPC localhost:7233, Web UI http://localhost:8233

# Redis runs as a background service (once; it also starts again after a reboot)
brew services start redis

# Terminal 2: API + worker together
npm start
```

Open http://localhost:3100/api/hotels?city=delhi

- Use `npm run dev` instead of `npm start` to auto-reload when you edit code.
- **Stop:** press Ctrl+C in both terminals. Stop Redis with `brew services stop redis`.
- Don't run this and the Docker stack at the same time, because both use ports 6379 and 7233. Run `docker compose stop` first.

### Option 3: Locally, with Temporal and Redis in Docker
```bash
npm install
cp .env.example .env
docker compose up -d postgresql temporal redis
npm start
```

---

## npm scripts

| Command | What it does |
|---|---|
| `npm start` | Builds TypeScript, then runs the **API and worker together** |
| `npm run dev` | Runs the API and worker with auto-reload (`tsx watch`) |
| `npm run build` | Compiles `src/` to `dist/` |
| `npm run start:api` | Runs only the API (`dist/server.js`) |
| `npm run start:worker` | Runs only the Temporal worker (`dist/temporal/worker.js`) |
| `npm run dev:api` / `npm run dev:worker` | Runs one process with auto-reload |
| `npm test` | Runs the unit tests |

---

## Environment variables

For local runs, copy `.env.example` to `.env`. In Docker, `docker-compose.yml` sets them.

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | API port (`.env.example` uses `3100`) |
| `TEMPORAL_ADDRESS` | `localhost:7233` | Temporal server address |
| `TEMPORAL_NAMESPACE` | `default` | Temporal namespace |
| `TEMPORAL_TASK_QUEUE` | `hotel-offers` | Task queue shared by the API and worker |
| `REDIS_URL` | `redis://localhost:6379` | Redis connection |
| `SUPPLIER_BASE_URL` | `http://localhost:3000` | Where the worker and `/health` call the mock suppliers. **Must point at the API.** |
| `SUPPLIER_TIMEOUT_MS` | `3000` | Timeout for each supplier HTTP call |
| `CACHE_TTL_SECONDS` | `600` | How long hotel lists stay in Redis |

Docker Compose host-port overrides: `API_PORT`, `TEMPORAL_UI_PORT`, `TEMPORAL_PORT`, `REDIS_PORT`.

---

## API reference

Base URL: `http://localhost:3000` in Docker, or `http://localhost:3100` with `.env.example`.

### `GET /api/hotels`

| Query param | Required | Description |
|---|---|---|
| `city` | Yes | City name, e.g. `delhi`. Case-insensitive. |
| `minPrice` | No | Lowest price, inclusive (number ≥ 0) |
| `maxPrice` | No | Highest price, inclusive (number ≥ 0) |
| `simulateDown` | No | Test hook: `A`, `B` or `A,B` makes that supplier fail for this request only |

**Example:** `GET /api/hotels?city=delhi`
```json
[
  { "name": "Ibis",       "price": 2800,  "supplier": "Supplier B", "commissionPct": 9 },
  { "name": "Lemon Tree", "price": 3200,  "supplier": "Supplier A", "commissionPct": 8 },
  { "name": "Novotel",    "price": 4500,  "supplier": "Supplier A", "commissionPct": 11 },
  { "name": "Holtin",     "price": 5340,  "supplier": "Supplier B", "commissionPct": 20 },
  { "name": "Radison",    "price": 5900,  "supplier": "Supplier A", "commissionPct": 13 },
  { "name": "Taj Palace", "price": 9500,  "supplier": "Supplier B", "commissionPct": 16 },
  { "name": "The Oberoi", "price": 12500, "supplier": "Supplier B", "commissionPct": 18 }
]
```

**Example:** `GET /api/hotels?city=delhi&minPrice=3000&maxPrice=6000`
```json
[
  { "name": "Lemon Tree", "price": 3200, "supplier": "Supplier A", "commissionPct": 8 },
  { "name": "Novotel",    "price": 4500, "supplier": "Supplier A", "commissionPct": 11 },
  { "name": "Holtin",     "price": 5340, "supplier": "Supplier B", "commissionPct": 20 },
  { "name": "Radison",    "price": 5900, "supplier": "Supplier A", "commissionPct": 13 }
]
```

**Responses:**

| Status | When | Body |
|---|---|---|
| 200 | Success (an unknown city returns `[]`) | Array of hotels |
| 400 | `city` missing or invalid, price not a number or negative, `minPrice > maxPrice` | `{"error": "..."}` |
| 502 | Both suppliers are down | `{"error": "All suppliers are unavailable"}` |
| 500 | Unexpected error | `{"error": "Internal server error"}` |

### `GET /health`
Checks Supplier A, Supplier B, Redis and Temporal in parallel. Returns **200** when everything is up, and **503** when anything is down.
```json
{
  "status": "ok",
  "timestamp": "2026-12-02T06:06:54.065Z",
  "suppliers": {
    "supplierA": { "name": "Supplier A", "status": "up", "latencyMs": 4 },
    "supplierB": { "name": "Supplier B", "status": "up", "latencyMs": 3 }
  },
  "dependencies": {
    "redis":    { "name": "Redis",    "status": "up", "latencyMs": 1 },
    "temporal": { "name": "Temporal", "status": "up", "latencyMs": 0 }
  }
}
```
When a supplier is down, `status` is `"degraded"` and that supplier shows `"status": "down"` with an `error`.

### Mock supplier endpoints
| Method | Path | Description |
|---|---|---|
| GET | `/supplierA/hotels?city=delhi` | Supplier A's hotels. Without `city`, returns all of them. |
| GET | `/supplierB/hotels?city=delhi` | Supplier B's hotels |
| POST | `/admin/suppliers/A` or `/admin/suppliers/B` | Body `{"up": false}` takes the supplier offline (it returns 503) until you send `{"up": true}` |

Supplier response format:
```json
[{ "hotelId": "a1", "name": "Holtin", "price": 6000, "city": "delhi", "commissionPct": 10 }]
```

---

## Mock supplier data
Defined in `src/data/suppliers.data.ts`. Cities with data: **delhi** and **mumbai**. Any other city (for example `goa`) returns `[]`.

**Delhi**

| Hotel | Supplier A | Supplier B | Winner |
|---|---|---|---|
| Holtin | 6000 (10%) | **5340 (20%)** | Supplier B |
| Radison | **5900 (13%)** | 6100 (12%) | Supplier A |
| Taj Palace | 9800 (15%) | **9500 (16%)** | Supplier B |
| Lemon Tree | **3200 (8%)** | – | Supplier A (only A) |
| Novotel | **4500 (11%)** | – | Supplier A (only A) |
| The Oberoi | – | **12500 (18%)** | Supplier B (only B) |
| Ibis | – | **2800 (9%)** | Supplier B (only B) |

**Mumbai**

| Hotel | Supplier A | Supplier B | Winner |
|---|---|---|---|
| Trident | 11000 (14%) | **10400 (12%)** | Supplier B |
| Holtin | **7200 (10%)** | – | Supplier A (only A) |
| Sea Princess | – | **6800 (10%)** | Supplier B (only B) |

---

## Testing

### Unit tests
```bash
npm test
```
These test the dedupe logic (`test/dedupe.test.ts`): the cheaper offer wins, matching ignores case and spaces, hotels from only one supplier are kept, and an empty input returns an empty list.

### Postman
1. In Postman, click **Import** and choose `postman/hotel-offer-orchestrator.postman_collection.json`.
2. Open the collection, go to **Variables**, and set `baseUrl` to `http://localhost:3000` (Docker) or `http://localhost:3100` (local).
3. Click **Run collection**. Every request has test checks.

| Folder | Requests |
|---|---|
| Health | Health check, both suppliers up |
| Mock suppliers | Raw Supplier A and Supplier B responses |
| Hotels | Valid city with overlaps (`delhi`), price range, min price only, city with no results (`goa`), missing city → 400, `minPrice > maxPrice` → 400 |
| Supplier failures | Supplier A down for one request, both down → 502, Supplier B taken offline → `/health` 503 and only Supplier A results, Supplier B back online |

From the command line: `npx newman run postman/hotel-offer-orchestrator.postman_collection.json --env-var baseUrl=http://localhost:3000`

### Quick curl checks
```bash
BASE=http://localhost:3000   # or 3100 for local

curl "$BASE/api/hotels?city=delhi"                          # dedupe + best price
curl "$BASE/api/hotels?city=delhi&minPrice=3000&maxPrice=6000"  # Redis price filter
curl "$BASE/api/hotels?city=goa"                            # no results → []
curl "$BASE/api/hotels?city=delhi&simulateDown=A"           # one supplier down → B only
curl "$BASE/api/hotels?city=delhi&simulateDown=A,B"         # both down → 502
curl "$BASE/health"                                         # health of both suppliers

curl -X POST -H "Content-Type: application/json" -d '{"up":false}' $BASE/admin/suppliers/B
curl "$BASE/health"                                         # → 503 degraded
curl -X POST -H "Content-Type: application/json" -d '{"up":true}'  $BASE/admin/suppliers/B
```

### Watching workflows
Open the Temporal Web UI (http://localhost:8080 in Docker, or http://localhost:8233 with Homebrew). Each request creates a workflow named `hotel-offers-<city>-<uuid>`, where you can see every activity, retry and result.

---

## Logging and error handling

**Logging**
- The API writes one JSON line per request: method, URL, status and duration (`middlewares/requestLogger.ts`).
- Workflows and activities use Temporal's built-in loggers (`log` from `@temporalio/workflow` and `@temporalio/activity`). They log supplier calls, failures, retries, the deduplicated count and Redis writes and reads.

**Error handling**

| Where | What happens |
|---|---|
| Supplier network error or timeout | Activity throws, and Temporal retries it (3 attempts with exponential backoff) |
| Supplier 5xx | `ApplicationFailure.retryable`, so it is retried |
| Supplier 4xx or invalid payload | `ApplicationFailure.nonRetryable`, so it fails right away |
| Malformed hotel records | Dropped, with a warning logged |
| One supplier fails after retries | Workflow continues with the other supplier |
| Both suppliers fail | Workflow fails with `AllSuppliersDown`, and the API returns 502 |
| Invalid query params | `HttpError(400)` from the validator |
| Anything else | Central `errorHandler` middleware logs the error and returns 500 |
| Temporal not ready at startup | API and worker retry the connection (30 attempts, 2s apart) |
| SIGINT / SIGTERM | The API shuts down cleanly |

---

## Project structure
The code follows the standard Express **Route → Controller → Service** layout.

```
hotel-offer-orchestrator/
├── src/
│   ├── server.ts                     Entry point: loads .env, starts HTTP server, graceful shutdown
│   ├── app.ts                        Builds the Express app: middlewares + routes
│   ├── config/
│   │   ├── index.ts                  Environment variables (with defaults)
│   │   └── redis.ts                  Shared Redis client
│   ├── constants/suppliers.ts        Supplier ids, names and endpoint paths
│   ├── routes/
│   │   ├── index.ts                  Mounts all routers
│   │   ├── hotel.routes.ts           GET /api/hotels
│   │   ├── health.routes.ts          GET /health
│   │   └── supplier.routes.ts        GET /supplierA|B/hotels, POST /admin/suppliers/:id
│   ├── controllers/                  Read request → call service → send response
│   │   ├── hotel.controller.ts
│   │   ├── health.controller.ts
│   │   └── supplier.controller.ts
│   ├── services/                     Business logic
│   │   ├── hotel.service.ts          Starts the Temporal workflow
│   │   ├── hotelCache.service.ts     Redis save + price-range query
│   │   ├── health.service.ts         Checks suppliers, Redis, Temporal
│   │   └── supplier.service.ts       Mock supplier inventory + up/down switch
│   ├── validators/hotel.validator.ts Validates city, minPrice, maxPrice
│   ├── middlewares/
│   │   ├── requestLogger.ts          Logs every request
│   │   └── errorHandler.ts           404 + central error handler
│   ├── data/suppliers.data.ts        Static mock hotel data
│   ├── types/hotel.types.ts          Shared TypeScript types
│   ├── utils/
│   │   ├── dedupe.ts                 Dedupe / best-price logic (pure function)
│   │   ├── logger.ts                 JSON logger
│   │   └── HttpError.ts              Error with an HTTP status code
│   └── temporal/
│       ├── workflows/
│       │   ├── hotelOffers.workflow.ts   Parallel fetch → dedupe → save → filter
│       │   └── index.ts                  Exports all workflows (bundled by the worker)
│       ├── activities/
│       │   ├── supplier.activity.ts      Calls a supplier API
│       │   ├── cache.activity.ts         Saves to / filters in Redis
│       │   └── index.ts                  Exports all activities
│       ├── worker.ts                 Temporal worker process
│       ├── client.ts                 Temporal client (used by hotel.service)
│       └── connection.ts             Retry helper for startup connections
├── test/dedupe.test.ts               Unit tests
├── postman/hotel-offer-orchestrator.postman_collection.json
├── Dockerfile                        Multi-stage build (node:20-bookworm-slim)
├── docker-compose.yml                API, worker, Temporal, Postgres, Temporal UI, Redis
├── .env.example                      Sample environment variables
├── package.json
└── tsconfig.json
```

**Request flow for `GET /api/hotels`:**
`routes/hotel.routes.ts` → `controllers/hotel.controller.ts` → `validators/hotel.validator.ts` → `services/hotel.service.ts` → Temporal → `workflows/hotelOffers.workflow.ts` → `activities/supplier.activity.ts` (A and B in parallel) → `utils/dedupe.ts` → `activities/cache.activity.ts` (Redis) → response.

---

## Assignment requirements checklist

| Requirement | Where |
|---|---|
| Calls two mock supplier APIs | `temporal/activities/supplier.activity.ts` |
| Calls Supplier A and B in parallel with Temporal | `temporal/workflows/hotelOffers.workflow.ts` |
| Removes duplicates by name; cheaper wins; single-supplier hotels kept | `utils/dedupe.ts` |
| `GET /api/hotels?city=delhi` | `routes/hotel.routes.ts` |
| `GET /api/hotels?city=delhi&minPrice=&maxPrice=` | `validators/hotel.validator.ts` |
| De-duplicated list saved in Redis | `services/hotelCache.service.ts` → `saveOffers` |
| Price filtering done inside Redis | `services/hotelCache.service.ts` → `ZRANGEBYSCORE` |
| Response format `{name, price, supplier, commissionPct}` | `types/hotel.types.ts` → `BestOffer` |
| Mock `/supplierA/hotels` and `/supplierB/hotels` with overlapping names | `routes/supplier.routes.ts`, `data/suppliers.data.ts` |
| Runs in Docker | `Dockerfile`, `docker-compose.yml` |
| Postman: valid city, no results, supplier down | `postman/` |
| README with setup and deployment steps | This file |
| Bonus: `/health` with both suppliers' status | `services/health.service.ts` |
| Bonus: logging and error handling in activities and workflows | `temporal/` + [Logging and error handling](#logging-and-error-handling) |

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `npm error Missing script: "start"` | Run `git pull`. `npm start` was added to `package.json`. |
| `EADDRINUSE: address already in use :3000` (or 3100) | Something else is using the port. Change `PORT` in `.env`, or stop the other app. With Docker, set `API_PORT=3100`. |
| `Bind for 0.0.0.0:8080 failed: port is already allocated` | Run with `TEMPORAL_UI_PORT=8180 docker compose up -d` |
| `/api/hotels` hangs or the logs say "Temporal connection failed, retrying" | Temporal isn't running. Start it with `temporal server start-dev` or `docker compose up -d temporal`. |
| `Redis connection error ECONNREFUSED` | Redis isn't running. Start it with `brew services start redis` or `docker compose up -d redis`. |
| `/health` shows suppliers down, or `/api/hotels` returns 502 | `SUPPLIER_BASE_URL` must point at this API, using the same port as `PORT`. Also check that a supplier wasn't switched off with `POST /admin/suppliers/:id`. |
| Docker and Homebrew versions both running | Use only one. Run `docker compose stop`, or stop Redis and Temporal from Homebrew. |
| The worker won't start in a custom image | Use a Debian-based Node image. Alpine is not supported by the Temporal worker. |
| Docker: `Cannot connect to the Docker daemon` | Open Docker Desktop and wait until it says it's running. |
