# Stripe Setup

How to connect the card payment flow to a Stripe account and to the payment
service in this repository.

## Before you start

The payment service needs a database with the payment columns. Run
`supabase-migration-payment.sql` in the Supabase SQL editor once, then deploy
the service.

## Environment variables

The service refuses to start when one of these is missing, so set all five in
your platform dashboard.

| Variable | Where to get it |
| --- | --- |
| `STRIPE_SECRET_KEY` | Stripe Dashboard, Developers, API keys |
| `STRIPE_WEBHOOK_SECRET` | Stripe Dashboard, Developers, Webhooks, the signing secret of your endpoint |
| `RESEND_API_KEY` | Resend Dashboard, API keys |
| `SUPABASE_URL` | Supabase Dashboard, project settings |
| `SUPABASE_SERVICE_KEY` | Supabase Dashboard, project settings, service role key |

Optional:

| Variable | Default | Meaning |
| --- | --- | --- |
| `PRICE_PER_GUEST` | `false` | The published package price is the total for the booking. Set it to `true` to charge the published price per guest. |

## Webhook endpoint

The endpoint the service exposes is:

```
POST https://<your-deployment-domain>/api/webhooks/stripe
```

Set this as the endpoint URL in the Stripe Dashboard, and subscribe it to these
events:

| Event | Used for |
| --- | --- |
| `payment_intent.succeeded` | Marks the booking as paid and sends the confirmation email |
| `payment_intent.payment_failed` | Marks the booking as failed and tells the customer |
| `payment_intent.processing` | Logged, the payment is still on its way |
| `payment_intent.requires_action` | Logged, the customer still has to authenticate |
| `payment_intent.requires_confirmation` | Logged, the payment still needs to be confirmed |

`checkout.session.completed` is not needed. The service creates a PaymentIntent
directly and never creates a Checkout Session, so that event cannot occur.

## Local testing

Use the Stripe CLI to send signed events to a service running locally:

```bash
stripe listen --forward-to localhost:3000/api/webhooks/stripe
stripe trigger payment_intent.succeeded
```

The CLI prints the signing secret. Put it in `.env` as
`STRIPE_WEBHOOK_SECRET` and the events will be verified exactly as they are
in production.

## How a payment flows

1. The enquiry form posts to `/api/contact`. The service stores the enquiry
   and returns a booking reference.
2. The payment page asks `/api/quote` for the published price of the package.
   The browser never decides the amount.
3. The payment page creates a PaymentMethod with Stripe.js and posts it to
   `/api/payment/stripe` together with the booking reference.
4. The service creates the PaymentIntent. If the card needs 3-D Secure, the
   response carries a client secret and the browser completes the challenge.
5. The service marks the booking as paid and sends the confirmation email.
6. Stripe also delivers `payment_intent.succeeded` to the webhook. The webhook
   repeats step 5 if it did not happen yet. Both paths are idempotent.

## Security notes

* The webhook payload is parsed as raw bytes, because the signature can only be
  verified against the exact bytes that Stripe signed.
* The amount is always resolved on the server from the published package
  prices. The amount sent by the browser is ignored.
* Handled webhook events are remembered, so a redelivery by Stripe does not
  send a second confirmation email.
* Keep the service role key out of the repository. It bypasses the row level
  security policies and gives full access to every table.
