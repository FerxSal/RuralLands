output "vpc_id" {
  value = module.network.vpc_id
}

output "public_subnet_ids" {
  value = module.network.public_subnet_ids
}

output "private_subnet_ids" {
  value = module.network.private_subnet_ids
}

output "db_subnet_group_name" {
  value = module.network.db_subnet_group_name
}

output "security_group_ids" {
  value = {
    alb = module.network.alb_security_group_id
    app = module.network.app_security_group_id
    db  = module.network.db_security_group_id
  }
}

output "database" {
  value = {
    address           = module.database.address
    port              = module.database.port
    db_name           = module.database.db_name
    master_secret_arn = module.database.master_secret_arn
    jdbc_url          = module.database.jdbc_url
  }
}

output "api" {
  value = {
    ecr_repository_url = module.api.ecr_repository_url
    cluster_name       = module.api.cluster_name
    service_name       = module.api.service_name
    alb_dns_name       = module.api.alb_dns_name
    log_group_name     = module.api.log_group_name
  }
}

output "cognito" {
  value = {
    user_pool_id      = module.cognito.user_pool_id
    issuer_uri        = module.cognito.issuer_uri
    spa_client_id     = module.cognito.spa_client_id
    managed_login_url = module.cognito.managed_login_url
  }
}

output "photos_bucket" {
  value = module.storage.bucket_name
}

output "spa" {
  value = {
    url             = module.spa.url
    bucket_name     = module.spa.bucket_name
    distribution_id = module.spa.distribution_id
  }
}

output "alarms" {
  value = {
    sns_topic_arn = module.monitoring.sns_topic_arn
    alarm_names   = module.monitoring.alarm_names
  }
}
