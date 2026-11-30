output "address" {
  value = aws_db_instance.this.address
}

output "port" {
  value = aws_db_instance.this.port
}

output "db_name" {
  value = aws_db_instance.this.db_name
}

output "master_username" {
  value = aws_db_instance.this.username
}

output "master_secret_arn" {
  description = "Secrets Manager secret (username/password JSON). Grant the ECS execution role read access to this only."
  value       = aws_db_instance.this.master_user_secret[0].secret_arn
}

output "jdbc_url" {
  description = "Non-secret; inject as SPRING_DATASOURCE_URL."
  value       = "jdbc:postgresql://${aws_db_instance.this.address}:${aws_db_instance.this.port}/${aws_db_instance.this.db_name}?sslmode=require"
}

output "identifier" {
  description = "CloudWatch DBInstanceIdentifier dimension."
  value       = aws_db_instance.this.identifier
}
