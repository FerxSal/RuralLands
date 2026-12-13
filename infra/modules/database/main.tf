locals {
  family = "postgres${var.engine_major_version}"
}

# PostGIS and pgvector need no shared_preload_libraries on RDS; they are enabled per database by the app's Flyway
# migration (CREATE EXTENSION postgis; CREATE EXTENSION vector;) which requires rds_superuser, i.e. the master user.
resource "aws_db_parameter_group" "this" {
  name_prefix = "${var.name_prefix}-pg-"
  family      = local.family
  description = "RuralLands PostgreSQL parameters"

  parameter {
    name         = "rds.force_ssl"
    value        = "1"
    apply_method = "pending-reboot"
  }
  parameter {
    name  = "log_min_duration_statement"
    value = "1000" # log statements slower than 1s; never log parameters/personal data
  }

  lifecycle {
    create_before_destroy = true
  }
}

resource "aws_db_instance" "this" {
  identifier     = "${var.name_prefix}-postgres"
  engine         = "postgres"
  engine_version = var.engine_major_version
  instance_class = var.instance_class

  allocated_storage     = var.allocated_storage_gb
  max_allocated_storage = var.max_allocated_storage_gb
  storage_type          = "gp3"
  storage_encrypted     = true

  db_name  = var.db_name
  username = var.master_username
  # RDS generates the password and stores it in Secrets Manager; it never enters Terraform state or code.
  manage_master_user_password = true

  db_subnet_group_name   = var.db_subnet_group_name
  vpc_security_group_ids = [var.db_security_group_id]
  parameter_group_name   = aws_db_parameter_group.this.name
  publicly_accessible    = false
  multi_az               = var.multi_az

  backup_retention_period    = var.backup_retention_days
  backup_window              = "05:00-06:00"
  maintenance_window         = "sun:06:30-sun:07:30"
  auto_minor_version_upgrade = true
  copy_tags_to_snapshot      = true

  deletion_protection       = var.deletion_protection
  skip_final_snapshot       = var.skip_final_snapshot
  final_snapshot_identifier = var.skip_final_snapshot ? null : "${var.name_prefix}-postgres-final"

  performance_insights_enabled    = true
  enabled_cloudwatch_logs_exports = ["postgresql", "upgrade"]

  iam_database_authentication_enabled = false

  lifecycle {
    ignore_changes = [engine_version] # minor upgrades happen automatically
  }

  tags = { Name = "${var.name_prefix}-postgres" }
}
# --- RDS CloudWatch log retention ------------------------------------------------------------------------------

resource "aws_cloudwatch_log_group" "postgresql" {
  name              = "/aws/rds/instance/${aws_db_instance.this.identifier}/postgresql"
  retention_in_days = 30

  tags = {
    Name = "${var.name_prefix}-postgresql-logs"
  }
}

resource "aws_cloudwatch_log_group" "upgrade" {
  name              = "/aws/rds/instance/${aws_db_instance.this.identifier}/upgrade"
  retention_in_days = 30

  tags = {
    Name = "${var.name_prefix}-postgresql-upgrade-logs"
  }
}
