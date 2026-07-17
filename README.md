# 3-Tier Application on Kubernetes

React (presentation) → Node/Express (application) → PostgreSQL (data)

Built for a 3-node cluster: 1 master + 2 workers, deployed via `kubectl` from VS Code.

## Features

- Track items with name, category, location, quantity, and notes
- Auto-calculated stock status: in stock / low stock / out of stock (based on a per-item low-stock threshold, default 5)
- Search by name/notes, filter by category
- Quick +/- quantity controls (no need to re-open a form to adjust stock)
- Dashboard stats: total items, total units, low stock count, out of stock count

## Project Structure

```
3tier-app/
├── frontend/              # React app served by nginx
│   ├── src/App.js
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
│   ├── 01-secret.yaml
│   ├── 02-postgres-pvc.yaml
│   ├── 03-postgres-deployment.yaml
│   ├── 04-postgres-service.yaml
│   ├── 05-backend-deployment.yaml
│   ├── 06-backend-service.yaml
│   ├── 07-frontend-deployment.yaml
│   ├── 08-frontend-service.yaml
│   └── 09-ingress.yaml
├── docker-compose.yaml     # local testing without k8s
├── build-images.sh         # build + distribute images to nodes
└── deploy.sh                # apply all manifests to the cluster
```

## Step 0 — Recommended VS Code extensions

- **Kubernetes** (Microsoft) — view/manage cluster resources
- **Docker** (Microsoft)
- **YAML** (Red Hat) — validation for the k8s manifests

Make sure `kubectl` on your VS Code machine is pointed at the cluster (`kubectl config current-context`, `~/.kube/config` copied from the master).

## Step 1 — Test locally first (optional but recommended)

```bash
docker compose up --build
```
Visit http://localhost:3000. This confirms the app works before touching the cluster.

## Step 2 — Install nginx-ingress controller on the cluster (one-time)

```bash
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/controller-v1.11.2/deploy/static/provider/baremetal/deploy.yaml
kubectl get pods -n ingress-nginx --watch
```
Wait until the ingress-nginx-controller pod is `Running`. On bare-metal, its Service is typically `NodePort` by default — check with:
```bash
kubectl get svc -n ingress-nginx
```
Note the NodePort (e.g. `80:31234/TCP`) — you'll browse to `http://<any-node-ip>:31234`.

## Step 3 — Build images and get them onto all 3 nodes

Edit `build-images.sh` first: set `WORKER_HOSTS` to your actual worker SSH addresses, and run it from the master (or wherever you build) so the master also has the images locally:

```bash
./build-images.sh v1
```

This avoids needing a container registry. If you'd rather use Docker Hub/GHCR instead, push there and update the `image:` fields in `k8s/05-backend-deployment.yaml` and `k8s/07-frontend-deployment.yaml` to `yourrepo/backend:v1` etc., and remove the need for build-images.sh.

## Step 4 — Deploy

```bash
./deploy.sh
```
Or manually, in order:
```bash
kubectl apply -f k8s/
```

## Step 5 — Access the app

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
