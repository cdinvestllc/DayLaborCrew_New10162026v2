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


def test_stripe_test_checkout_session_create_retrieve_and_expire():
    """Exercise real Stripe Checkout API in test mode without creating a charge."""
    key = os.getenv("STRIPE_TEST_SECRET_KEY", "").strip()
    if not key:
        pytest.skip("STRIPE_TEST_SECRET_KEY repository secret is not configured")
    assert key.startswith("sk_test_"), "Only a Stripe test-mode secret key is allowed"

    auth = (key, "")
    form = {
        "mode": "payment",
        "success_url": "https://example.com/test-success?session_id={CHECKOUT_SESSION_ID}",
        "cancel_url": "https://example.com/test-cancel",
        "client_reference_id": "ci-payment-sandbox",
        "metadata[user_id]": "ci-payment-sandbox-user",
        "metadata[plan]": "crew_monthly",
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": "1999",
        "line_items[0][price_data][product_data][name]": "TheDayLaborers CI sandbox subscription",
        "line_items[0][quantity]": "1",
    }
    session_id = None
    with httpx.Client(timeout=30) as client:
        created = client.post("https://api.stripe.com/v1/checkout/sessions", auth=auth, data=form)
        assert created.status_code == 200, f"Stripe test Checkout Session creation failed: {created.text[:300]}"
        session = created.json()
        session_id = session["id"]
        assert session.get("mode") == "payment"
        assert session.get("payment_status") == "unpaid"
        assert session.get("amount_total") == 1999
        assert session.get("currency") == "usd"
        assert session.get("metadata", {}).get("user_id") == "ci-payment-sandbox-user"
        assert session.get("metadata", {}).get("plan") == "crew_monthly"

        retrieved = client.get(
            f"https://api.stripe.com/v1/checkout/sessions/{session_id}", auth=auth
        )
        assert retrieved.status_code == 200
        assert retrieved.json().get("id") == session_id

        # Close the unused hosted session so CI does not leave open checkout links.
        expired = client.post(
            f"https://api.stripe.com/v1/checkout/sessions/{session_id}/expire", auth=auth
        )
        assert expired.status_code == 200, f"Stripe test Checkout Session cleanup failed: {expired.text[:300]}"
        assert expired.json().get("status") == "expired"


def test_paypal_sandbox_order_create_and_retrieve_without_capture():
    """Exercise real PayPal sandbox Orders API without approving or capturing payment."""
    client_id = os.getenv("PAYPAL_SANDBOX_CLIENT_ID", "").strip()
    secret = os.getenv("PAYPAL_SANDBOX_SECRET", "").strip()
    if not client_id or not secret:
        pytest.skip("PayPal sandbox repository secrets are not configured")

    with httpx.Client(timeout=30) as client:
        token_response = client.post(
            "https://api-m.sandbox.paypal.com/v1/oauth2/token",
            auth=(client_id, secret),
            headers={"Accept": "application/json", "Accept-Language": "en_US"},
            data={"grant_type": "client_credentials"},
        )
        assert token_response.status_code == 200, "PayPal sandbox authentication failed"
        token = token_response.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json", "Prefer": "return=representation"}
        created = client.post(
            "https://api-m.sandbox.paypal.com/v2/checkout/orders",
            headers=headers,
            json={
                "intent": "CAPTURE",
                "purchase_units": [{
                    "reference_id": "ci-payment-sandbox-user_crew_monthly",
                    "description": "TheDayLaborers CI sandbox order (not captured)",
                    "amount": {"currency_code": "USD", "value": "19.99"},
                }],
            },
        )
        assert created.status_code == 201, f"PayPal sandbox order creation failed: {created.text[:300]}"
        order = created.json()
        assert order.get("id")
        assert order.get("status") == "CREATED"
        amount = order["purchase_units"][0]["amount"]
        assert amount["currency_code"] == "USD"
        assert amount["value"] == "19.99"

        retrieved = client.get(
            f"https://api-m.sandbox.paypal.com/v2/checkout/orders/{order['id']}",
            headers=headers,
        )
        assert retrieved.status_code == 200
        assert retrieved.json().get("id") == order["id"]
        assert retrieved.json().get("status") == "CREATED"


def test_square_sandbox_credentials_authenticate_and_list_locations():
    token = os.getenv("SQUARE_SANDBOX_ACCESS_TOKEN", "").strip()
    if not token:
        pytest.skip("SQUARE_SANDBOX_ACCESS_TOKEN repository secret is not configured")
    response = httpx.get(
        "https://connect.squareupsandbox.com/v2/locations",
        headers={"Authorization": f"Bearer {token}", "Square-Version": "2026-12-16"},
        timeout=20,
    )
    assert response.status_code == 200, "Square sandbox credentials were rejected"
    assert isinstance(response.json().get("locations", []), list)
