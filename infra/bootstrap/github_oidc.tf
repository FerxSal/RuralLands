# GitHub Actions -> AWS federation. No long-lived keys: workflows exchange their OIDC token for short-lived credentials.
# Workflows need `permissions: id-token: write`.

locals {
  repo = var.github_repository

  # `sub` claims GitHub issues for the different workflow contexts.
  sub_pull_request = "repo:${local.repo}:pull_request"
  sub_environment  = "repo:${local.repo}:environment:${var.github_environment}"
  sub_branch       = "repo:${local.repo}:ref:refs/heads/${var.github_branch}"
}

resource "aws_iam_openid_connect_provider" "github" {
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

data "aws_iam_policy_document" "trust" {
  for_each = {
    terraform_plan  = [local.sub_pull_request, local.sub_branch]
    terraform_apply = [local.sub_environment]
    backend_deploy  = [local.sub_environment]
    frontend_deploy = [local.sub_environment]
  }

  statement {
    effect  = "Allow"
    actions = ["sts:AssumeRoleWithWebIdentity"]

    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.github.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = each.value
    }
  }
}

# --- Terraform plan (PRs): read-only + state access -------------------------------------------------------------
resource "aws_iam_role" "terraform_plan" {
  name                 = "${var.name_prefix}-gha-terraform-plan"
  assume_role_policy   = data.aws_iam_policy_document.trust["terraform_plan"].json
  max_session_duration = 3600
}

resource "aws_iam_role_policy_attachment" "terraform_plan_readonly" {
  role       = aws_iam_role.terraform_plan.name
  policy_arn = "arn:aws:iam::aws:policy/ReadOnlyAccess"
}

data "aws_iam_policy_document" "state_access" {
  statement {
    sid       = "ListState"
    actions   = ["s3:ListBucket"]
    resources = [aws_s3_bucket.tfstate.arn]
  }
  statement {
    sid       = "ReadWriteState"
    actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"] # PutObject/DeleteObject: the .tflock file
    resources = ["${aws_s3_bucket.tfstate.arn}/*"]
  }
}

resource "aws_iam_role_policy" "terraform_plan_state" {
  name   = "tfstate"
  role   = aws_iam_role.terraform_plan.id
  policy = data.aws_iam_policy_document.state_access.json
}

# --- Terraform apply (dev environment only): broad by necessity ------------------------------------------------
# Only assumable from the protected GitHub environment; add required reviewers on that environment.
resource "aws_iam_role" "terraform_apply" {
  name                 = "${var.name_prefix}-gha-terraform-apply"
  assume_role_policy   = data.aws_iam_policy_document.trust["terraform_apply"].json
  max_session_duration = 3600
}

resource "aws_iam_role_policy_attachment" "terraform_apply_admin" {
  role       = aws_iam_role.terraform_apply.name
  policy_arn = "arn:aws:iam::aws:policy/AdministratorAccess"
}

# --- Backend deploy: push image to ECR, roll the ECS service ---------------------------------------------------
data "aws_iam_policy_document" "backend_deploy" {
  statement {
    sid       = "EcrLogin"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"]
  }
  statement {
    sid = "EcrPush"
    actions = [
      "ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:CompleteLayerUpload",
      "ecr:GetDownloadUrlForLayer", "ecr:InitiateLayerUpload", "ecr:PutImage", "ecr:UploadLayerPart",
      "ecr:DescribeImages",
    ]
    resources = ["arn:aws:ecr:${var.aws_region}:${local.account_id}:repository/${var.name_prefix}-*"]
  }
  statement {
    sid       = "EcsDeploy"
    actions   = ["ecs:DescribeServices", "ecs:UpdateService", "ecs:RegisterTaskDefinition", "ecs:DescribeTaskDefinition"]
    resources = ["*"] # RegisterTaskDefinition/Describe* do not support resource-level restrictions
  }
  statement {
    sid       = "PassTaskRoles"
    actions   = ["iam:PassRole"]
    resources = ["arn:aws:iam::${local.account_id}:role/${var.name_prefix}-ecs-*"]
    condition {
      test     = "StringEquals"
      variable = "iam:PassedToService"
      values   = ["ecs-tasks.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "backend_deploy" {
  name                 = "${var.name_prefix}-gha-backend-deploy"
  assume_role_policy   = data.aws_iam_policy_document.trust["backend_deploy"].json
  max_session_duration = 3600
}

resource "aws_iam_role_policy" "backend_deploy" {
  name   = "backend-deploy"
  role   = aws_iam_role.backend_deploy.id
  policy = data.aws_iam_policy_document.backend_deploy.json
}

# --- Frontend deploy: sync SPA bucket, invalidate CloudFront ---------------------------------------------------
data "aws_iam_policy_document" "frontend_deploy" {
  statement {
    sid       = "SpaBucketList"
    actions   = ["s3:ListBucket"]
    resources = ["arn:aws:s3:::${var.name_prefix}-spa-${local.account_id}"]
  }
  statement {
    sid       = "SpaBucketWrite"
    actions   = ["s3:PutObject", "s3:DeleteObject", "s3:GetObject"]
    resources = ["arn:aws:s3:::${var.name_prefix}-spa-${local.account_id}/*"]
  }
  statement {
    sid       = "CloudFrontInvalidate"
    actions   = ["cloudfront:CreateInvalidation", "cloudfront:GetInvalidation", "cloudfront:ListDistributions"]
    resources = ["*"] # distribution ARN is not known until the hosting stack exists; tighten then
  }
}

resource "aws_iam_role" "frontend_deploy" {
  name                 = "${var.name_prefix}-gha-frontend-deploy"
  assume_role_policy   = data.aws_iam_policy_document.trust["frontend_deploy"].json
  max_session_duration = 3600
}

resource "aws_iam_role_policy" "frontend_deploy" {
  name   = "frontend-deploy"
  role   = aws_iam_role.frontend_deploy.id
  policy = data.aws_iam_policy_document.frontend_deploy.json
}
