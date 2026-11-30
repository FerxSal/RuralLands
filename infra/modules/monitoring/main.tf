locals {
  alb_dims = { LoadBalancer = var.alb_arn_suffix }
  tg_dims  = { LoadBalancer = var.alb_arn_suffix, TargetGroup = var.target_group_arn_suffix }
  ecs_dims = { ClusterName = var.ecs_cluster_name, ServiceName = var.ecs_service_name }
  rds_dims = { DBInstanceIdentifier = var.db_instance_identifier }

  # name => alarm definition. Metrics missing data are treated as "not breaching" (a quiet dev env is not an outage),
  # except healthy hosts, where missing data means no tasks are reporting.
  core_alarms = {
    "alb-target-5xx" = {
      description = "API returns 5xx"
      namespace   = "AWS/ApplicationELB"
      metric      = "HTTPCode_Target_5XX_Count"
      dimensions  = local.tg_dims
      statistic   = "Sum"
      period      = 300
      evaluations = 1
      comparison  = "GreaterThanOrEqualToThreshold"
      threshold   = 5
      missing     = "notBreaching"
    }
    "alb-elb-5xx" = {
      description = "Load balancer itself returns 5xx (no healthy targets, overload)"
      namespace   = "AWS/ApplicationELB"
      metric      = "HTTPCode_ELB_5XX_Count"
      dimensions  = local.alb_dims
      statistic   = "Sum"
      period      = 300
      evaluations = 1
      comparison  = "GreaterThanOrEqualToThreshold"
      threshold   = 1
      missing     = "notBreaching"
    }
    "alb-latency-p95" = {
      description = "API p95 response time is high"
      namespace   = "AWS/ApplicationELB"
      metric      = "TargetResponseTime"
      dimensions  = local.tg_dims
      extended    = "p95"
      period      = 300
      evaluations = 3
      comparison  = "GreaterThanThreshold"
      threshold   = var.api_p95_latency_seconds
      missing     = "notBreaching"
    }
    "alb-healthy-hosts" = {
      description = "No healthy API task behind the load balancer"
      namespace   = "AWS/ApplicationELB"
      metric      = "HealthyHostCount"
      dimensions  = local.tg_dims
      statistic   = "Minimum"
      period      = 60
      evaluations = 3
      comparison  = "LessThanThreshold"
      threshold   = 1
      missing     = "breaching"
    }
    "ecs-cpu-high" = {
      description = "API tasks CPU > 80%"
      namespace   = "AWS/ECS"
      metric      = "CPUUtilization"
      dimensions  = local.ecs_dims
      statistic   = "Average"
      period      = 300
      evaluations = 3
      comparison  = "GreaterThanThreshold"
      threshold   = 80
      missing     = "notBreaching"
    }
    "ecs-memory-high" = {
      description = "API tasks memory > 85%"
      namespace   = "AWS/ECS"
      metric      = "MemoryUtilization"
      dimensions  = local.ecs_dims
      statistic   = "Average"
      period      = 300
      evaluations = 3
      comparison  = "GreaterThanThreshold"
      threshold   = 85
      missing     = "notBreaching"
    }
    "rds-cpu-high" = {
      description = "Database CPU > 80%"
      namespace   = "AWS/RDS"
      metric      = "CPUUtilization"
      dimensions  = local.rds_dims
      statistic   = "Average"
      period      = 300
      evaluations = 3
      comparison  = "GreaterThanThreshold"
      threshold   = 80
      missing     = "notBreaching"
    }
    "rds-free-storage-low" = {
      description = "Database free storage is low"
      namespace   = "AWS/RDS"
      metric      = "FreeStorageSpace"
      dimensions  = local.rds_dims
      statistic   = "Minimum"
      period      = 300
      evaluations = 1
      comparison  = "LessThanThreshold"
      threshold   = var.db_free_storage_bytes_min
      missing     = "breaching"
    }
    "rds-connections-high" = {
      description = "Database connections are close to the instance limit"
      namespace   = "AWS/RDS"
      metric      = "DatabaseConnections"
      dimensions  = local.rds_dims
      statistic   = "Maximum"
      period      = 300
      evaluations = 2
      comparison  = "GreaterThanThreshold"
      threshold   = var.db_max_connections_alarm
      missing     = "notBreaching"
    }
    "cloudfront-5xx-rate" = {
      description = "CloudFront 5xx error rate > 5%"
      namespace   = "AWS/CloudFront"
      metric      = "5xxErrorRate"
      dimensions  = { DistributionId = var.cloudfront_distribution_id, Region = "Global" }
      statistic   = "Average"
      period      = 300
      evaluations = 2
      comparison  = "GreaterThanThreshold"
      threshold   = 5
      missing     = "notBreaching"
    }
  }

  lambda_alarms = {
    # Keyed by index (not name) so for_each keys are known at plan time.
    for i, fn in var.lambda_function_names : "lambda-errors-${i}" => {
      description = "Lambda ${fn} reports errors (for the post-confirmation trigger: users left without a role)"
      namespace   = "AWS/Lambda"
      metric      = "Errors"
      dimensions  = { FunctionName = fn }
      statistic   = "Sum"
      period      = 300
      evaluations = 1
      comparison  = "GreaterThanOrEqualToThreshold"
      threshold   = 1
      missing     = "notBreaching"
    }
  }

  bedrock_defs = {
    "bedrock-throttles" = {
      description = "Bedrock is throttling model invocations"
      namespace   = "AWS/Bedrock"
      metric      = "InvocationThrottles"
      dimensions  = { ModelId = var.bedrock_model_id }
      statistic   = "Sum"
      period      = 300
      evaluations = 1
      comparison  = "GreaterThanOrEqualToThreshold"
      threshold   = 1
      missing     = "notBreaching"
    }
    "bedrock-server-errors" = {
      description = "Bedrock invocation server errors"
      namespace   = "AWS/Bedrock"
      metric      = "InvocationServerErrors"
      dimensions  = { ModelId = var.bedrock_model_id }
      statistic   = "Sum"
      period      = 300
      evaluations = 1
      comparison  = "GreaterThanOrEqualToThreshold"
      threshold   = 3
      missing     = "notBreaching"
    }
  }
  bedrock_alarms = { for k, v in local.bedrock_defs : k => v if var.bedrock_model_id != null }

  alarms = merge(local.core_alarms, local.lambda_alarms, local.bedrock_alarms)
}

# Alarm notifications. Left unencrypted: the AWS-managed SNS key cannot be used by CloudWatch alarms and a
# customer-managed key is not worth it for alarm text (it contains no personal data).
resource "aws_sns_topic" "alarms" {
  name = "${var.name_prefix}-alarms"
}

resource "aws_sns_topic_subscription" "email" {
  count     = var.alert_email == null ? 0 : 1
  topic_arn = aws_sns_topic.alarms.arn
  protocol  = "email"
  endpoint  = var.alert_email
}

resource "aws_cloudwatch_metric_alarm" "this" {
  for_each = local.alarms

  alarm_name          = "${var.name_prefix}-${each.key}"
  alarm_description   = each.value.description
  namespace           = each.value.namespace
  metric_name         = each.value.metric
  dimensions          = each.value.dimensions
  statistic           = lookup(each.value, "statistic", null)
  extended_statistic  = lookup(each.value, "extended", null)
  period              = each.value.period
  evaluation_periods  = each.value.evaluations
  comparison_operator = each.value.comparison
  threshold           = each.value.threshold
  treat_missing_data  = each.value.missing

  alarm_actions = [aws_sns_topic.alarms.arn]
  ok_actions    = [aws_sns_topic.alarms.arn]
}
