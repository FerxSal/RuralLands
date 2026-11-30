import sys
import unittest
from unittest import mock

sys.modules.setdefault("boto3", mock.MagicMock())
import post_confirmation  # noqa: E402


def event(trigger="PostConfirmation_ConfirmSignUp"):
    return {
        "triggerSource": trigger,
        "userPoolId": "us-east-1_abc",
        "userName": "11111111-2222-3333-4444-555555555555",
        "request": {"userAttributes": {"email": "x@example.com"}},
    }


class PostConfirmationTest(unittest.TestCase):
    def setUp(self):
        self.client = mock.MagicMock()
        patcher = mock.patch.object(post_confirmation, "_cognito", return_value=self.client)
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_sign_up_adds_landowner_and_returns_event(self):
        e = event()
        self.assertIs(post_confirmation.handler(e, None), e)
        self.client.admin_add_user_to_group.assert_called_once_with(
            UserPoolId="us-east-1_abc",
            Username="11111111-2222-3333-4444-555555555555",
            GroupName="LANDOWNER",
        )

    def test_forgot_password_does_not_touch_groups(self):
        e = event("PostConfirmation_ConfirmForgotPassword")
        self.assertIs(post_confirmation.handler(e, None), e)
        self.client.admin_add_user_to_group.assert_not_called()

    def test_never_grants_officer(self):
        post_confirmation.handler(event(), None)
        self.assertNotEqual(self.client.admin_add_user_to_group.call_args.kwargs["GroupName"], "OFFICER")

    def test_failure_propagates(self):
        self.client.admin_add_user_to_group.side_effect = RuntimeError("boom")
        with self.assertRaises(RuntimeError):
            post_confirmation.handler(event(), None)


if __name__ == "__main__":
    unittest.main()
