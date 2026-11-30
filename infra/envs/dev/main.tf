module "network" {
  source = "../../modules/network"

  name_prefix        = var.name_prefix
  az_count           = 2
  single_nat_gateway = true # dev: one NAT (~$32/mo + data); set false for per-AZ HA
}
