import express, { Request, Response } from "express";
import dotenv from "dotenv";
import { stripe } from "./stripe.js";

dotenv.config();

const app = express();

app.use(express.json());

interface PaymentRequest {
  name: string;
  email: string;
  amount: number;
}

app.post(
  "/api/create-payment",
  async (req: Request, res: Response) => {
    try {
      const { name, email, amount } =
        req.body as PaymentRequest;
      if (!name || !email || !Number.isInteger(amount) || amount <= 0) {
        res.status(400).json({
          error: "Valid name, email and amount are required"
        });
        return;
      }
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
      console.error(error);

      res.status(500).json({
        error: "Unable to create payment session"
      });
    }
  }
);

// Redirects to the full Stripe Checkout URL (including its #fragment, which
// terminals often truncate when the long URL is clicked directly).
app.get("/pay/:sessionId", async (req: Request, res: Response) => {
  try {
    const session = await stripe.checkout.sessions.retrieve(
      req.params.sessionId as string
    );
    if (session.status !== "open" || !session.url) {
      res.status(410).send(`Checkout session is ${session.status}; create a new payment.`);
      return;
    }
    res.redirect(303, session.url);
  } catch (error) {
    console.error(error);
    res.status(404).send("Checkout session not found");
  }
});

app.listen(process.env.PORT || 3000, () => {
  console.log("Server running on port 3000");
});
