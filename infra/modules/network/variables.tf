variable "name_prefix" {
  description = "Prefix for resource names, e.g. rurallands-dev."
  type        = string
}

variable "vpc_cidr" {
  type    = string
  default = "10.0.0.0/16"
}

variable "az_count" {
  description = "Number of AZs. 2 is the minimum for the ALB and the RDS subnet group."
  type        = number
  default     = 2

  validation {
    condition     = var.az_count >= 2 && var.az_count <= 3
    error_message = "Use 2 or 3 AZs."
  }
}

variable "single_nat_gateway" {
  description = "One shared NAT gateway (cheap, dev) vs one per AZ (HA)."
  type        = bool
  default     = true
}

variable "container_port" {
  description = "Port the Spring Boot container listens on."
  type        = number
  default     = 8080
}

variable "db_port" {
  type    = number
  default = 5432
}
