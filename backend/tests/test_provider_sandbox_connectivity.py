"""Optional live-provider connectivity checks against sandbox/test credentials only.

These tests never create charges or capture orders. They only authenticate and
verify that credentials point to Stripe test mode and PayPal sandbox.
"""
import os
import pytest
import httpx


def test_stripe_credentials_are_test_mode_only():
    key = os.getenv("STRIPE_TEST_SECRET_KEY", "").strip()
    if not key:
        pytest.skip("STRIPE_TEST_SECRET_KEY repository secret is not configured")
    assert key.startswith("sk_test_"), "Only a Stripe test-mode secret key is allowed"
    response = httpx.get(
        "https://api.stripe.com/v1/account",
        auth=(key, ""),
        timeout=20,
    )
    assert response.status_code == 200, "Stripe test credentials were rejected"
    assert response.json().get("livemode") is False, "Refusing to test with a live-mode Stripe account"


def test_paypal_sandbox_credentials_authenticate():
    client_id = os.getenv("PAYPAL_SANDBOX_CLIENT_ID", "").strip()
    secret = os.getenv("PAYPAL_SANDBOX_SECRET", "").strip()
    if not client_id or not secret:
        pytest.skip("PayPal sandbox repository secrets are not configured")
    response = httpx.post(
        "https://api-m.sandbox.paypal.com/v1/oauth2/token",
        auth=(client_id, secret),
        headers={"Accept": "application/json", "Accept-Language": "en_US"},
        data={"grant_type": "client_credentials"},
        timeout=20,
    )
    assert response.status_code == 200, "PayPal sandbox credentials were rejected"
    assert response.json().get("token_type", "").lower() == "bearer"
