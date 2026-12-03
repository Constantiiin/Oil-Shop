import { Router } from "express"
import { z } from "zod"
import { db } from "../db"
import { stripe } from "../lib/stripe"
import products from "../constants/products.json"

export const ordersRouter = Router()

const checkoutSchema = z.object({
  name: z.string().trim().min(1),
  email: z.string().trim().email(),
  items: z
    .array(
      z.object({
        id: z.number().int(),
        quantity: z.number().int().min(1).max(20),
      }),
    )
    .min(1),
})

// creează comanda „pending” și plata
ordersRouter.post("/checkout", async (req, res) => {
  const body = checkoutSchema.safeParse(req.body)
  if (!body.success) {
    res.status(400).json({ message: "Invalid order" })
    return
  }

  // prețurile le luăm de pe server, nu din browser
  const lines = []
  for (const entry of body.data.items) {
    const product = products.find((p) => p.id === entry.id)
    if (product == null) {
      res.status(400).json({ message: "Invalid product" })
      return
    }
    lines.push({
      id: product.id,
      name: `${product.category} ${product.name}`,
      priceCents: product.priceCents,
      quantity: entry.quantity,
    })
  }

  const totalCents = lines.reduce(
    (sum, line) => sum + line.priceCents * line.quantity,
    0,
  )

  const order = await db.order.create({
    data: {
      customerName: body.data.name,
      email: body.data.email,
      items: lines,
      totalCents,
      status: "pending",
    },
  })

  const paymentIntent = await stripe.paymentIntents.create({
    amount: totalCents,
    currency: "gbp",
    automatic_payment_methods: { enabled: true },
    receipt_email: body.data.email,
    description: `Constantin's Oils order – ${lines.length} product(s)`,
    metadata: { app: "oil-shop", orderId: order.id },
  })

  res.json({
    clientSecret: paymentIntent.client_secret,
    orderId: order.id,
    totalCents,
  })
})