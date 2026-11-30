variable "name_prefix" {
  type = string
}

variable "app_origins" {
  description = "SPA origins (scheme+host[:port], no trailing slash), e.g. https://dxxxx.cloudfront.net and http://localhost:4200."
  type        = list(string)

  validation {
    condition     = length(var.app_origins) > 0 && alltrue([for o in var.app_origins : !endswith(o, "/")])
    error_message = "Provide at least one origin without a trailing slash."
  }
}

variable "callback_path" {
  description = "Matches the Angular route 'auth/callback'."
  type        = string
  default     = "/auth/callback"
}

variable "logout_path" {
  description = "Matches the Angular route 'signed-out' (postLogoutRedirectUri)."
  type        = string
  default     = "/signed-out"
}

variable "domain_prefix" {
  description = "Managed login domain prefix (globally unique per region). Null = <name_prefix>-<account id>."
  type        = string
  default     = null
}

variable "mfa_configuration" {
  description = "OFF | OPTIONAL | ON. Cognito cannot require MFA per group; OPTIONAL + officers enrolling is the starting point."
  type        = string
  default     = "OPTIONAL"
}

variable "deletion_protection" {
  type    = bool
  default = false # dev
}

variable "access_token_minutes" {
  description = "Max 15 per docs/security.md."
  type        = number
  default     = 15

  validation {
    condition     = var.access_token_minutes >= 5 && var.access_token_minutes <= 15
    error_message = "Access tokens live 5-15 minutes."
  }
}

variable "refresh_token_hours" {
  type    = number
  default = 24
}
