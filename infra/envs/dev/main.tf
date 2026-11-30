module "network" {
  source = "../../modules/network"

  name_prefix        = var.name_prefix
  az_count           = 2
  single_nat_gateway = true # dev: one NAT (~$32/mo + data); set false for per-AZ HA
}

module "database" {
  source = "../../modules/database"

  name_prefix          = var.name_prefix
  db_subnet_group_name = module.network.db_subnet_group_name
  db_security_group_id = module.network.db_security_group_id

  instance_class      = "db.t4g.micro"
  multi_az            = false
  deletion_protection = false # dev: allow destroy
  skip_final_snapshot = true
}
