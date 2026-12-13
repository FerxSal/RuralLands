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

locals {
  # Localhost for ng serve plus the deployed CloudFront URL.
  app_origins = concat(var.app_origins, [module.spa.url])

  # Amazon Nova Lite: on-demand in us-east-1, no inference profile needed. Must be enabled in Bedrock model access.
  bedrock_model_id = "amazon.nova-lite-v1:0"
}

module "spa" {
  source = "../../modules/spa-hosting"

  name_prefix       = var.name_prefix
  api_origin_domain = module.api.alb_dns_name
  force_destroy     = true # dev

  # Cognito token endpoints and the photo bucket (presigned URLs) must be reachable from the SPA.
  extra_connect_src = [
    "https://cognito-idp.${var.aws_region}.amazonaws.com",
    "https://*.auth.${var.aws_region}.amazoncognito.com",
    "https://*.s3.${var.aws_region}.amazonaws.com",
  ]
  extra_img_src = [
    "https://*.s3.${var.aws_region}.amazonaws.com",
    "https://tile.openstreetmap.org", # Leaflet tiles (must match environment.map.tileUrl); change with the tile provider
  ]
}

module "storage" {
  source = "../../modules/storage"

  name_prefix          = var.name_prefix
  cors_allowed_origins = local.app_origins
  force_destroy        = true # dev
}

module "cognito" {
  source = "../../modules/cognito"

  name_prefix = var.name_prefix
  app_origins = local.app_origins
}

module "api" {
  source = "../../modules/ecs-service"

  name_prefix           = var.name_prefix
  vpc_id                = module.network.vpc_id
  public_subnet_ids     = module.network.public_subnet_ids
  private_subnet_ids    = module.network.private_subnet_ids
  alb_security_group_id = module.network.alb_security_group_id
  app_security_group_id = module.network.app_security_group_id

  image_tag          = "6ad3f043af9a"
  bedrock_model_arns = ["arn:aws:bedrock:${var.aws_region}::foundation-model/${local.bedrock_model_id}"]
  desired_count      = 1 # dev
  photos_bucket_arn  = module.storage.bucket_arn
  # certificate_arn = null -> HTTP-only ALB until a custom domain + ACM cert exist

  environment = {
    SPRING_PROFILES_ACTIVE  = "dev"
    SPRING_DATASOURCE_URL   = module.database.jdbc_url
    OIDC_ISSUER_URI         = module.cognito.issuer_uri
    OIDC_ALLOWED_CLIENT_IDS = module.cognito.spa_client_id
    PHOTOS_BUCKET           = module.storage.bucket_name
    CORS_ALLOWED_ORIGINS    = join(",", local.app_origins)
    # AI review: Amazon Nova Lite through Bedrock (simple, low cost). Invoked in the task's own region.
    SPRING_AI_MODEL_CHAT = "bedrock-converse"
    AI_MODEL_NAME        = local.bedrock_model_id
  }

  # RDS-managed secret is JSON {"username":...,"password":...}; select keys with the :key:: suffix.
  secrets = {
    SPRING_DATASOURCE_USERNAME = "${module.database.master_secret_arn}:username::"
    SPRING_DATASOURCE_PASSWORD = "${module.database.master_secret_arn}:password::"
  }
  secret_arns = [module.database.master_secret_arn]
}

module "monitoring" {
  source = "../../modules/monitoring"

  name_prefix                = var.name_prefix
  alert_email                = var.alert_email
  alb_arn_suffix             = module.api.alb_arn_suffix
  target_group_arn_suffix    = module.api.target_group_arn_suffix
  ecs_cluster_name           = module.api.cluster_name
  ecs_service_name           = module.api.service_name
  db_instance_identifier     = module.database.identifier
  cloudfront_distribution_id = module.spa.distribution_id
  lambda_function_names      = [module.cognito.post_confirmation_function_name]
  bedrock_model_id           = local.bedrock_model_id
}
