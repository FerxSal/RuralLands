variable "name_prefix" {
  type = string
}

variable "api_origin_domain" {
  description = "ALB DNS name. CloudFront forwards /api/* to it, so the SPA and API share one origin (no CORS)."
  type        = string
}

variable "api_origin_protocol" {
  description = "http-only until the ALB has an ACM certificate for a name CloudFront can validate; then https-only."
  type        = string
  default     = "http-only"

  validation {
    condition     = contains(["http-only", "https-only"], var.api_origin_protocol)
    error_message = "http-only or https-only."
  }
}

variable "force_destroy" {
  description = "Dev only."
  type        = bool
  default     = false
}

variable "price_class" {
  type    = string
  default = "PriceClass_100" # NA + EU edges, cheapest
}

variable "extra_connect_src" {
  description = "Additional CSP connect-src sources (the IdP token endpoints)."
  type        = list(string)
  default     = []
}

variable "extra_img_src" {
  description = "Additional CSP img-src sources (map tiles, photo bucket)."
  type        = list(string)
  default     = []
}
