output "bucket_name" {
  value = aws_s3_bucket.spa.bucket
}

output "distribution_id" {
  value = aws_cloudfront_distribution.this.id
}

output "distribution_arn" {
  value = aws_cloudfront_distribution.this.arn
}

output "domain_name" {
  value = aws_cloudfront_distribution.this.domain_name
}

output "url" {
  description = "SPA origin; add to Cognito callback/logout URLs and bucket CORS."
  value       = "https://${aws_cloudfront_distribution.this.domain_name}"
}
