variable "name_prefix" {
  type = string
}

variable "vpc_id" {
  type = string
}

variable "public_subnet_ids" {
  type = list(string)
}

variable "private_subnet_ids" {
  type = list(string)
}

variable "alb_security_group_id" {
  type = string
}

variable "app_security_group_id" {
  type = string
}

variable "container_port" {
  type    = number
  default = 8080
}

variable "image_tag" {
  description = "Initial image tag. CI registers newer task definitions; Terraform ignores that drift."
  type        = string
  default     = "latest"
}

variable "cpu" {
  type    = number
  default = 512
}

variable "memory" {
  type    = number
  default = 1024
}

variable "desired_count" {
  type    = number
  default = 1
}

variable "health_check_path" {
  type    = string
  default = "/actuator/health"
}

variable "certificate_arn" {
  description = "ACM certificate for the ALB HTTPS listener. Null = plain HTTP listener on 80 (dev, no custom domain)."
  type        = string
  default     = null
}

variable "log_retention_days" {
  type    = number
  default = 30
}

variable "environment" {
  description = "Non-secret container environment variables (datasource URL, OIDC issuer, bucket names, model id...)."
  type        = map(string)
  default     = {}
}

variable "secrets" {
  description = "Container secrets: env var name => Secrets Manager ARN (optionally with :json-key::)."
  type        = map(string)
  default     = {}
}

variable "secret_arns" {
  description = "Secrets Manager secret ARNs (without json-key suffix) the execution role may read."
  type        = list(string)
  default     = []
}

variable "photos_bucket_arn" {
  description = "Photos bucket the task may read/write. Null until the storage stack exists."
  type        = string
  default     = null
}

variable "bedrock_model_arns" {
  description = "Foundation model / inference profile ARNs the task may invoke."
  type        = list(string)
  default     = ["*"]
}
