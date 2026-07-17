#!/bin/bash
# Builds backend and frontend images and makes them available to the cluster.
#
# Two common setups on a bare-metal/VM kubeadm cluster:
#   1) Push to a registry (Docker Hub, GHCR, private registry) and pull on all nodes.
#   2) Build locally + copy the image tar to each node and load it into containerd (no registry).
#
# This script supports mode 2 (no registry needed) via `ctr` or `docker load` over SSH.
# Edit WORKER_HOSTS below to match your actual worker node SSH targets.

set -e

IMAGE_TAG="${1:-latest}"
WORKER_HOSTS=("workernode1" "workernode2")   # <-- EDIT THIS to your actual worker SSH addresses

echo "==> Building backend:${IMAGE_TAG}"
docker build -t backend:${IMAGE_TAG} ./backend

echo "==> Building frontend:${IMAGE_TAG}"
docker build -t frontend:${IMAGE_TAG} ./frontend

echo "==> Saving images to tarballs"
docker save backend:${IMAGE_TAG} -o backend.tar
docker save frontend:${IMAGE_TAG} -o frontend.tar

for HOST in "${WORKER_HOSTS[@]}"; do
  echo "==> Copying images to $HOST"
  scp backend.tar frontend.tar "$HOST":/tmp/

  echo "==> Loading images into containerd on $HOST"
  # If your nodes use containerd (default with kubeadm):
  ssh "$HOST" "sudo ctr -n k8s.io images import /tmp/backend.tar && sudo ctr -n k8s.io images import /tmp/frontend.tar"
  # If your nodes use Docker as the runtime instead, use this line instead of the one above:
  # ssh "$HOST" "docker load -i /tmp/backend.tar && docker load -i /tmp/frontend.tar"
done

rm -f backend.tar frontend.tar
echo "==> Done. Images are available on master + all workers."
