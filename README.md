# ShopEasy: A Scalable, Fault-Tolerant Dockerized E-Commerce Platform

**Course:** Virtual Systems and Services (BSIT-8 | Fall 2026)  
**Team:** Maryam Amjad (`01-135212-039`) & Hina Khursheed (`01-135212-032`)

ShopEasy splits an e-commerce store into independent Dockerized microservices (**Catalogue**, **Authentication**, and **Order Processing**) behind an **Nginx load balancer** backed by a persistent **PostgreSQL** volume. It supports horizontal scaling, zero-downtime failover, automatic container recovery via Docker health checks, and instant versioned image rollbacks (`v1` / `v2` / `v2-broken`).

---

## System Architecture

```mermaid
flowchart LR
    Client["Browser / Load Tester"] -->|"HTTP :8080"| Nginx["Nginx Reverse Proxy & Load Balancer"]

    Nginx -->|"/ (Static UI)"| UI["ShopEasy Storefront & Monitor"]
    Nginx -->|"/api/products (Round-Robin + Failover)"| Cat1["catalogue-1 :3001"]
    Nginx -->|"/api/products"| Cat2["catalogue-2 :3001"]
    Nginx -->|"/api/products"| Cat3["catalogue-3 :3001"]
    Nginx -->|"/api/auth"| Auth["auth-service :3002"]
    Nginx -->|"/api/orders"| Orders["order-service :3003"]

    Cat1 --> PG[("PostgreSQL 16")]
    Cat2 --> PG
    Cat3 --> PG
    Auth --> PG
    Orders --> PG
    PG --- Vol[("Docker Persistent Volume: shopeasy_pgdata")]
```

---

## Quick Start (Cloud — GitHub Codespaces, 100% Free)

Launch the entire 7-container Docker Compose cluster on a free GitHub-hosted Ubuntu VM with one click:

1. Open this repository on GitHub -> click **Code** -> **Codespaces** -> **Create codespace on main**.
2. The `.devcontainer/devcontainer.json` automatically starts Docker, builds `v1` / `v2` / `v2-broken`, launches all 7 containers, and exposes port **`8080`** as a public HTTPS URL (`https://<codespace>-8080.app.github.dev`).

---

## Quick Start (Local)

### Prerequisites
- Docker Desktop (or Docker Engine + Docker Compose v2)
- Node.js 20+ (only needed locally for `scripts/load-test.mjs`)

### 1. Build Versioned Docker Images (`v1`, `v2`, `v2-broken`)
```bash
./scripts/build-versions.sh
```

### 2. Start the Multi-Container Stack
```bash
docker compose up -d
docker compose ps
```

Open the live storefront and cluster monitor in your browser:
- **URL:** `http://localhost:8080`
- **Demo Account:** `demo@shopeasy.local` / `Password123!`

---

## Live Demonstrations (Deliverables)

### 1. Load Balancing Across Catalogue Replicas
```bash
./scripts/demo-load-balancing.sh
```
Or open the **Cluster & Failover Monitor** tab in the browser and click **Send 18 Requests (Test Load Balancer)**.

### 2. Container Failure & Automatic Recovery (Zero Downtime)
```bash
./scripts/demo-failover.sh
```
This script kills `shopeasy-catalogue-1`, immediately proves HTTP 200 continuity via Nginx failover to `catalogue-2` and `catalogue-3`, and waits for Docker's restart policy + `HEALTHCHECK` to bring `catalogue-1` back online.

### 3. Bad Update Deployment & Instant Rollback (`v2-broken` -> `v1`)
```bash
./scripts/demo-rollback.sh
```
To test a **healthy** feature upgrade (`v2` adds a 10% Flash Sale across the catalogue):
```bash
CATALOGUE_VERSION=v2 docker compose up -d --no-build --no-deps catalogue-1 catalogue-2 catalogue-3
```
Roll back to `v1` at any time:
```bash
CATALOGUE_VERSION=v1 docker compose up -d --no-build --no-deps catalogue-1 catalogue-2 catalogue-3
```

### 4. Load Testing (Single Replica vs. 3-Replica Cluster)
Test the **3-replica load-balanced cluster**:
```bash
node scripts/load-test.mjs --url http://localhost:8080/api/products --requests 600 --concurrency 30 --label cluster-3-replicas
```

Compare against the **single-replica baseline**:
```bash
docker compose down
docker compose -f docker-compose.single.yml up -d
node scripts/load-test.mjs --url http://localhost:8080/api/products --requests 600 --concurrency 30 --label single-replica
docker compose -f docker-compose.single.yml down
docker compose up -d
```

### 5. Verify PostgreSQL Persistence Across Restarts
1. Place an order in the UI (or via `POST /api/orders`).
2. Restart the entire stack (`docker compose down && docker compose up -d` — do **not** pass `-v`).
3. Refresh **My Orders** — all users, products, updated stock levels, and orders remain intact via `shopeasy_pgdata`.

---

## Project Structure

```text
shopeasy/
├── docker-compose.yml            # Full 3-replica fault-tolerant stack
├── docker-compose.single.yml     # Single-replica baseline for benchmarking
├── db/init.sql                   # PostgreSQL tables & seeded products
├── nginx/
│   ├── Dockerfile
│   ├── nginx.conf                # 3-replica upstream load balancer + failover
│   ├── nginx.single.conf         # Single-replica baseline config
│   └── public/                   # Storefront & Live Cluster Monitor UI
├── services/
│   ├── catalogue-service/        # Product catalogue API (replicated x3)
│   ├── auth-service/             # User registration, login & JWT auth
│   └── order-service/            # Transactional order placement & history
├── scripts/
│   ├── build-versions.sh         # Builds v1, v2, and v2-broken Docker images
│   ├── demo-load-balancing.sh    # Round-robin verification script
│   ├── demo-failover.sh          # Crash & auto-recovery demo
│   ├── demo-rollback.sh          # Bad release & instant rollback demo
│   └── load-test.mjs             # Concurrent HTTP load test & JSON reporter
└── docs/
    ├── PROJECT_REPORT.md         # Full academic report template
    ├── AZURE_DEPLOYMENT.md       # Microsoft Azure VM deployment guide
    └── LINKEDIN_VIDEO_SCRIPT.md  # 90-second LinkedIn demo video script
```

---

## Documentation
- [Project Report Template](docs/PROJECT_REPORT.md)
- [Microsoft Azure VM Deployment Guide](docs/AZURE_DEPLOYMENT.md)
- [LinkedIn Project Video Script](docs/LINKEDIN_VIDEO_SCRIPT.md)
