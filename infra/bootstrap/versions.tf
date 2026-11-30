terraform {
  required_version = ">= 1.10.0, < 2.0.0" # >= 1.10 for S3 native state locking (use_lockfile)

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.74.0"
    }
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project   = "rurallands"
      Env       = var.environment
      ManagedBy = "terraform"
      Stack     = "bootstrap"
    }
  }
}
