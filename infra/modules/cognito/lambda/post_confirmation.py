"""Cognito post-confirmation trigger: put every self-signed-up user in the lowest role, LANDOWNER.

OFFICER is never granted here. It is assigned only by an administrator.
"""
import logging
import os

import boto3

logger = logging.getLogger()
logger.setLevel(logging.INFO)

GROUP_NAME = os.environ.get("DEFAULT_GROUP", "LANDOWNER")
_client = None


def _cognito():
    global _client
    if _client is None:
        _client = boto3.client("cognito-idp")
    return _client


def handler(event, context):
    # Only for sign-up confirmation. ConfirmForgotPassword also fires this trigger and must not touch groups.
    if event.get("triggerSource") != "PostConfirmation_ConfirmSignUp":
        return event

    # Log identifiers only (the username is a UUID in email-as-username pools); never email or attributes.
    logger.info("assigning group %s to user %s", GROUP_NAME, event["userName"])
    _cognito().admin_add_user_to_group(
        UserPoolId=event["userPoolId"],
        Username=event["userName"],
        GroupName=GROUP_NAME,
    )
    # Cognito requires the event to be returned unchanged.
    return event
