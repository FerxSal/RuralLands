variable "name_prefix" {
  type = string
}

variable "cors_allowed_origins" {
  description = "SPA origins that may PUT/GET directly with presigned URLs."
  type        = list(string)
}

variable "force_destroy" {
  description = "Allow terraform destroy to delete a non-empty bucket. Dev only."
  type        = bool
  default     = false
}

variable "noncurrent_version_days" {
  description = "Days to keep overwritten/deleted object versions."
  type        = number
  default     = 30
}
