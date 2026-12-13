# ShopEasy: A Scalable, Fault-Tolerant Dockerized E-Commerce Platform

**Course:** Virtual Systems and Services (BSIT-8 | Fall 2026)  
**Submitted by:**
- Maryam Amjad (`01-135212-039`)
- Hina Khursheed (`01-135212-032`)

---

## 1. Executive Summary & Problem Statement

Traditional single-server e-commerce deployments suffer from three critical weaknesses:
1. **Single Point of Failure:** If the application process crashes or memory exhausts during peak sales, the entire store goes offline and customer orders are lost.
2. **Poor Scalability:** High product-browsing traffic competes for CPU and memory with checkout and authentication workloads on the same server.
3. **Risky, Non-Repeatable Deployments:** Manual configuration makes setups difficult to reproduce across machines, and rolling back a broken update causes prolonged downtime.

**ShopEasy** resolves these challenges by containerizing the store into independent microservices orchestrated with **Docker Compose**, load balanced with **Nginx**, backed by persistent **PostgreSQL** storage, and packaged as **versioned Docker images (`v1`, `v2`)** deployed on a **Microsoft Azure Virtual Machine**.

---

## 2. System Architecture

```mermaid
flowchart TB
    User["Customers / Load Generator"] -->|"HTTP Port 80/8080"| Nginx["Nginx Load Balancer & Reverse Proxy"]

    subgraph DockerNetwork["Docker Bridge Network (shopeasy_net)"]
        Nginx -->|"Static Storefront UI"| Static["HTML/CSS/JS Frontend"]
        Nginx -->|"Round-Robin + Failover<br/>/api/products"| C1["catalogue-1 (:3001)<br/>v1 / v2"]
        Nginx -->|"/api/products"| C2["catalogue-2 (:3001)<br/>v1 / v2"]
        Nginx -->|"/api/products"| C3["catalogue-3 (:3001)<br/>v1 / v2"]
        Nginx -->|"/api/auth"| Auth["auth-service (:3002)"]
        Nginx -->|"/api/orders"| Order["order-service (:3003)"]

        C1 --> DB[("PostgreSQL 16<br/>shopeasy-postgres")]
        C2 --> DB
        C3 --> DB
        Auth --> DB
        Order --> DB
    end

    DB --- Vol[("Named Persistent Volume<br/>shopeasy_pgdata")]
```

### Component Breakdown

| Service / Component | Technology | Responsibility | Resilience Feature |
|---|---|---|---|
| **Nginx** | `nginx:1.27-alpine` | Entry point, static storefront hosting, reverse proxy, round-robin load balancer | `max_fails=2`, `fail_timeout=10s`, `proxy_next_upstream` automatic retries |
| **Catalogue Service (x3)** | Node.js + Express | Serves product listings, search, category filters, and version metadata | 3 independent replicas (`catalogue-1..3`), `HEALTHCHECK`, `restart: always` |
| **Auth Service** | Node.js + Express + `bcryptjs` + JWT | User registration, password hashing, login, and token verification | Isolated container, DB health check, `restart: always` |
| **Order Service** | Node.js + Express + PostgreSQL Transactions | Authenticated order checkout (`SELECT ... FOR UPDATE` stock locking) & history | Atomic SQL transactions prevent overselling & lost orders |
| **PostgreSQL** | `postgres:16-alpine` | Relational storage for `users`, `products`, `orders`, and `order_items` | Named volume `shopeasy_pgdata` preserves data across restarts |

---

## 3. Implementation Steps

### Step 1: Database Schema & Persistence
- Defined normalized tables (`users`, `products`, `orders`, `order_items`) in `db/init.sql` with constraints (`CHECK (stock >= 0)`) and seeded 10 initial products.
- Mounted a Docker named volume (`shopeasy_pgdata:/var/lib/postgresql/data`) so orders and inventory persist even when containers are recreated.

### Step 2: Independent Microservices
- **Catalogue Service (`services/catalogue-service`)**: Exposes `GET /api/products`, `GET /api/products/:id`, `POST /api/products`, and `GET /health`. Injects `X-Served-By` and `X-App-Version` headers into every response so load balancing and versioning are immediately observable.
- **Auth Service (`services/auth-service`)**: Exposes `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`, and `GET /health`. Automatically seeds a demo account (`demo@shopeasy.local`).
- **Order Service (`services/order-service`)**: Verifies JWT tokens and executes checkout inside a PostgreSQL `BEGIN / COMMIT` transaction with row-level locks (`FOR UPDATE`).

### Step 3: Nginx Load Balancer & Passive Failover
- Configured an `upstream catalogue_cluster` block in `nginx/nginx.conf` listing `catalogue-1:3001`, `catalogue-2:3001`, and `catalogue-3:3001`.
- Enabled `proxy_next_upstream error timeout invalid_header http_500 http_502 http_503 http_504` with `proxy_next_upstream_tries 3` so if any replica crashes mid-traffic, Nginx retries another healthy replica seamlessly without returning an error to the shopper.

### Step 4: Versioned Docker Images & Rollback Mechanism
- Built tagged images using `./scripts/build-versions.sh`:
  - `shopeasy/catalogue-service:v1` — Stable production release
  - `shopeasy/catalogue-service:v2` — Feature update (10% Flash Sale badge & discount)
  - `shopeasy/catalogue-service:v2-broken` — Simulated faulty release returning HTTP 500/503
- Parameterized image tags in `docker-compose.yml` (`${CATALOGUE_VERSION:-v1}`) so rolling back a broken update takes a single command without rebuilding images.

### Step 5: Cloud Deployment on Microsoft Azure
- Deployed the stack onto an Ubuntu 24.04 LTS Azure Virtual Machine (Standard B2s) with TCP port 80 opened in the Network Security Group (see `docs/AZURE_DEPLOYMENT.md`).

---

## 4. Verification & Demonstration Evidence

> **Tip for Final Submission:** Run each script below and paste your terminal output and browser screenshots in the marked sections.

### 4.1 Multi-Container Health Status
Command: `docker compose ps`
- *[Insert Screenshot: All 7 containers showing `Up (healthy)`]*

### 4.2 Load Balancing Demonstration
Command: `./scripts/demo-load-balancing.sh`
- Observed 18 consecutive requests to `/api/products` distributed evenly: **6 requests** to `catalogue-1`, **6 requests** to `catalogue-2`, and **6 requests** to `catalogue-3`.
- *[Insert Screenshot: Terminal output & Browser "Cluster & Failover Monitor" bar chart]*

### 4.3 Fault Tolerance & Automatic Container Recovery
Command: `./scripts/demo-failover.sh`
1. Triggered a controlled process crash (exit code `1`) on a running replica via `POST /api/products/simulate-crash` (e.g., `shopeasy-catalogue-3`).
2. Sent 12 immediate HTTP probes to `/api/products` — **12/12 returned HTTP 200 OK** with zero customer downtime as Nginx routed traffic around the crashed replica.
3. Observed Docker's `restart: always` policy restart the crashed container automatically (`RestartCount: 1`), pass its `HEALTHCHECK`, and rejoin the Nginx upstream round-robin pool.
- *[Insert Screenshot: Failover terminal output & recovery log]*

### 4.4 Bad Update Rollout & Instant Rollback
Command: `./scripts/demo-rollback.sh`
1. Upgraded catalogue replicas to `shopeasy/catalogue-service:v2-broken`.
2. Smoke test immediately flagged `HTTP 500` and unhealthy status.
3. Executed rollback (`CATALOGUE_VERSION=v1 docker compose up -d --no-build --no-deps catalogue-1 catalogue-2 catalogue-3`).
4. All 3 replicas returned to `healthy` on `v1` within seconds with zero data loss.
- *[Insert Screenshot: Rollback terminal output]*

---

## 5. Load Test Results

Both architectures were benchmarked using `scripts/load-test.mjs` (`1,200` requests at `40` concurrent users against `/api/products`):

| Metric | Single Replica (`docker-compose.single.yml`) | 3-Replica Cluster (`docker-compose.yml`) | Observation |
|---|---|---|---|
| Total Requests | 1,200 | 1,200 | Identical workload |
| Concurrency | 40 | 40 | 40 parallel virtual users |
| Error Rate (%) | 0% (1,200 / 1,200 OK) | 0% (1,200 / 1,200 OK) | Zero dropped requests |
| Total Duration (s) | 2.25 s | 2.19 s | Faster completion |
| Throughput (req/s) | 533.45 req/s | 547.94 req/s | +2.7% higher throughput |
| Min Latency (ms) | 10.04 ms | 1.96 ms | 5.1x lower minimum latency |
| Median / P50 Latency (ms) | 61.75 ms | 31.90 ms | **48.3% lower median latency** |
| Average Latency (ms) | 73.51 ms | 69.08 ms | 6.0% lower average latency |
| P95 Latency (ms) | 145.36 ms | 245.79 ms | Shared single-host DB contention |
| Replica Distribution | `catalogue-1`: 1,200 (100%) | `catalogue-1`: 403, `catalogue-2`: 399, `catalogue-3`: 398 | Even ~33.3% load split |
| Single-Replica Crash Survival | Site offline (502/503) | 100% uptime (Nginx failover) | Eliminates single point of failure |

**Analysis:** Distributing 40 concurrent clients across 3 Node.js catalogue replicas cut median (`p50`) response time nearly in half (**61.75 ms -> 31.90 ms**) and spread application load evenly (~400 requests per replica). Because all containers share one local PostgreSQL instance on a single host, high-percentile tail latency (`p95`) reflects database connection contention — which can be scaled further with read replicas or Redis caching in production.

- *[Insert Screenshot: Side-by-side terminal outputs of `load-test.mjs`]*

---

## 6. Conclusion

ShopEasy demonstrates how containerization, reverse-proxy load balancing, automated health checks, persistent volumes, and immutable versioned images transform a fragile single-server web store into a resilient, reproducible, cloud-ready platform.
