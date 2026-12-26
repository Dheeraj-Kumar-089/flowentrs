# Flowent

Flowent is a browser-based cloud IDE that spins up isolated, per-user React + Vite environments on demand inside a Kubernetes cluster. Each sandbox runs as a dedicated pod pre-loaded with a starter template. Users interact with a VS Code-style UI that includes a live preview pane, a file explorer, an integrated terminal, and an AI chat panel powered by Gemini via LangChain/LangGraph.

## Tech Stack

![Node.js](https://img.shields.io/badge/Node.js-20-339933?logo=node.js&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Kubernetes](https://img.shields.io/badge/Kubernetes-1.28+-326CE5?logo=kubernetes&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-containers-2496ED?logo=docker&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-Atlas-47A248?logo=mongodb&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-cloud-DC382D?logo=redis&logoColor=white)
![RabbitMQ](https://img.shields.io/badge/RabbitMQ-CloudAMQP-FF6600?logo=rabbitmq&logoColor=white)
![Gemini](https://img.shields.io/badge/Gemini-3.6--flash-4285F4)
![LangChain and LangGraph](https://img.shields.io/badge/LangChain-LangGraph-1C3C3C?logo=langchain&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white)
![AWS](https://img.shields.io/badge/AWS-S3%20%7C%20EC2%20%7C%20ECR%20%7C%20CloudFront%20%7C%20API%20Gateway%20%7C%20Lambda-232F3E?logo=amazonaws&logoColor=white)
![Socket.IO](https://img.shields.io/badge/Socket.IO-terminal-010101?logo=socketdotio&logoColor=white)
![Prism.js](https://img.shields.io/badge/Prism.js-syntax_highlighting-5A45FF?logo=prism&logoColor=white)
![Google OAuth](https://img.shields.io/badge/Google-OAuth_2.0-4285F4?logo=google&logoColor=white)
![JWT](https://img.shields.io/badge/JWT-authentication-000000?logo=jsonwebtokens&logoColor=white)
![Groq](https://img.shields.io/badge/Groq-AI_fallback-F55036?logo=groq&logoColor=white)
![OpenRouter](https://img.shields.io/badge/OpenRouter-AI_fallback-6467F2?logo=openrouter&logoColor=white)
![NGINX](https://img.shields.io/badge/NGINX-Ingress-009639?logo=nginx&logoColor=white)
![Skaffold](https://img.shields.io/badge/build-skaffold-00ADD8)
![ISC License](https://img.shields.io/badge/license-ISC-blue)

The AI agent reads, creates, and updates files directly inside the running pod in real time, triggering Vite's HMR so changes appear instantly in the preview without a full reload.

> **CORE VALUE PROPOSITION**
>
> Spin up a production-quality React sandbox in one click, describe what you want to build in plain English, and watch the AI write and hot-reload the code while you observe it live in the same browser tab.

## The Problem & Solution

**The Problem:** Starting a frontend project usually means installing dependencies, configuring a development environment, and switching between an editor, terminal, browser, and AI chat.

**The Solution:** Flowent brings everything into one browser workspace. Each project runs in its own Kubernetes sandbox with a live preview, file explorer, terminal, and AI assistant that can read, edit, and validate code. Workspace files sync to S3 so projects can be reopened later.

## Target users

- Frontend developers who want a zero-setup coding environment
- Students & learners exploring React without local toolchain pain
- Educators running classes where each student needs a working sandbox in seconds

## Architecture

- **Frontend:** React, Vite, and Tailwind CSS. Provides the workspace UI, live preview, terminal, and AI chat.
- **Backend:** Node.js services handle Google sign-in, projects, sandbox creation, request routing, and AI orchestration through LangChain.
- **Sandbox:** Each pod runs a React/Vite app, a file and terminal agent, and an S3 sync agent sharing the same workspace.
- **Storage:** MongoDB stores users and project metadata, Redis tracks sandbox activity, and S3 stores workspace files.

```mermaid
flowchart TD
    UI["Browser: React frontend"] --> Ingress["NGINX ingress"]

    subgraph Backend["Backend: Kubernetes / k3s"]
        Ingress --> Auth["Auth service"]
        Ingress --> Manager["Sandbox manager"]
        Ingress --> AI["AI orchestration"]
        Ingress --> Router["Sandbox router"]

        Manager -->|Creates| Pod
        Router -->|Preview| App
        Router -->|Files and terminal| Agent
        AI -->|Read, edit, validate| Agent

        subgraph Pod["Sandbox pod: shared workspace"]
            App["React + Vite"]
            Agent["File and terminal agent"]
            Sync["S3 sync agent"]
        end
    end

    Auth --> Mongo[("MongoDB")]
    Manager --> Mongo
    Manager --> Redis[("Redis")]
    Router --> Redis
    Sync <-->|Save and restore| S3[("S3 workspace storage")]
    AI --> Models["Gemini / Groq / OpenRouter"]
    Auth --> Queue["RabbitMQ"]
    Queue -.-> Notify["Optional email notification service"]
```

The portfolio deployment serves the frontend through S3 and CloudFront, with the backend on EC2 running k3s. An API Gateway/Lambda wake endpoint can start the demo server when it is stopped. The notification service is included in the repository but is not enabled in this deployment.

## Setup & Deployment

### 1. Backend

1. Prepare a Kubernetes cluster, container registry, MongoDB, Redis, RabbitMQ, and an S3 workspace bucket.
2. Use [`k8s/secrets.yml.example`](k8s/secrets.yml.example) as a reference to configure database connections, Google OAuth, JWT, AI provider keys, and AWS credentials in Kubernetes Secrets.
3. Follow the [deployment guide](portfolio/README.md) to build images and deploy the services. Update the repository's domain, OAuth callback, ingress, image registry, and bucket settings for your own environment.

### 2. Frontend

With Node.js and npm installed:

```bash
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173`. The frontend requires a configured backend; its `/api` proxy points to `http://127.0.0.1:80` in `frontend/vite.config.js`. Auth and sandbox hostnames currently use `projectrs.me` and must match your environment.

## Directory Structure

- `frontend/`: Browser workspace and landing page.
- `auth/`: Google sign-in and JWT authentication.
- `ai-orchestration/`: AI agent, provider fallbacks, and code-editing tools.
- `sandbox/server/`: Project management and sandbox lifecycle.
- `sandbox/router/`: Preview and agent request routing.
- `sandbox/agent/`: File operations, build validation, and terminal access.
- `sandbox/template/`: React/Vite starter workspace.
- `sandbox/sync-agent/`: Workspace persistence in S3.
- `notification/`: RabbitMQ-based login email notifications.
- `k8s/`: Kubernetes manifests.
- `portfolio/`: Deployment scripts, server wake logic, and deployment guide.

## Security Notes

- Keep API keys, database credentials, and JWT secrets on the backend. Never include them in the frontend build or commit local secret files.
- Configure HTTPS, OAuth callbacks, and allowed origins for your own domain before deployment.
