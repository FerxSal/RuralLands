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
