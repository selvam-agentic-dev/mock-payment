import express, { NextFunction, Request, Response } from "express";
import dotenv from "dotenv";
import { randomUUID } from "node:crypto";
import { stripe } from "./stripe.js";
import { errorFields, logger, maskEmail } from "./logger.js";

dotenv.config();

const app = express();

app.use(express.json());

// Request logging: tags each request with an id (also returned as X-Request-Id)
// and logs method, path, status and duration when the response finishes.
app.use((req: Request, res: Response, next: NextFunction) => {
  const requestId = req.get("x-request-id") ?? randomUUID();
  const start = process.hrtime.bigint();
  res.locals.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);

  res.on("finish", () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    const fields = {
      requestId,
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs: Math.round(durationMs)
    };
    if (res.statusCode >= 500) logger.error("Request failed", fields);
    else if (res.statusCode >= 400) logger.warn("Request completed with client error", fields);
    else logger.info("Request completed", fields);
  });

  next();
});

interface PaymentRequest {
  name: string;
  email: string;
  amount: number;
}

app.post(
  "/api/create-payment",
  async (req: Request, res: Response) => {
    const requestId = res.locals.requestId as string;
    try {
      const { name, email, amount } =
        (req.body ?? {}) as PaymentRequest;
      if (!name || !email || !Number.isInteger(amount) || amount <= 0) {
        logger.warn("Payment request rejected: invalid input", {
          requestId,
          hasName: Boolean(name),
          hasEmail: Boolean(email),
          amount
        });
        res.status(400).json({
          error: "Valid name, email and amount are required"
        });
        return;
      }

      logger.debug("Creating Stripe checkout session", {
        requestId,
        email: maskEmail(email),
        amount,
        currency: "aed"
      });

      const session = await stripe.checkout.sessions.create({
        mode: "payment",

        customer_email: email,

        line_items: [
          {
            price_data: {
              currency: "aed",
              product_data: {
                name: "Payment",
                description: `Payment requested for ${name}`
              },
              unit_amount: amount * 100
            },
            quantity: 1
          }
        ],

        metadata: {
          customer_name: name
        },

        success_url: "https://example.com/success",
        cancel_url: "https://example.com/cancel"
      });

      logger.info("Checkout session created", {
        requestId,
        sessionId: session.id,
        email: maskEmail(email),
        amount,
        currency: "aed"
      });

      res.json({
        success: true,
        customer: name,
        email,
        amount,
        payment_url: session.url,
        // Short link that is safe to click from a terminal; redirects to payment_url
        checkout_link: `${req.protocol}://${req.get("host")}/pay/${session.id}`,
        session_id: session.id
      });

    } catch (error) {
      logger.error("Failed to create checkout session", {
        requestId,
        ...errorFields(error)
      });

      res.status(500).json({
        error: "Unable to create payment session"
      });
    }
  }
);

// Redirects to the full Stripe Checkout URL (including its #fragment, which
// terminals often truncate when the long URL is clicked directly).
app.get("/pay/:sessionId", async (req: Request, res: Response) => {
  const requestId = res.locals.requestId as string;
  const sessionId = req.params.sessionId as string;
  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.status !== "open" || !session.url) {
      logger.warn("Checkout session is no longer open", {
        requestId,
        sessionId,
        sessionStatus: session.status
      });
      res.status(410).send(`Checkout session is ${session.status}; create a new payment.`);
      return;
    }
    logger.info("Redirecting to Stripe Checkout", { requestId, sessionId });
    res.redirect(303, session.url);
  } catch (error) {
    logger.warn("Checkout session lookup failed", {
      requestId,
      sessionId,
      ...errorFields(error)
    });
    res.status(404).send("Checkout session not found");
  }
});

const port = Number(process.env.PORT) || 3000;

if (!process.env.STRIPE_SECRET_KEY) {
  logger.error("STRIPE_SECRET_KEY is not set; Stripe calls will fail. Copy .env-example to .env and set it.");
} else if (!process.env.STRIPE_SECRET_KEY.startsWith("sk_test_")) {
  logger.warn("STRIPE_SECRET_KEY is not a test key (sk_test_...); real payments may be created.");
}

const server = app.listen(port, () => {
  logger.info("Server started", {
    port,
    env: process.env.NODE_ENV ?? "development",
    logLevel: process.env.LOG_LEVEL ?? "info"
  });
});

server.on("error", (error) => {
  logger.error("Server failed to start", { port, ...errorFields(error) });
  process.exit(1);
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    logger.info("Shutting down", { signal });
    server.close(() => process.exit(0));
  });
}

process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled promise rejection", errorFields(reason));
});

process.on("uncaughtException", (error) => {
  logger.error("Uncaught exception", errorFields(error));
  process.exit(1);
});
