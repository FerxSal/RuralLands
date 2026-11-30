variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "name_prefix" {
  type    = string
  default = "rurallands-dev"
}

variable "app_origins" {
  description = "SPA origins allowed for Cognito callbacks/logout. Add the CloudFront URL once it exists."
  type        = list(string)
  default     = ["http://localhost:4200"]
}

variable "alert_email" {
  description = "Receives alarm notifications (confirm the SNS subscription mail). Null = no subscription."
  type        = string
  default     = null
}
