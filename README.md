# Hotel Offer Orchestrator

Collects hotel offers from two mock suppliers, removes duplicate hotels, and keeps the cheapest offer for each hotel. Results are stored in Redis, and Redis does the price filtering.

**Stack:** Node.js 20 · TypeScript · Express · Temporal · Redis · Docker Compose

## Architecture

```
Client ──► Express API (:3000) ──execute──► Temporal ──► Worker
             │  /api/hotels                               │ hotelOffersWorkflow
             │  /health                                   │  ├─ fetchSupplierHotels('A') ┐ parallel
             │  /supplierA/hotels  ◄──── HTTP ────────────┤  ├─ fetchSupplierHotels('B') ┘
             │  /supplierB/hotels                         │  ├─ selectBestOffers (dedupe, in workflow)
             │                                            │  ├─ saveOffersToRedis
             └────────────────────────────────────────────┘  └─ filterOffersInRedis (if min/max given)
                                                              ▼
                                                            Redis
```

### Workflow (`src/temporal/workflows.ts`)
1. Calls **Supplier A** and **Supplier B** in parallel, as Temporal activities. Each call gets a 5s timeout and up to 3 attempts with exponential backoff.
2. If one supplier is still failing after its retries, the workflow logs it and carries on with the other supplier. If **both** fail, it returns `AllSuppliersDown` and the API responds with HTTP 502.
3. Removes duplicates by hotel name (ignoring case and extra spaces). When a hotel appears in both lists, the cheaper offer wins. A hotel that only one supplier returns is kept as it is.
4. Saves the de-duplicated list to Redis.
5. If `minPrice` and/or `maxPrice` were given, filters **inside Redis** and returns that result.

### Redis layout
| Key | Type | Content |
|---|---|---|
| `hotels:{city}:by_price` | ZSET | member = hotel name, score = price |
| `hotels:{city}:data` | HASH | hotel name → JSON offer |

Price filtering runs `ZRANGEBYSCORE hotels:{city}:by_price <min> <max>` and then `HMGET` on the hash. The keys expire after `CACHE_TTL_SECONDS` (600 by default).

## Run with Docker (recommended)

```bash
docker compose up --build -d
docker compose ps          # wait until api and worker are up (~30s on first run)
curl "http://localhost:3000/api/hotels?city=delhi"
```

| Service | URL |
|---|---|
| API | http://localhost:3000 |
| Temporal UI (workflow history) | http://localhost:8080 |
| Temporal gRPC | localhost:7233 (bound to 127.0.0.1) |
| Redis | localhost:6379 |

If a host port is already in use, override it:

```bash
API_PORT=3100 TEMPORAL_UI_PORT=8180 docker compose up --build -d
```

Stop with `docker compose down` (add `-v` to also delete the Temporal database volume).

## Run locally (without Docker for the app)

Temporal and Redis still need to be running. The easiest way is to start only those services from compose:

```bash
docker compose up -d postgresql temporal redis
npm install
cp .env.example .env   # API on port 3100; edit if needed
npm run dev:api        # terminal 1
npm run dev:worker     # terminal 2
```

Both processes read `.env` automatically (via `dotenv`).

For a production-style run use `npm run build`, then `npm run start:api` and `npm run start:worker`. Run unit tests with `npm test`.

### Environment variables
| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` | API port |
| `TEMPORAL_ADDRESS` | `localhost:7233` | Temporal frontend |
| `TEMPORAL_NAMESPACE` | `default` | Temporal namespace |
| `TEMPORAL_TASK_QUEUE` | `hotel-offers` | Task queue |
| `REDIS_URL` | `redis://localhost:6379` | Redis connection |
| `SUPPLIER_BASE_URL` | `http://localhost:3000` | Where the worker and health check reach the mock suppliers |
| `SUPPLIER_TIMEOUT_MS` | `3000` | Timeout for each supplier HTTP call |
| `CACHE_TTL_SECONDS` | `600` | TTL for the Redis keys |

## Deploy to a free cloud VM (Oracle Cloud Always Free)

The whole stack (API, worker, Temporal, Postgres, Redis) runs on a single VM using the same `docker compose` setup. Oracle Cloud's **Always Free** ARM VM (up to 4 CPUs and 24 GB RAM) runs it with no time limit. Any Ubuntu VM with at least 2 GB RAM works the same way.

**1. Create the VM**
1. Sign up at https://www.oracle.com/cloud/free/. A card is needed for verification only; Always Free resources are not charged.
2. Go to **Compute → Instances → Create instance**.
   - Image: **Canonical Ubuntu 22.04**
   - Shape: **Ampere, VM.Standard.A1.Flex**, with 2 OCPU and 12 GB RAM (inside the free limits)
   - Networking: keep the defaults, and make sure **Assign a public IPv4 address** is checked
   - SSH keys: download the generated private key
3. Click **Create** and copy the instance's **Public IP**.

**2. Open port 3000 in Oracle's cloud firewall**

Go to **Instance → Subnet → Default Security List → Add Ingress Rule** and set:
- Source CIDR: `0.0.0.0/0`
- IP protocol: TCP
- Destination port: `3000`

**3. Deploy**
```bash
chmod 400 ~/Downloads/ssh-key-*.key
ssh -i ~/Downloads/ssh-key-*.key ubuntu@<PUBLIC_IP>

# on the VM:
curl -fsSL https://raw.githubusercontent.com/triptiskillz/hotel-offer-orchestrator/main/deploy/setup.sh | bash
```
[`deploy/setup.sh`](deploy/setup.sh) does the following:
- installs Docker
- adds swap
- opens port 3000 in the VM's own firewall (Oracle images block it by default)
- clones the repo
- runs `docker compose up -d --build`
- waits until `/health` responds, then prints the public URLs

Re-run the same command to deploy new commits.

**4. Test**
```bash
curl "http://<PUBLIC_IP>:3000/api/hotels?city=delhi"
curl "http://<PUBLIC_IP>:3000/health"
```
In Postman, set the collection variable `baseUrl` to `http://<PUBLIC_IP>:3000`.

Only the API port is public. Redis, Temporal and the Temporal UI are bound to `127.0.0.1` on the VM. To view the Temporal UI, use an SSH tunnel:
```bash
ssh -i <key> -L 8080:localhost:8080 ubuntu@<PUBLIC_IP>   # then open http://localhost:8080
```

**Useful commands on the VM** (run them in `~/hotel-offer-orchestrator`):
```bash
docker compose ps                    # status
docker compose logs -f api worker    # logs
docker compose down                  # stop
```

## API

### `GET /api/hotels?city=delhi`
```json
[
  { "name": "Ibis",       "price": 2800, "supplier": "Supplier B", "commissionPct": 9 },
  { "name": "Lemon Tree", "price": 3200, "supplier": "Supplier A", "commissionPct": 8 },
  { "name": "Holtin",     "price": 5340, "supplier": "Supplier B", "commissionPct": 20 },
  { "name": "Radison",    "price": 5900, "supplier": "Supplier A", "commissionPct": 13 }
]
```
Results are sorted by price, lowest first. A city with no hotels returns `[]`.

### `GET /api/hotels?city=delhi&minPrice=3000&maxPrice=6000`
Returns the same list, filtered by Redis. You can pass just one of the two bounds.

**Errors:**
- `400`: `city` is missing or invalid, a price is negative or not a number, or `minPrice > maxPrice`.
- `502`: both suppliers are down.

**Test hook:** add `&simulateDown=A`, `B` or `A,B` to make the named supplier(s) fail for that request only.

### `GET /health`
Reports the status of Supplier A, Supplier B, Redis and Temporal. Returns `200 {"status":"ok"}` when everything is up, otherwise `503 {"status":"degraded"}` with details for each service.

### Mock suppliers
- `GET /supplierA/hotels?city=delhi`
- `GET /supplierB/hotels?city=delhi`
- `POST /admin/suppliers/{A|B}` with body `{"up": false}` takes a supplier offline for all requests until you send `{"up": true}`.

Mock data lives in `src/suppliers/data.ts`. It covers `delhi` and `mumbai`, and the two suppliers share some hotel names (Holtin, Radison, Taj Palace, Trident) so there is something to compare.

## Postman

Import `postman/hotel-offer-orchestrator.postman_collection.json`. If you changed the API port, also change the `baseUrl` collection variable (default `http://localhost:3000`). Every request has test assertions. The collection covers:
- Health check
- Raw responses from each supplier
- Valid city with overlapping hotels (`delhi`): checks there are no duplicates and the cheapest supplier wins
- Price-range filtering
- City with no results (`goa`)
- Validation errors
- One supplier down (per request, and by switching it off at runtime) and both suppliers down

Run it from the CLI with `npx newman run postman/hotel-offer-orchestrator.postman_collection.json`.

## Project structure
The code follows the standard Express **Route → Controller → Service** layout:

```
src/
  server.ts                         Entry point: loads .env, starts HTTP server, graceful shutdown
  app.ts                            Builds the Express app: middlewares + routes
  config/
    index.ts                        Environment variables (with defaults)
    redis.ts                        Shared Redis client
  constants/suppliers.ts            Supplier ids, names and endpoint paths
  routes/
    index.ts                        Mounts all routers
    hotel.routes.ts                 GET /api/hotels
    health.routes.ts                GET /health
    supplier.routes.ts              GET /supplierA/hotels, GET /supplierB/hotels, POST /admin/suppliers/:id
  controllers/                      Read the request, call a service, send the response
    hotel.controller.ts
    health.controller.ts
    supplier.controller.ts
  services/                         Business logic
    hotel.service.ts                Starts the Temporal workflow
    hotelCache.service.ts           Redis save + price-range query (ZSET)
    health.service.ts               Checks suppliers, Redis and Temporal
    supplier.service.ts             Mock supplier inventory + up/down switch
  validators/hotel.validator.ts     Query param validation (city, minPrice, maxPrice)
  middlewares/
    requestLogger.ts                Logs every request
    errorHandler.ts                 404 handler + central error handler
  data/suppliers.data.ts            Static mock hotel data for Supplier A and B
  types/hotel.types.ts              Shared TypeScript types
  utils/
    dedupe.ts                       Dedupe / best-price logic (pure function)
    logger.ts                       JSON logger
    HttpError.ts                    Error class carrying an HTTP status code
  temporal/
    workflows/
      hotelOffers.workflow.ts       Orchestration: parallel fetch → dedupe → save → filter
      index.ts                      Exports all workflows (bundled by the worker)
    activities/
      supplier.activity.ts          Calls a supplier API (retries on 5xx)
      cache.activity.ts             Saves to / filters in Redis
      index.ts                      Exports all activities
    worker.ts                       Temporal worker process
    client.ts                       Temporal client used by hotel.service
    connection.ts                   Retry helper for connecting at startup
test/dedupe.test.ts                 Unit tests for the dedupe/best-price logic
.env.example                        Sample environment variables
```

**Request flow:** `routes/hotel.routes.ts` → `controllers/hotel.controller.ts` → `validators/hotel.validator.ts` → `services/hotel.service.ts` → Temporal workflow → activities → suppliers and Redis.
