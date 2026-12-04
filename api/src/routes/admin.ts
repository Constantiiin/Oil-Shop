import { Router, Request, Response } from "express"
import { z } from "zod"
import { db as prisma } from "../db"
import { stripe } from "../lib/stripe"
import products from "../constants/products.json"
import { getService } from "../constants/services"
import { addHours, toBookingDate } from "../utils/bookingTime"
import { getFreeSlots } from "./bookings"

const router = Router()

type OrderItem = { id: number; quantity: number }

// „confirmed” = adăugată de mine la telefon, „paid” = avans plătit online
const ACTIVE_STATUSES = ["confirmed", "paid"]
const VISIBLE_STATUSES = ["confirmed", "paid", "completed"]

const productById = new Map(products.map((p) => [p.id, p]))

function productName(id: number) {
  const product = productById.get(id)
  return product ? `${product.category} ${product.name}` : `Product #${id}`
}

// prinde erorile, ca serverul să nu rămână agățat
type Handler = (req: Request, res: Response) => Promise<void>
const safe = (fn: Handler) => (req: Request, res: Response) => {
  fn(req, res).catch((err) => {
    console.error(err)
    res.status(500).json({ error: "Something went wrong" })
  })
}

/* ---------- Programări ---------- */

// programările dintr-un interval (luna din calendar)
router.get(
  "/bookings",
  safe(async (req, res) => {
    const from = new Date(String(req.query.from))
    const to = new Date(String(req.query.to))
    if (isNaN(from.getTime()) || isNaN(to.getTime())) {
      res.status(400).json({ error: "Invalid date range" })
      return
    }

    const bookings = await prisma.booking.findMany({
      where: {
        startsAt: { gte: from, lt: to },
        status: { in: VISIBLE_STATUSES },
      },
      orderBy: { startsAt: "asc" },
    })
    res.json(bookings)
  }),
)

const phoneBookingSchema = z.object({
  serviceId: z.string(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startTime: z.string().regex(/^\d{2}:00$/),
  name: z.string().trim().min(1),
  phone: z.string().trim().min(5),
  registration: z.string().trim().min(2),
  // emailul e opțional la telefon
  email: z.union([z.string().trim().email(), z.literal("")]).default(""),
})

// programare adăugată de mine, când mă sună cineva (fără avans)
router.post(
  "/bookings",
  safe(async (req, res) => {
    const body = phoneBookingSchema.safeParse(req.body)
    if (!body.success) {
      res
        .status(400)
        .json({ error: "Please fill in name, phone and registration" })
      return
    }
    const data = body.data

    const service = getService(data.serviceId)
    if (service == null) {
      res.status(400).json({ error: "Invalid service" })
      return
    }

    // aceleași reguli ca la clienți: program, trecut, 2 boxe
    const freeSlots = await getFreeSlots(data.date, service.hours)
    if (!freeSlots.includes(data.startTime)) {
      res.status(409).json({ error: "That time is no longer available" })
      return
    }

    const startsAt = toBookingDate(data.date, data.startTime)

    const booking = await prisma.booking.create({
      data: {
        serviceId: service.id,
        customerName: data.name,
        email: data.email,
        phone: data.phone,
        registration: data.registration.toUpperCase(),
        startsAt,
        endsAt: addHours(startsAt, service.hours),
        totalPrice: service.price,
        deposit: 0,
        marketingConsent: false,
        status: "confirmed",
      },
    })
    res.status(201).json(booking)
  }),
)

router.patch(
  "/bookings/:id/complete",
  safe(async (req, res) => {
    const booking = await prisma.booking.findUnique({
      where: { id: String(req.params.id) },
    })
    if (booking == null || !ACTIVE_STATUSES.includes(booking.status)) {
      res.status(400).json({ error: "This booking can't be completed" })
      return
    }

    const updated = await prisma.booking.update({
      where: { id: booking.id },
      data: { status: "completed" },
    })
    res.json(updated)
  }),
)

// anulează și, dacă a plătit avans, îl returnează prin Stripe
router.post(
  "/bookings/:id/cancel",
  safe(async (req, res) => {
    const booking = await prisma.booking.findUnique({
      where: { id: String(req.params.id) },
    })
    if (booking == null || !ACTIVE_STATUSES.includes(booking.status)) {
      res.status(400).json({ error: "This booking can't be cancelled" })
      return
    }

    let refunded = false
    if (booking.status === "paid" && booking.deposit > 0) {
      // găsim plata după bookingId-ul pus în metadata la checkout
      const result = await stripe.paymentIntents.search({
        query: `metadata['bookingId']:'${booking.id}' AND status:'succeeded'`,
      })
      const paymentIntent = result.data[0]
      if (paymentIntent != null) {
        await stripe.refunds.create({ payment_intent: paymentIntent.id })
        refunded = true
      }
    }

    // „cancelled” nu mai ocupă ora, deci se eliberează în calendarul clienților
    const updated = await prisma.booking.update({
      where: { id: booking.id },
      data: { status: "cancelled" },
    })
    res.json({ booking: updated, refunded })
  }),
)

/* ---------- Comenzi ---------- */

router.get(
  "/orders",
  safe(async (_req, res) => {
    const orders = await prisma.order.findMany({
      where: { status: { in: ["paid", "collected", "refunded"] } },
      orderBy: { createdAt: "desc" },
      take: 50,
    })

    res.json(
      orders.map((order) => ({
        ...order,
        items: (order.items as unknown as OrderItem[]).map((item) => ({
          ...item,
          name: productName(item.id),
        })),
      })),
    )
  }),
)

router.patch(
  "/orders/:id/collected",
  safe(async (req, res) => {
    const order = await prisma.order.findUnique({
      where: { id: String(req.params.id) },
    })
    if (order == null || order.status !== "paid") {
      res.status(400).json({ error: "Only paid orders can be collected" })
      return
    }

    const updated = await prisma.order.update({
      where: { id: order.id },
      data: { status: "collected" },
    })
    res.json(updated)
  }),
)

// returnează banii pe o comandă (de ex. ulei greșit sau stricat)
router.post(
  "/orders/:id/refund",
  safe(async (req, res) => {
    const order = await prisma.order.findUnique({
      where: { id: String(req.params.id) },
    })
    if (order == null || !["paid", "collected"].includes(order.status)) {
      res.status(400).json({ error: "This order can't be refunded" })
      return
    }

    // găsim plata după orderId-ul pus în metadata la checkout
    const result = await stripe.paymentIntents.search({
      query: `metadata['orderId']:'${order.id}' AND status:'succeeded'`,
    })
    const paymentIntent = result.data[0]
    if (paymentIntent == null) {
      res
        .status(404)
        .json({ error: "Payment not found in Stripe, try again in a minute" })
      return
    }

    await stripe.refunds.create({ payment_intent: paymentIntent.id })

    const updated = await prisma.order.update({
      where: { id: order.id },
      data: { status: "refunded" },
    })
    res.json(updated)
  }),
)

/* ---------- Rezumatul lunii ---------- */

router.get(
  "/stats",
  safe(async (req, res) => {
    const year = Number(req.query.year)
    const month = Number(req.query.month) // 1–12
    if (!year || !month) {
      res.status(400).json({ error: "Invalid month" })
      return
    }

    const start = new Date(Date.UTC(year, month - 1, 1))
    const end = new Date(Date.UTC(year, month, 1))

    const bookings = await prisma.booking.findMany({
      where: {
        startsAt: { gte: start, lt: end },
        status: { in: VISIBLE_STATUSES },
      },
      select: { deposit: true },
    })

    const orders = await prisma.order.findMany({
      where: {
        createdAt: { gte: start, lt: end },
        status: { in: ["paid", "collected"] },
      },
      select: { items: true, totalCents: true },
    })

    // cel mai vândut ulei
    const sold = new Map<number, number>()
    for (const order of orders) {
      for (const item of order.items as unknown as OrderItem[]) {
        sold.set(item.id, (sold.get(item.id) ?? 0) + item.quantity)
      }
    }
    let topSeller: { name: string; quantity: number } | null = null
    for (const [id, quantity] of sold) {
      if (topSeller == null || quantity > topSeller.quantity) {
        topSeller = { name: productName(id), quantity }
      }
    }

    res.json({
      bookings: bookings.length,
      depositsTotal: bookings.reduce((sum, b) => sum + b.deposit, 0),
      shopTotalCents: orders.reduce((sum, o) => sum + o.totalCents, 0),
      topSeller,
    })
  }),
)

export const adminRouter = router
