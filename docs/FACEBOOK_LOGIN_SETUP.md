# Facebook Login and Sign Up Setup

DayLaborCrew uses Meta's Facebook JavaScript SDK to start the sign-in dialog. The browser sends the resulting user access token to the backend, and the backend validates it against the configured Meta app before creating a session. The Facebook App Secret is never sent to the browser.

## Meta developer setup

1. Sign in to [Meta for Developers](https://developers.facebook.com/apps/) and create or select a Meta app for DayLaborCrew.
2. Add the **Facebook Login** product and open its settings.
3. Enable **Login with the JavaScript SDK**.
4. Add the exact HTTPS hosts that serve the web app to **Allowed Domains for the JavaScript SDK**. Add the production host(s) and each development/preview host you actually use. Do not add URL paths or wildcard domains.
5. Add the app's website domain under **App Domains** and configure the website platform.
6. In Facebook Login / Client OAuth Settings, configure the valid redirect URI(s) for the same app origins used by the site.
7. Request only `public_profile` and `email`. These are the only permissions the current implementation asks for.
8. Add developer/tester accounts while the Meta app is in Development mode. Before public use, complete the Meta app's required business, privacy, data-use, and app-review steps and switch the app to Live mode.

Meta's current web instructions require an App ID, JavaScript SDK enablement, the allowed JavaScript domains, and HTTPS for login actions. The SDK login asks for `public_profile,email`. See the [Facebook Login for Web guide](https://developers.facebook.com/documentation/facebook-login/web).

## Environment variables

Set the same Meta App ID in the frontend and backend:

**Frontend build environment** (public App ID only):

```env
VITE_FACEBOOK_APP_ID=YOUR_META_APP_ID
VITE_FACEBOOK_GRAPH_API_VERSION=v27.0
```

**Backend runtime environment** (server-only secret):

```env
FACEBOOK_APP_ID=YOUR_META_APP_ID
FACEBOOK_APP_SECRET=YOUR_META_APP_SECRET
FACEBOOK_GRAPH_API_VERSION=v27.0
```

The Meta App Secret must only be stored in the backend hosting provider's encrypted environment/secrets configuration. Never put it in a Vite variable, frontend `.env` file, source code, issue, screenshot, or Git commit. Rotate it immediately if it is accidentally exposed.

The current Graph API version is configurable and defaults to `v27.0`. Update the frontend and backend version values together when deliberately upgrading the Meta app's Graph API version.

## Account behavior and safety

- Facebook sign-in is available to existing accounts that have already connected that Facebook identity.
- Facebook sign-up creates either a Crew/Pro or Contractor/Client account using the role and active Service Catalog selections made on the registration form. It also requires explicit Terms acceptance.
- The backend validates the access token with Meta's `debug_token` endpoint, checks the token belongs to this Meta App, and checks that the profile ID from `/me` matches the token's user ID. Tokens are never logged or stored.
- The app does not silently connect a Facebook identity to an existing account solely because the email addresses match. The user must first sign in to the existing DayLaborCrew account and connect Facebook in **App Settings**. The Facebook email must match the DayLaborCrew account email.
- Admin and super-admin accounts cannot sign in with Facebook.
- Email/password and the existing Google sign-in remain available. Facebook login does not change password, subscription, verification, wallet, messaging, or role permissions.

## Verification checklist

1. Configure the App ID and secret in the preview environment only.
2. Confirm the preview host is listed in Meta's allowed JavaScript domains and uses HTTPS.
3. Test a new Crew account and a new Contractor account with different Facebook test users.
4. Confirm the selected services, role, Terms consent, referral flow, trial, and profile completion are correct.
5. Test login with each connected Facebook account.
6. Test an existing email account: Facebook sign-up must not merge it; sign in with the existing method, connect Facebook from App Settings, and then test Facebook login.
7. Test a Facebook user who declines email permission, an expired/invalid token, an account from a different Meta App, and an unlinked account in Login mode. These must fail closed with a clear message.
8. Confirm admin accounts remain on the administrator email/password flow.
9. Review Meta's app status before public launch. Production is not enabled by changes in this development branch.
