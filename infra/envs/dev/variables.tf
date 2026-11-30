variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "name_prefix" {
  type    = string
  default = "rurallands-dev"
}

variable "oidc_issuer_uri" {
  description = "Cognito issuer, https://cognito-idp.us-east-1.amazonaws.com/<userPoolId>. Set once the Cognito stack exists."
  type        = string
  default     = ""
}
