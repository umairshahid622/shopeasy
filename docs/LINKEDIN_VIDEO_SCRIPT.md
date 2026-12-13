# ShopEasy — 90-Second LinkedIn Project Video Script

**Target Duration:** 1 minute 30 seconds  
**Recommended Recording Setup:** Split-screen or clean scene switches between **Browser (`http://localhost:8080` or Azure IP)** and **Terminal** (1080p, dark terminal font size 16pt+).

---

## Scene 1: The Hook & Architecture (0:00 – 0:18)
- **Visual:** Show the architecture diagram from `README.md`, then switch to `docker compose ps` showing 7 healthy containers (`nginx`, `catalogue-1`, `catalogue-2`, `catalogue-3`, `auth-service`, `order-service`, `postgres`).
- **Voiceover:**  
  "When a single-server e-commerce website gets hit by flash-sale traffic, one crash means lost orders and downtime. For our Virtual Systems and Services project, we built **ShopEasy** — a scalable, fault-tolerant microservices platform powered by Docker Compose, Nginx, Node.js, and PostgreSQL."

## Scene 2: Live Storefront & Load Balancing (0:18 – 0:38)
- **Visual:** Open ShopEasy Storefront -> click **Cluster & Failover Monitor** -> click **Send 18 Requests (Test Load Balancer)** so the live bar chart fills up evenly across `catalogue-1`, `catalogue-2`, and `catalogue-3`.
- **Voiceover:**  
  "We split the store into independent Authentication, Order, and Catalogue services. Three copies of the Catalogue service sit behind an Nginx load balancer. Watch as 18 live requests distribute evenly across all three replicas in real time."

## Scene 3: Fault Tolerance & Auto-Recovery (0:38 – 0:58)
- **Visual:** Run `./scripts/demo-failover.sh` in the terminal (or click **Simulate Replica Crash** in the UI). Highlight the crashed replica (`exit code 1`) followed by `12/12 HTTP 200 OK` and `health=healthy` (`RestartCount=1`) recovery.
- **Voiceover:**  
  "What happens if a container suddenly crashes? We kill `catalogue-1` right now — and Nginx immediately routes every customer request to `catalogue-2` and `catalogue-3` with zero failed requests, while Docker's health checks automatically restart the failed container."

## Scene 4: Bad Release & Instant Rollback (0:58 – 1:16)
- **Visual:** Run `./scripts/demo-rollback.sh`. Show `v2-broken` returning `HTTP 500`, then rolling back to `v1` and returning `HTTP 200 OK`.
- **Voiceover:**  
  "Updates are safe too. Using versioned Docker images, if a buggy `v2` release slips out and fails health checks, one command rolls every replica back to stable `v1` in seconds — with all orders safely preserved in a persistent PostgreSQL volume."

## Scene 5: Load Test & Azure Wrap-Up (1:16 – 1:30)
- **Visual:** Flash the `load-test.mjs` comparison table (Single Replica vs. 3-Replica Cluster) and the live Azure VM URL. End card with team names + GitHub repo link.
- **Voiceover:**  
  "We verified the gains under concurrent load and deployed the complete stack on a Microsoft Azure VM. Check out the full code, Docker Compose files, and architecture on GitHub!"
