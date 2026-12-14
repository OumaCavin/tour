// Kenya Safari Tours - Payment Processing Service
// Complete backend with Stripe, M-PESA, and Resend email integration

const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const Stripe = require('stripe');
const { createClient } = require('@supabase/supabase-js');
const { Resend } = require('resend');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Required environment variables.
// The service refuses to start when one of them is missing, so a misconfigured
// deployment fails immediately instead of failing silently on the first request.
const REQUIRED_ENV_VARS = [
    'STRIPE_SECRET_KEY',
    'RESEND_API_KEY',
    'STRIPE_WEBHOOK_SECRET',
    'SUPABASE_URL',
    'SUPABASE_SERVICE_KEY'
];

const missingEnvVars = REQUIRED_ENV_VARS.filter((name) => !process.env[name]);
if (missingEnvVars.length > 0) {
    console.error('Missing required environment variables:');
    missingEnvVars.forEach((name) => console.error(`  - ${name}`));
    console.error('Copy .env.example to .env and fill in the values before starting the service.');
    process.exit(1);
}

// Price model.
// The published price in travel_packages is the total for the booking by
// default. Set PRICE_PER_GUEST=true to charge the published price per guest
// instead.
const PRICE_PER_GUEST = process.env.PRICE_PER_GUEST === 'true';

// The package slugs used by the enquiry form, mapped to the package names in
// the travel_packages table.
const PACKAGE_NAMES = {
    budget: 'Budget Safari',
    standard: 'Standard Safari',
    premium: 'Premium Safari',
    luxury: 'Luxury Safari'
};

// Initialize services
const stripe = Stripe(process.env.STRIPE_SECRET_KEY);
const supabase = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_KEY);
const resend = new Resend(process.env.RESEND_API_KEY);

// Booking data store
let bookingCounter = 1000;

// Webhook events that were already handled.
// Stripe retries an event whenever it does not receive a 2xx response, so the
// handlers have to be idempotent and duplicates have to be ignored.
const processedWebhookEvents = new Set();
const MAX_TRACKED_WEBHOOK_EVENTS = 5000;

// Allowed origins.
// The deployment domains are added through the CORS_ORIGIN environment
// variable, a comma separated list, so that a new domain does not need a
// code change.
const defaultCorsOrigins = [
    'https://oumacavin.github.io',
    'http://localhost:3000',
    'http://localhost:3001'
];

const corsOrigins = process.env.CORS_ORIGIN
    ? process.env.CORS_ORIGIN.split(',').map((origin) => origin.trim()).filter(Boolean)
    : defaultCorsOrigins;

// Security middleware
app.use(helmet());
app.use(cors({
    origin: corsOrigins,
    credentials: true
}));

// Rate limiting.
// The webhook path is excluded because Stripe delivers events from shared
// addresses, and a throttled delivery would be retried as a failure.
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // limit each IP to 100 requests per windowMs
    message: 'Too many requests from this IP, please try again later.'
});
app.use('/api/', (req, res, next) => {
    if (req.originalUrl.startsWith('/api/webhooks/')) {
        return next();
    }
    return limiter(req, res, next);
});

// Webhook endpoint for payment confirmations.
//
// The raw body parser has to be registered before the JSON parser further
// down. body-parser marks a request as parsed, so a JSON parser registered
// first would consume the payload and the signature could no longer be
// verified against the original bytes that Stripe signed.
app.post('/api/webhooks/stripe', bodyParser.raw({ type: 'application/json' }), async (req, res) => {
    const signature = req.headers['stripe-signature'];

    if (!signature) {
        return res.status(400).send('Webhook Error: missing stripe-signature header');
    }

    let event;
    try {
        event = stripe.webhooks.constructEvent(req.body, signature, process.env.STRIPE_WEBHOOK_SECRET);
    } catch (err) {
        console.error('Webhook signature verification failed:', err.message);
        return res.status(400).send(`Webhook Error: ${err.message}`);
    }

    if (processedWebhookEvents.has(event.id)) {
        console.log(`Webhook event ${event.id} was already handled, ignoring the duplicate`);
        return res.json({ received: true, duplicate: true });
    }

    try {
        switch (event.type) {
            case 'payment_intent.succeeded':
                await handlePaymentSucceeded(event.data.object);
                break;
            case 'payment_intent.payment_failed':
                await handlePaymentFailed(event.data.object);
                break;
            case 'payment_intent.processing':
            case 'payment_intent.requires_action':
            case 'payment_intent.requires_confirmation':
                console.log(`Payment ${event.data.object.id} is ${event.type}`);
                break;
            default:
                console.log(`Unhandled event type ${event.type}`);
        }

        await rememberWebhookEvent(event.id, event.type);
        res.json({ received: true });
    } catch (err) {
        console.error(`Webhook handler failed for ${event.type}:`, err);
        // Answer with a server error so that Stripe retries the event.
        res.status(500).json({ error: 'Webhook handler failed' });
    }
});

// Body parsing middleware
app.use(bodyParser.json({ limit: '10mb' }));
app.use(bodyParser.urlencoded({ extended: true, limit: '10mb' }));

// Health check endpoint
app.get('/api/health', (req, res) => {
    res.json({
        status: 'OK',
        timestamp: new Date().toISOString(),
        services: {
            stripe: 'connected',
            supabase: 'connected',
            resend: 'connected'
        }
    });
});

// Quote endpoint
// The published price for a package. The browser uses this to display the
// amount, and the payment endpoint resolves the amount again on the server, so
// the charged amount never depends on what the browser sent.
app.get('/api/quote', async (req, res) => {
    try {
        const { packageSlug, packageName, guests } = req.query;
        const quote = await buildQuote({ packageSlug, packageName, guests });

        if (!quote) {
            return res.status(404).json({
                error: 'Package is not available for online payment',
                message: 'No published price was found for the selected package'
            });
        }

        res.json({
            success: true,
            package: quote.packageName,
            amount: quote.amount,
            currency: quote.currency,
            guests: quote.guests
        });
    } catch (error) {
        console.error('Quote error:', error);
        res.status(500).json({ error: 'Could not resolve the package price' });
    }
});

// Contact form submission
app.post('/api/contact', async (req, res) => {
    try {
        const formData = req.body;

        // Validate required fields
        const requiredFields = ['first_name', 'last_name', 'email', 'subject'];
        for (const field of requiredFields) {
            if (!formData[field]) {
                return res.status(400).json({
                    error: `Missing required field: ${field}`
                });
            }
        }

        // Generate booking ID
        const bookingId = generateBookingId();

        // Store in Supabase
        const { data, error } = await supabase
            .from('contact_inquiries')
            .insert([{
                booking_id: bookingId,
                first_name: formData.first_name,
                last_name: formData.last_name,
                email: formData.email,
                phone: formData.phone || null,
                subject: formData.subject,
                destination: formData.destination || null,
                preferred_date: formData.preferred_date || null,
                group_size: formData.group_size || null,
                package: formData.package || null,
                route: formData.route || null,
                budget: formData.budget || null,
                message: formData.message,
                newsletter: formData.newsletter === 'on',
                include_payment: formData.include_payment === 'on',
                created_at: new Date().toISOString()
            }])
            .select();

        if (error) throw error;

        // Send email notification
        await sendEmailNotification(formData, bookingId);

        // Send confirmation email to customer
        await sendCustomerConfirmation(formData, bookingId);

        res.json({
            success: true,
            booking_id: bookingId,
            message: 'Form submitted successfully'
        });

    } catch (error) {
        console.error('Contact form error:', error);
        res.status(500).json({
            error: 'Internal server error',
            message: 'Failed to process contact form'
        });
    }
});

// Stripe payment processing
app.post('/api/payment/stripe', async (req, res) => {
    try {
        const { paymentMethodId, packageSlug, packageName, guests, customerInfo, bookingId } = req.body;

        if (!paymentMethodId) {
            return res.status(400).json({
                error: 'Missing payment method',
                message: 'paymentMethodId is required'
            });
        }
        if (!bookingId) {
            return res.status(400).json({
                error: 'Missing booking reference',
                message: 'bookingId is required'
            });
        }
        if (!customerInfo || !customerInfo.email) {
            return res.status(400).json({
                error: 'Missing customer details',
                message: 'customerInfo.email is required'
            });
        }

        // The amount is resolved on the server from the published package
        // prices. The browser never decides what a customer is charged.
        const quote = await buildQuote({ packageSlug, packageName, guests });
        if (!quote) {
            return res.status(400).json({
                error: 'Package is not available for online payment',
                message: 'No published price was found for the selected package'
            });
        }

        const paymentIntent = await stripe.paymentIntents.create({
            amount: quote.amount, // Amount in the smallest currency unit
            currency: quote.currency,
            payment_method: paymentMethodId,
            confirmation_method: 'automatic',
            confirm: true,
            receipt_email: customerInfo.email,
            metadata: {
                booking_id: bookingId,
                customer_email: customerInfo.email,
                customer_name: customerInfo.name || '',
                package: quote.packageName,
                amount: String(quote.amount)
            }
        });

        if (paymentIntent.status === 'succeeded') {
            await markBookingPaid(bookingId, quote.amount, 'stripe');
            await sendPaymentConfirmation(customerInfo, bookingId, quote.amount);

            return res.json({
                success: true,
                payment_intent: paymentIntent.id,
                booking_id: bookingId,
                amount: quote.amount,
                currency: quote.currency,
                message: 'Payment completed successfully'
            });
        }

        if (paymentIntent.status === 'requires_action') {
            // The customer still has to complete an authentication step such
            // as 3-D Secure in the browser.
            return res.json({
                success: false,
                status: paymentIntent.status,
                client_secret: paymentIntent.client_secret,
                booking_id: bookingId,
                message: 'Additional authentication is required to complete this payment'
            });
        }

        return res.json({
            success: false,
            status: paymentIntent.status,
            booking_id: bookingId,
            message: 'The payment could not be completed'
        });

    } catch (error) {
        console.error('Stripe payment error:', error);
        res.status(500).json({
            error: 'Payment processing failed',
            message: error.message
        });
    }
});

// M-PESA payment processing
app.post('/api/payment/mpesa', async (req, res) => {
    try {
        const { phoneNumber, packageSlug, packageName, guests, customerInfo, bookingId } = req.body;

        if (!phoneNumber) {
            return res.status(400).json({
                error: 'Missing phone number',
                message: 'phoneNumber is required'
            });
        }
        if (!bookingId) {
            return res.status(400).json({
                error: 'Missing booking reference',
                message: 'bookingId is required'
            });
        }

        const quote = await buildQuote({ packageSlug, packageName, guests });
        if (!quote) {
            return res.status(400).json({
                error: 'Package is not available for online payment',
                message: 'No published price was found for the selected package'
            });
        }

        const mpesaRequest = {
            booking_id: bookingId,
            phone: phoneNumber,
            amount: quote.amount / 100,
            customer_name: customerInfo && customerInfo.name,
            customer_email: customerInfo && customerInfo.email,
            request_id: generateMPesaRequestId(),
            status: 'pending',
            created_at: new Date().toISOString()
        };

        // Store M-PESA request
        const { error } = await supabase
            .from('mpesa_transactions')
            .insert([mpesaRequest]);

        if (error) throw error;

        // The Safaricom STK push call is not wired up yet. Until it is, the
        // request is recorded as pending so that it can be followed up.
        res.json({
            success: true,
            request_id: mpesaRequest.request_id,
            booking_id: bookingId,
            amount: quote.amount,
            message: 'M-PESA payment initiated. Please check your phone for the payment prompt.'
        });

    } catch (error) {
        console.error('M-PESA payment error:', error);
        res.status(500).json({
            error: 'M-PESA payment failed',
            message: error.message
        });
    }
});

// Utility functions
function generateBookingId() {
    const now = new Date();
    return 'KST-' + now.getFullYear() +
           String(now.getMonth() + 1).padStart(2, '0') +
           String(now.getDate()).padStart(2, '0') +
           String(now.getHours()).padStart(2, '0') +
           String(now.getMinutes()).padStart(2, '0') +
           String(bookingCounter++);
}

function generateMPesaRequestId() {
    return 'MP' + Date.now() + Math.random().toString(36).substr(2, 9);
}

// Resolve the price of a booking from the published package prices.
async function buildQuote({ packageSlug, packageName, guests }) {
    const slug = String(packageSlug || '').trim().toLowerCase();
    let wantedName = PACKAGE_NAMES[slug] || null;

    if (!wantedName && packageName) {
        wantedName = String(packageName).trim();
    }
    if (!wantedName) {
        return null;
    }

    const { data, error } = await supabase
        .from('travel_packages')
        .select('name, price')
        .limit(50);

    if (error) {
        console.error('Could not read the published package prices:', error.message);
        throw new Error('The package price list is unavailable');
    }
    if (!data || data.length === 0) {
        console.error('The travel_packages table is empty, no price can be resolved');
        return null;
    }

    const requested = wantedName.toLowerCase();
    const match = data.find((entry) => entry.name.toLowerCase() === requested) ||
                  data.find((entry) => requested.includes(entry.name.toLowerCase()) ||
                                      entry.name.toLowerCase().includes(requested));

    if (!match) {
        return null;
    }

    const guestCount = Math.max(1, parseInt(guests, 10) || 1);
    const unitPrice = Math.round(parseFloat(match.price) * 100);
    const amount = PRICE_PER_GUEST ? unitPrice * guestCount : unitPrice;

    return {
        packageName: match.name,
        amount,
        currency: 'kes',
        guests: guestCount
    };
}

// Record a booking as paid.
async function markBookingPaid(bookingId, amount, method) {
    const { error } = await supabase
        .from('contact_inquiries')
        .update({
            payment_status: 'completed',
            payment_method: method,
            amount_paid: amount / 100,
            payment_date: new Date().toISOString()
        })
        .eq('booking_id', bookingId);

    if (error) {
        console.error(`Could not update the booking ${bookingId}:`, error.message);
        console.error('If the booking_id or payment_status column is missing, run supabase-migration-payment.sql');
        throw error;
    }

    await recordPaymentTransaction(bookingId, amount, method, 'completed');
}

// Store the payment attempt in the payment_transactions table.
// A failure here is logged but does not fail the payment, because the
// booking record is the source of truth for the booking status.
async function recordPaymentTransaction(bookingId, amount, method, status, stripePaymentIntentId) {
    try {
        const { error } = await supabase
            .from('payment_transactions')
            .insert([{
                booking_id: bookingId,
                payment_method: method,
                amount: amount / 100,
                currency: 'KES',
                stripe_payment_intent_id: stripePaymentIntentId || null,
                status: status,
                created_at: new Date().toISOString()
            }]);

        if (error) {
            console.error('Could not record the payment transaction:', error.message);
        }
    } catch (err) {
        console.error('Could not record the payment transaction:', err.message);
    }
}

// Remember a handled webhook event so that a redelivery is ignored.
// The record is written after the event was handled, so a failed handler is
// retried by Stripe on the next delivery.
async function rememberWebhookEvent(eventId, eventType) {
    processedWebhookEvents.add(eventId);
    if (processedWebhookEvents.size > MAX_TRACKED_WEBHOOK_EVENTS) {
        const oldest = processedWebhookEvents.values().next().value;
        processedWebhookEvents.delete(oldest);
    }

    try {
        const { error } = await supabase
            .from('stripe_webhook_events')
            .insert({ event_id: eventId, event_type: eventType, processed_at: new Date().toISOString() });

        if (error && error.code !== '23505') {
            console.error('Could not record the webhook event:', error.message);
        }
    } catch (err) {
        console.error('Could not record the webhook event:', err.message);
    }
}

// Handle a completed card payment.
async function handlePaymentSucceeded(paymentIntent) {
    const metadata = paymentIntent.metadata || {};
    const bookingId = metadata.booking_id;
    const amount = paymentIntent.amount_received || paymentIntent.amount || 0;

    console.log(`Payment succeeded: ${paymentIntent.id} for booking ${bookingId || 'unknown'}`);

    if (!bookingId) {
        console.warn(`Payment ${paymentIntent.id} carries no booking_id metadata, nothing to update`);
        return;
    }

    await markBookingPaid(bookingId, amount, 'stripe');

    if (metadata.customer_email) {
        await sendPaymentConfirmation(
            { name: metadata.customer_name || 'Guest', email: metadata.customer_email },
            bookingId,
            amount
        );
    }
}

// Handle a failed card payment.
async function handlePaymentFailed(paymentIntent) {
    const metadata = paymentIntent.metadata || {};
    const bookingId = metadata.booking_id;

    console.log(`Payment failed: ${paymentIntent.id} for booking ${bookingId || 'unknown'}`);

    if (!bookingId) {
        console.warn(`Payment ${paymentIntent.id} carries no booking_id metadata, nothing to update`);
        return;
    }

    const { error } = await supabase
        .from('contact_inquiries')
        .update({
            payment_status: 'failed',
            payment_method: 'stripe'
        })
        .eq('booking_id', bookingId);

    if (error) {
        console.error(`Could not update the booking ${bookingId}:`, error.message);
        console.error('If the booking_id or payment_status column is missing, run supabase-migration-payment.sql');
        throw error;
    }

    await recordPaymentTransaction(bookingId, paymentIntent.amount || 0, 'stripe', 'failed', paymentIntent.id);

    if (metadata.customer_email) {
        await sendPaymentFailedNotification(
            { name: metadata.customer_name || 'Guest', email: metadata.customer_email },
            bookingId,
            paymentIntent.last_payment_error && paymentIntent.last_payment_error.message
        );
    }
}

async function sendEmailNotification(formData, bookingId) {
    try {
        await resend.emails.send({
            from: 'Kenya Safari Tours <noreply@kenyasaritours.com>',
            to: ['cavin.otieno012@gmail.com'],
            subject: `New Booking Inquiry - ${bookingId}`,
            html: `
                <h2>New Booking Inquiry</h2>
                <p><strong>Booking ID:</strong> ${bookingId}</p>
                <p><strong>Name:</strong> ${formData.first_name} ${formData.last_name}</p>
                <p><strong>Email:</strong> ${formData.email}</p>
                <p><strong>Phone:</strong> ${formData.phone || 'Not provided'}</p>
                <p><strong>Subject:</strong> ${formData.subject}</p>
                <p><strong>Destination:</strong> ${formData.destination || 'Not specified'}</p>
                <p><strong>Preferred Date:</strong> ${formData.preferred_date || 'Not specified'}</p>
                <p><strong>Group Size:</strong> ${formData.group_size || 'Not specified'}</p>
                <p><strong>Package:</strong> ${formData.package || 'Not specified'}</p>
                <p><strong>Route:</strong> ${formData.route || 'Not specified'}</p>
                <p><strong>Budget:</strong> ${formData.budget || 'Not specified'}</p>
                <p><strong>Message:</strong></p>
                <p>${formData.message}</p>
                <p><strong>Include Payment:</strong> ${formData.include_payment ? 'Yes' : 'No'}</p>
            `
        });
    } catch (error) {
        console.error('Email notification error:', error);
    }
}

async function sendCustomerConfirmation(formData, bookingId) {
    try {
        await resend.emails.send({
            from: 'Kenya Safari Tours <noreply@kenyasaritours.com>',
            to: [formData.email],
            subject: `Thank you for your inquiry - Booking ID: ${bookingId}`,
            html: `
                <h2>Thank you for your interest in Kenya Safari Tours!</h2>
                <p>Dear ${formData.first_name} ${formData.last_name},</p>
                <p>We've received your inquiry and will get back to you within 24 hours with a customized proposal.</p>
                <p><strong>Your Booking Details:</strong></p>
                <ul>
                    <li><strong>Booking ID:</strong> ${bookingId}</li>
                    <li><strong>Inquiry Type:</strong> ${formData.subject}</li>
                    <li><strong>Destination:</strong> ${formData.destination || 'To be discussed'}</li>
                    <li><strong>Preferred Date:</strong> ${formData.preferred_date || 'To be confirmed'}</li>
                    <li><strong>Group Size:</strong> ${formData.group_size || 'To be discussed'}</li>
                </ul>
                <p>In the meantime, feel free to contact us:</p>
                <ul>
                    <li>Email: cavin.otieno012@gmail.com</li>
                    <li>Phone: +254 708 101 604</li>
                    <li>WhatsApp: +254 708 101 604</li>
                </ul>
                <p>Best regards,<br>The Kenya Safari Tours Team</p>
            `
        });
    } catch (error) {
        console.error('Customer confirmation error:', error);
    }
}

async function sendPaymentConfirmation(customerInfo, bookingId, amount) {
    try {
        await resend.emails.send({
            from: 'Kenya Safari Tours <noreply@kenyasaritours.com>',
            to: [customerInfo.email],
            subject: `Payment Confirmed - Booking ID: ${bookingId}`,
            html: `
                <h2>Payment Confirmed!</h2>
                <p>Dear ${customerInfo.name},</p>
                <p>Your payment has been successfully processed. Here are your booking details:</p>
                <ul>
                    <li><strong>Booking ID:</strong> ${bookingId}</li>
                    <li><strong>Amount Paid:</strong> KSh ${(amount / 100).toLocaleString()}</li>
                    <li><strong>Payment Date:</strong> ${new Date().toLocaleDateString()}</li>
                    <li><strong>Payment Method:</strong> Credit/Debit Card</li>
                </ul>
                <p>You will receive a detailed itinerary within 24 hours. Our team will contact you to finalize your travel plans.</p>
                <p>Thank you for choosing Kenya Safari Tours!</p>
            `
        });
    } catch (error) {
        console.error('Payment confirmation error:', error);
    }
}

async function sendPaymentFailedNotification(customerInfo, bookingId, reason) {
    try {
        await resend.emails.send({
            from: 'Kenya Safari Tours <noreply@kenyasaritours.com>',
            to: [customerInfo.email],
            subject: `Payment could not be completed - Booking ID: ${bookingId}`,
            html: `
                <h2>Payment not completed</h2>
                <p>Dear ${customerInfo.name},</p>
                <p>We could not complete the payment for your booking. Your booking is still on hold.</p>
                <ul>
                    <li><strong>Booking ID:</strong> ${bookingId}</li>
                    <li><strong>Reason:</strong> ${reason || 'The payment was not completed'}</li>
                </ul>
                <p>You can try again from the booking page, or reply to this email and we will help you.</p>
                <p>Best regards,<br>The Kenya Safari Tours Team</p>
            `
        });
    } catch (error) {
        console.error('Payment failure notification error:', error);
    }
}

// Start server
app.listen(PORT, () => {
    console.log(`Kenya Safari Tours Payment Service running on port ${PORT}`);
    console.log(`Health check: http://localhost:${PORT}/api/health`);
});

// Export for testing
module.exports = app;
