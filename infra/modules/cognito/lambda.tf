# Post-confirmation trigger: self-signed-up users join LANDOWNER (see lambda/post_confirmation.py).

data "archive_file" "post_confirmation" {
  type        = "zip"
  source_file = "${path.module}/lambda/post_confirmation.py"
  output_path = "${path.module}/.build/post_confirmation.zip"
}

resource "aws_cloudwatch_log_group" "post_confirmation" {
  name              = "/aws/lambda/${var.name_prefix}-post-confirmation"
  retention_in_days = 30
}

data "aws_iam_policy_document" "lambda_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "post_confirmation" {
  name               = "${var.name_prefix}-cognito-post-confirmation"
  assume_role_policy = data.aws_iam_policy_document.lambda_trust.json
}

# The pool references this function and the policy would reference the pool, which is a dependency cycle,
# so the pool ARN is built as a pattern scoped to this account and region.
data "aws_iam_policy_document" "post_confirmation" {
  statement {
    sid       = "AddToGroup"
    actions   = ["cognito-idp:AdminAddUserToGroup"]
    resources = ["arn:aws:cognito-idp:${data.aws_region.current.region}:${data.aws_caller_identity.current.account_id}:userpool/*"]
  }
  statement {
    sid       = "Logs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.post_confirmation.arn}:*"]
  }
}

resource "aws_iam_role_policy" "post_confirmation" {
  name   = "post-confirmation"
  role   = aws_iam_role.post_confirmation.id
  policy = data.aws_iam_policy_document.post_confirmation.json
}

resource "aws_lambda_function" "post_confirmation" {
  function_name    = "${var.name_prefix}-post-confirmation"
  role             = aws_iam_role.post_confirmation.arn
  runtime          = "python3.13"
  handler          = "post_confirmation.handler"
  filename         = data.archive_file.post_confirmation.output_path
  source_code_hash = data.archive_file.post_confirmation.output_base64sha256
  timeout          = 10
  memory_size      = 128
  architectures    = ["arm64"]

  environment {
    variables = {
      DEFAULT_GROUP = "LANDOWNER"
    }
  }

  logging_config {
    log_group  = aws_cloudwatch_log_group.post_confirmation.name
    log_format = "Text"
  }

  depends_on = [aws_iam_role_policy.post_confirmation]
}

resource "aws_lambda_permission" "cognito_invoke" {
  statement_id  = "AllowCognitoInvoke"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.post_confirmation.function_name
  principal     = "cognito-idp.amazonaws.com"
  source_arn    = aws_cognito_user_pool.this.arn
}
