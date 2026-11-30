output "state_bucket" {
  description = "Use in the backend block of the other stacks."
  value       = aws_s3_bucket.tfstate.bucket
}

output "github_oidc_provider_arn" {
  value = aws_iam_openid_connect_provider.github.arn
}

output "role_arns" {
  description = "Put these in GitHub (environment variables), not in git."
  value = {
    terraform_plan  = aws_iam_role.terraform_plan.arn
    terraform_apply = aws_iam_role.terraform_apply.arn
    backend_deploy  = aws_iam_role.backend_deploy.arn
    frontend_deploy = aws_iam_role.frontend_deploy.arn
  }
}
