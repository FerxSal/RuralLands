variable "name_prefix" {
  type = string
}

variable "db_subnet_group_name" {
  type = string
}

variable "db_security_group_id" {
  type = string
}

variable "engine_major_version" {
  description = "PostgreSQL major version. RDS picks the default minor; minor upgrades are applied automatically."
  type        = string
  default     = "17"
}

variable "instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "allocated_storage_gb" {
  type    = number
  default = 20
}

variable "max_allocated_storage_gb" {
  description = "Storage autoscaling ceiling."
  type        = number
  default     = 100
}

variable "multi_az" {
  type    = bool
  default = false
}

variable "backup_retention_days" {
  type    = number
  default = 7
}

variable "deletion_protection" {
  type    = bool
  default = true
}

variable "skip_final_snapshot" {
  description = "Dev convenience; set false for anything holding real data."
  type        = bool
  default     = false
}

variable "db_name" {
  type    = string
  default = "rurallands"
}

variable "master_username" {
  type    = string
  default = "rurallands_admin"
}
