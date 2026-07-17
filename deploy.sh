#!/bin/bash
# Applies all Kubernetes manifests in order and waits for rollout.
set -e

echo "==> Applying manifests"
kubectl apply -f k8s/00-namespace.yaml
kubectl apply -f k8s/01-secret.yaml
kubectl apply -f k8s/02-postgres-pvc.yaml
kubectl apply -f k8s/03-postgres-deployment.yaml
kubectl apply -f k8s/04-postgres-service.yaml
kubectl apply -f k8s/05-backend-deployment.yaml
kubectl apply -f k8s/06-backend-service.yaml
kubectl apply -f k8s/07-frontend-deployment.yaml
kubectl apply -f k8s/08-frontend-service.yaml
kubectl apply -f k8s/09-ingress.yaml

echo "==> Waiting for rollouts"
kubectl rollout status deployment/postgres -n three-tier-app
kubectl rollout status deployment/backend -n three-tier-app
kubectl rollout status deployment/frontend -n three-tier-app

echo "==> Done. Check status with: kubectl get all -n three-tier-app"
