# Manual QR Payment with Chat Proof Approval

We will launch **Subscriptions** using Admin-managed HTTPS payment links or QR image instructions verified manually through an in-app **Support Chat** **Payment Proof** upload and **Admin** approval, rather than integrating automated payment activation (such as PayMongo or Stripe webhooks) on day one. This avoids gateway onboarding friction and transaction fees at launch while accepting manual verification latency, and `Payments` will keep an internal entitlement boundary so automated PSP webhooks can be added later without changing downstream modules.

## Considered Options

- **Automated PSP activation (for example, PayMongo webhooks)**: Rejected for initial launch due to merchant onboarding overhead and fees; planned as a future additive payment method once volume justifies it.
- **External Messenger/Viber verification**: Rejected because it fragments **Reviewee** identity, lacks an audited **Payment Proof** trail in PostgreSQL, and prevents unified in-app **Subscription** activation.

## Consequences

- `Payments` owns **Subscription** plans, **Payment Proof** submissions, and **Admin** approval transitions, exposing a provider-agnostic entitlement interface to `Courses`, `Learning`, and `Examinations`.
- A seasonal plan snapshots the Program's current Board Exam date at creation. Its subscriptions expire at the end of that date in Manila time; later schedule changes do not alter existing plans or subscriptions.
- **Support Chat** requires persistent 1-on-1 threads and presigned **Payment Proof** image uploads to object storage.
