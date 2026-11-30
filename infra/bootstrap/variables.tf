variable "aws_region" {
  description = "Single AWS region for all resources."
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Only 'dev' exists for now."
  type        = string
  default     = "dev"
}

variable "name_prefix" {
  description = "Prefix for resource names; the later stacks must use the same one."
  type        = string
  default     = "rurallands-dev"
}

variable "github_repository" {
  description = "GitHub repository allowed to assume the roles, as owner/name."
  type        = string

  validation {
    condition     = can(regex("^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$", var.github_repository))
    error_message = "Must look like owner/name."
  }
}

variable "github_branch" {
  description = "Branch whose workflows may deploy."
  type        = string
  default     = "main"
}

variable "github_environment" {
  description = "GitHub Actions environment used by deploy/apply jobs (add required reviewers there)."
  type        = string
  default     = "dev"
}
