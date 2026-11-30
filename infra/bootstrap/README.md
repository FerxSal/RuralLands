# infra/bootstrap

Run once, by a human, with admin credentials. Creates:

- S3 bucket for Terraform state (versioned, encrypted, private, TLS-only; native locking, no DynamoDB)
- GitHub OIDC identity provider
- IAM roles for GitHub Actions: `terraform-plan` (PRs, read-only), `terraform-apply` (dev environment),
  `backend-deploy` (ECR + ECS), `frontend-deploy` (S3 SPA bucket + CloudFront invalidation)

## Use

```bash
aws login            # or AWS SSO; never put keys in files or git
cp terraform.tfvars.example terraform.tfvars   # set github_repository (gitignored)
terraform init
terraform plan
terraform apply
```

This stack uses **local state** (chicken-and-egg). After the first apply you may migrate it into the bucket:
add `backend "s3" { bucket = "<state_bucket output>", key = "bootstrap/terraform.tfstate", region = "us-east-1",
use_lockfile = true }` to `versions.tf` and run `terraform init -migrate-state`.

## After apply

1. In GitHub: create environment `dev` with required reviewers.
2. Store the `role_arns` outputs as environment variables (they are not secrets).
3. Workflows: `permissions: id-token: write`, then `aws-actions/configure-aws-credentials` with `role-to-assume`.

## Conventions the later stacks must follow

The deploy roles are scoped by name, so the app stacks must use: ECR repos `rurallands-dev-*`, ECS task/execution
roles `rurallands-dev-ecs-*`, SPA bucket `rurallands-dev-spa-<account-id>`. Tighten the CloudFront permission to the
distribution ARN once it exists.
