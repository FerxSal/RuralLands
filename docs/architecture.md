# Deployment architecture (AWS)

Target: AWS, **one region (`us-east-1`) and one environment (`dev`) only**. The region is a single Terraform
variable (`aws_region`, default `us-east-1`), so every regional resource lands in the same place. Prod and
multi-region/DR are out of scope until there is a real requirement.

## 1. Components

| Concern | Service | Notes |
|---|---|---|
| Angular SPA | S3 (private) + CloudFront | Origin Access Control; SPA fallback (403/404 → `/index.html`) |
| Spring Boot API | Docker image on ECS Fargate | Stateless, horizontally scalable, 1 task in dev (desired count is a variable) |
| API routing | Application Load Balancer | HTTPS listener; targets = Fargate tasks; health check `/actuator/health` |
| Database | RDS PostgreSQL | PostGIS and pgvector extensions; single-AZ instance in dev (small class); private subnets |
| Authentication | Cognito (OIDC, auth code + PKCE) | Config in [security.md](security.md) §2.8 |
| Photos / documents | S3 (private) | Presigned URLs; SSE; block public access; versioning |
| Container registry | ECR | Immutable tags (git SHA), scan on push, lifecycle policy |
| Secrets | Secrets Manager | Injected into tasks via the ECS `secrets` field, never in images or git |
| Logs / monitoring | CloudWatch | Log groups per service, alarms on 5xx, latency, task count, RDS CPU/storage |
| DNS (optional) | Route 53 | Custom domain; without it use the CloudFront and ALB default names |
| TLS | ACM | See region exception below |
| AI models | Bedrock (same region) | Via the provider interface; task role gets `bedrock:InvokeModel` only |
| IaC | Terraform | Remote state in S3 with locking |
| CI/CD | GitHub Actions | AWS auth through IAM OIDC federation, no long-lived keys |

## 2. Topology

```
                     Route 53 (optional)
                           │
        ┌──────────────────┴──────────────────┐
        ▼                                     ▼
   CloudFront ── OAC ──▶ S3 (SPA)        ALB (HTTPS, ACM cert)
   (app.example.com)                     (api.example.com)
                                               │   public subnets
 ─────────────────────────────────────────────┼──────────────────
                                               ▼   private subnets
                                      ECS Fargate (Spring Boot)
                                       │      │       │       │
                                       ▼      ▼       ▼       ▼
                                      RDS   S3      Secrets  Bedrock
                                  (PostGIS, photos  Manager
                                   pgvector)
   Browser ◀──▶ Cognito (managed login, OIDC); API validates JWTs against the user-pool JWKS
```

- The SPA calls the API **directly at the ALB's own hostname** (`api.…`) with a bearer token. CORS allows only the
  CloudFront origin. (Alternative: add the ALB as a second CloudFront origin under `/api/*` to get one origin and no
  CORS; decide when the domain is set up.)
- **One VPC, 2 AZs.** Public subnets: ALB (and NAT). Private subnets: Fargate and RDS. RDS accepts traffic only from
  the task security group; the ALB only from CloudFront/internet on 443; tasks only from the ALB.
- Fargate reaches S3 through a gateway endpoint (free). Bedrock, Secrets Manager, ECR and CloudWatch Logs go through
  NAT initially; add interface endpoints if NAT cost or isolation matters.

## 3. Single-region notes

- Region is `us-east-1`, which is also where CloudFront requires its ACM certificate, so **no second provider alias
  is needed**. If the region ever changes, add an `aws.us_east_1` alias just for that certificate.
- Verify the chosen Bedrock model is enabled/available for the account in `us-east-1`.
- Later multi-region would mean: ECR replication, RDS cross-region replica, S3 CRR, and a second stack from the same
  Terraform modules. Nothing here prevents it.

## 4. Configuration and secrets

| Item | Where |
|---|---|
| DB credentials | Secrets Manager (RDS-managed master secret or app user secret) |
| `OIDC_ISSUER_URI`, allowed client IDs | Task environment (not secret), from Terraform outputs |
| Bucket names, Bedrock model ID | Task environment |
| Any third-party API keys | Secrets Manager |

Task **execution role**: pull from ECR, write logs, read the specific secrets. Task **role** (app permissions): its
photo bucket prefix, Bedrock invoke, nothing else. Least privilege, one role per service.

## 5. CI/CD (GitHub Actions + IAM OIDC)

1. Terraform creates the GitHub OIDC identity provider and two roles whose trust policy pins `sub` to this repo and
   branch/environment (e.g. `repo:<owner>/RuralLands:ref:refs/heads/main`) and `aud` to `sts.amazonaws.com`.
2. **Backend:** `./mvnw verify` → build image → push to ECR (tag = git SHA) → register new task definition →
   update the ECS service (rolling, deployment circuit breaker with rollback on).
3. **Frontend:** `npm ci && npm test && npm run build` → `s3 sync` to the SPA bucket → CloudFront invalidation of
   `/index.html` (hashed assets are cached long-term).
4. **Infrastructure:** `terraform plan` on PRs; `apply` on main behind a protected `dev` GitHub environment.
5. Workflows use `permissions: id-token: write`; the build role can push to ECR and update the service, the
   frontend role can write to the SPA bucket and invalidate, the Terraform role is the only broad one.

### 5.1 Workflows (`.github/workflows/`)

| Workflow | Trigger | AWS role |
|---|---|---|
| `ci.yml` | every PR and push to main | none |
| `terraform-plan.yml` | PR touching `infra/` | `terraform-plan` (read-only) |
| `terraform-apply.yml` | push to main touching `infra/` | `terraform-apply`, `dev` environment |
| `deploy-backend.yml` | push to main touching backend | `backend-deploy`, `dev` environment |
| `deploy-frontend.yml` | push to main touching `frontend/` | `frontend-deploy`, `dev` environment |

Repository **variables** (not secrets; none of these are sensitive): `AWS_ROLE_TERRAFORM_PLAN`, `AWS_ROLE_TERRAFORM_APPLY`,
`AWS_ROLE_BACKEND_DEPLOY`, `AWS_ROLE_FRONTEND_DEPLOY` (bootstrap `role_arns` output), `TF_STATE_BUCKET`
(bootstrap `state_bucket`), `SPA_BUCKET`, `CLOUDFRONT_DISTRIBUTION_ID` (dev `spa` output), `OIDC_AUTHORITY`,
`OIDC_CLIENT_ID` (dev `cognito` output). Create the GitHub environment `dev` with required reviewers.

## 6. Observability

- Structured JSON logs with correlation IDs to CloudWatch Logs; **no personal data and no full prompts in prod**
  (see CLAUDE.md). Retention set explicitly (e.g. 30 days).
- Alarms: ALB 5xx and target latency, unhealthy hosts, ECS running tasks below desired, RDS CPU/free storage/
  connections, Bedrock throttling/errors. Notify via SNS.

## 7. Terraform layout (planned)

```
infra/
  bootstrap/         # state bucket + lock, GitHub OIDC provider and roles
  modules/           # network, database, ecs-service, spa-hosting, cognito, storage
  envs/dev/          # only environment for now
```

State in S3 with native locking; state key per environment. Providers pinned (check current stable versions before
adding, per CLAUDE.md).

## 8. Decisions made / still open

- Decided: region `us-east-1`; `dev` environment only; single-AZ RDS and one Fargate task for cost.
- Open: custom domain now or later (Route 53 + ACM are optional; default CloudFront/ALB names work).
- Open: SPA calls the ALB hostname directly vs. CloudFront fronting `/api/*` (§2). Without a custom domain, the
  CloudFront `/api/*` option is simpler (one origin, no CORS, and the ALB still needs its own cert only if you
  want HTTPS to the origin).
