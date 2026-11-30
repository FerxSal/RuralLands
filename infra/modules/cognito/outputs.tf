output "user_pool_id" {
  value = aws_cognito_user_pool.this.id
}

output "user_pool_arn" {
  value = aws_cognito_user_pool.this.arn
}

output "issuer_uri" {
  description = "Backend OIDC_ISSUER_URI and the SPA authority."
  value       = "https://cognito-idp.${data.aws_region.current.region}.amazonaws.com/${aws_cognito_user_pool.this.id}"
}

output "spa_client_id" {
  description = "Backend OIDC_ALLOWED_CLIENT_IDS and the SPA clientId. An identifier, not a secret."
  value       = aws_cognito_user_pool_client.spa.id
}

output "managed_login_url" {
  value = "https://${aws_cognito_user_pool_domain.this.domain}.auth.${data.aws_region.current.region}.amazoncognito.com"
}

output "post_confirmation_function_name" {
  value = aws_lambda_function.post_confirmation.function_name
}
