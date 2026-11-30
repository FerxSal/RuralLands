variable "name_prefix" {
  type = string
}

variable "alert_email" {
  description = "Address subscribed to the alarm topic (AWS sends a confirmation mail). Null = topic only."
  type        = string
  default     = null
}

variable "alb_arn_suffix" {
  type = string
}

variable "target_group_arn_suffix" {
  type = string
}

variable "ecs_cluster_name" {
  type = string
}

variable "ecs_service_name" {
  type = string
}

variable "db_instance_identifier" {
  type = string
}

variable "cloudfront_distribution_id" {
  type = string
}

variable "lambda_function_names" {
  description = "Functions to alarm on errors."
  type        = list(string)
  default     = []
}

variable "bedrock_model_id" {
  description = "Model/inference-profile ID used for the Bedrock alarms. Null = no Bedrock alarms."
  type        = string
  default     = null
}

variable "db_free_storage_bytes_min" {
  type    = number
  default = 2147483648 # 2 GiB
}

variable "db_max_connections_alarm" {
  description = "db.t4g.micro allows ~80-100 connections; alarm below that."
  type        = number
  default     = 60
}

variable "api_p95_latency_seconds" {
  type    = number
  default = 3
}
