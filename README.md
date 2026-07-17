# Team Inventory Tracker — 3-Tier App on Kubernetes

A team inventory/stock tracker built to explore real distributed-systems
concerns: high availability, self-healing on node failure, storage
replication, and ingress routing — not just "deploy a CRUD app."

**Stack:** React → Node/Express → PostgreSQL, containerized and deployed to
a self-managed 3-node Kubernetes cluster (1 control-plane + 2 workers) with
`nginx-ingress` and `Longhorn` distributed storage.

## Screenshots

<!--
Add 2-3 screenshots here before pushing to GitHub. Suggested shots:
  1. The dashboard (stat cards + item list)
  2. Adding an item / the form
  3. `kubectl get pods -o wide` showing pods spread across worker nodes
      (nice touch: shows this is a real cluster, not just a local demo)

![Dashboard](docs/screenshot-dashboard.png)
![Cluster pods](docs/screenshot-pods.png)
-->

## What this project demonstrates

- Multi-tier app decomposition (presentation / application / data) as
  separate Deployments, Services, and container images
- Ingress-based routing (path-based: `/api/*` → backend, `/` → frontend)
- Persistent storage for a stateful workload (Postgres) using a
  `ReadWriteOnce` PVC, backed by Longhorn with cross-node replication
- Pod anti-affinity to spread stateless replicas across worker nodes
- Liveness/readiness probes on every tier for self-healing
- Recovering from a real node failure — diagnosed and fixed a stuck
  `Multi-Attach` volume conflict and a `Pending` StorageClass reference
  during an actual worker-node outage (see `k8s/postgres-ha/MIGRATION.md`
  for the path toward full Postgres HA via Patroni)
- Kubernetes Secrets for credential management, kept out of version control

## Features (application-level)

- Track items with name, category, location, quantity, and notes
- Auto-calculated stock status: in stock / low stock / out of stock (based on a per-item low-stock threshold, default 5)
- Search by name/notes, filter by category
- Quick +/- quantity controls (no need to re-open a form to adjust stock)
- Dashboard stats: total items, total units, low stock count, out of stock count

## Problems I solved

Real issues hit and fixed while running this on an actual 3-node cluster,
not a tutorial environment:

**1. Ingress returning the wrong 404**
Requests to `/api/items` reached the frontend's static file server instead
of the backend, because the app was first accessed directly through a pod
port rather than through the ingress controller. Fixed by routing all
traffic through the `nginx-ingress` NodePort and defining explicit
path-based rules (`/api/*` → backend, `/` → frontend).

**2. Ingress path rewrite silently breaking the API**
After fixing the routing above, `/api/items` still 404'd — but the response
now came from Express itself (`X-Powered-By: Express`), not from nginx's
default backend. The `rewrite-target` annotation combined with a regex
capture group was stripping `/api` before forwarding the request, but the
Express routes were defined as `/api/items`. Diagnosed by comparing the
`Content-Type` and response body of the 404 to tell "ingress-level 404" apart
from "app-level 404." Fixed by switching to plain `Prefix` matching with no
rewrite, so the full path reaches Express unchanged.

**3. Stuck PVC after a real worker node failure**
Killed a worker node to test resilience. Postgres's `ReadWriteOnce` PVC
became unrecoverable because the volume was still logically attached to the
dead node — Kubernetes wouldn't reattach it elsewhere until it was sure the
old node had released it. Diagnosed via `kubectl describe pvc` and
`FailedAttachVolume` / `Multi-Attach` events. Solved by moving Postgres's
storage onto Longhorn with `numberOfReplicas: 2`, so the data has a live
copy on a second node and can fail over instead of waiting on a dead one.

**4. StorageClass referenced before it existed**
A PVC referenced a custom Longhorn StorageClass that had only been written
locally and never actually applied to the cluster (`storageclass.storage.k8s.io
"longhorn-ha" not found`). A reminder that "the file exists on disk" and "the
file was applied to the cluster" are different facts — worth checking both
when a resource silently sits `Pending`.

**5. Accidentally scaling a stateful workload like a stateless one**
Bumped Postgres's `replicas` from 1 to 2 the same way frontend/backend
replicas are safely scaled — and hit an immediate `Multi-Attach` conflict,
since two Postgres pods can't share one disk without corrupting data.
This is the actual reason real Postgres HA needs per-replica storage and
database-level replication (e.g. Patroni), not just a replica count bump —
documented as a follow-up path in `k8s/postgres-ha/`.

## Project Structure

```
3tier-app/
├── frontend/              # React app served by nginx
│   ├── src/App.js
│   ├── src/App.css
│   ├── src/index.js
│   ├── public/index.html
│   ├── Dockerfile
│   └── nginx.conf
├── backend/                # Express REST API
│   ├── src/server.js
│   ├── src/db.js
│   ├── Dockerfile
│   └── package.json
├── k8s/                    # Kubernetes manifests, applied in numeric order
│   ├── 00-namespace.yaml
│   ├── 01-secret.example.yaml   # copy to 01-secret.yaml, fill in real values
│   ├── 01b-longhorn-storageclass.yaml
│   ├── 02-postgres-pvc.yaml
│   ├── 03-postgres-deployment.yaml
│   ├── 04-postgres-service.yaml
│   ├── 05-backend-deployment.yaml
│   ├── 06-backend-service.yaml
│   ├── 07-frontend-deployment.yaml
│   ├── 08-frontend-service.yaml
│   ├── 09-ingress.yaml
│   └── postgres-ha/              # optional: Patroni-based Postgres HA path
│       ├── postgres-ha-values.example.yaml
│       └── MIGRATION.md
├── docker-compose.yaml     # local testing without k8s
├── build-images.sh         # build + distribute images to nodes
└── deploy.sh                # apply all manifests to the cluster
```

## Step 0 — Set up local secrets (required, one-time)

```bash
cp k8s/01-secret.example.yaml k8s/01-secret.yaml
```

Edit `k8s/01-secret.yaml` and replace `CHANGE_ME` with real credentials.
This file is gitignored — it will never be committed.

## Step 1 — Recommended VS Code extensions

- **Kubernetes** (Microsoft) — view/manage cluster resources
- **Docker** (Microsoft)
- **YAML** (Red Hat) — validation for the k8s manifests

Make sure `kubectl` on your VS Code machine is pointed at the cluster (`kubectl config current-context`, `~/.kube/config` copied from the master).

## Step 2 — Test locally first (optional but recommended)

```bash
docker compose up --build
```
Visit http://localhost:3000. This confirms the app works before touching the cluster.

## Step 3 — Install nginx-ingress controller on the cluster (one-time)

```bash
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/controller-v1.11.2/deploy/static/provider/baremetal/deploy.yaml
kubectl get pods -n ingress-nginx --watch
```
Wait until the ingress-nginx-controller pod is `Running`. On bare-metal, its Service is typically `NodePort` by default — check with:
```bash
kubectl get svc -n ingress-nginx
```
Note the NodePort (e.g. `80:31234/TCP`) — you'll browse to `http://<any-node-ip>:31234`.

## Step 4 — Build images and get them onto all 3 nodes

Edit `build-images.sh` first: set `WORKER_HOSTS` to your actual worker SSH addresses, and run it from the master (or wherever you build) so the master also has the images locally:

```bash
./build-images.sh v1
```

This avoids needing a container registry. If you'd rather use Docker Hub/GHCR instead, push there and update the `image:` fields in `k8s/05-backend-deployment.yaml` and `k8s/07-frontend-deployment.yaml` to `yourrepo/backend:v1` etc., and remove the need for build-images.sh.

## Step 5 — Deploy

```bash
./deploy.sh
```
Or manually, in order:
```bash
kubectl apply -f k8s/
```

## Step 6 — Access the app

Add to your local machine's hosts file (`/etc/hosts` or `C:\Windows\System32\drivers\etc\hosts`):
```
<any-node-ip>  app.local
```
Then browse to `http://app.local:<nodeport-from-step-2>`.

Alternatively, for quick testing without ingress DNS setup:
```bash
kubectl port-forward -n three-tier-app svc/frontend-service 3000:80
```
and visit http://localhost:3000 (API calls will fail here since ingress routing for `/api` won't apply — use this only to sanity-check the frontend loads).

## Verifying everything is healthy

```bash
kubectl get all -n three-tier-app
kubectl get pods -n three-tier-app -o wide     # confirm pods spread across both workers
kubectl logs -n three-tier-app deployment/backend
kubectl describe ingress app-ingress -n three-tier-app
```

## Updating the app

After code changes:
```bash
./build-images.sh v2
# then update image tag in k8s/05-backend-deployment.yaml / 07-frontend-deployment.yaml to v2
kubectl apply -f k8s/05-backend-deployment.yaml
kubectl apply -f k8s/07-frontend-deployment.yaml
```

## Notes on the manifests

- **Secrets**: `k8s/01-secret.yaml` has plaintext credentials for simplicity — change them, and consider `kubectl create secret generic` from the CLI instead of committing real passwords.
- **Postgres**: single replica with a PVC. This is fine for dev/learning; for production HA you'd want a Postgres operator (e.g. Zalando/CloudNativePG) with replication.
- **Pod anti-affinity**: backend and frontend deployments prefer spreading pods across your 2 worker nodes.
- **Probes**: all three tiers have liveness/readiness probes so Kubernetes can detect and restart unhealthy pods automatically.
