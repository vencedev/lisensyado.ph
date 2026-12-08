# Manual QR Payment with Chat Proof Approval

We will launch **Subscriptions** using static QR image payments verified manually through an in-app **Support Chat** **Payment Proof** upload and **Admin** approval, rather than integrating an automated payment gateway (such as PayMongo or Stripe) on day one. This avoids gateway onboarding friction and transaction fees at launch while accepting manual verification latency, and `Payments` will keep an internal entitlement boundary so automated PSP webhooks can be added later without changing downstream modules.

## Considered Options

- **PayMongo / automated PSP webhooks**: Rejected for initial launch due to merchant onboarding overhead and fees; planned as a future additive payment method once volume justifies it.
- **External Messenger/Viber verification**: Rejected because it fragments **Reviewee** identity, lacks an audited **Payment Proof** trail in PostgreSQL, and prevents unified in-app **Subscription** activation.

## Consequences

- `Payments` owns **Subscription** plans, **Payment Proof** submissions, and **Admin** approval transitions, exposing a provider-agnostic entitlement interface to `Courses`, `Learning`, and `Examinations`.
- **Support Chat** requires persistent 1-on-1 threads and presigned **Payment Proof** image uploads to object storage.
