import { Router } from "express"
import { Booking } from "@prisma/client"
import { z } from "zod"
import { db } from "../db"
import { stripe } from "../lib/stripe"
import { BAYS, getOpeningHours, getService } from "../constants/services"
import {
  addHours,
  formatBookingDay,
  formatBookingTime,
  toBookingDate,
} from "../utils/bookingTime"
import { sendBookingsList } from "../lib/mailer"

export const bookingsRouter = Router()

// o programare neplătită ține ora 30 de minute, apoi se eliberează singură
const PENDING_HOLD_MINUTES = 30

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
const timeSchema = z.string().regex(/^\d{2}:00$/)

// programările care ocupă loc între două momente
function getActiveBookings(from: Date, to: Date) {
  const pendingCutoff = new Date(Date.now() - PENDING_HOLD_MINUTES * 60 * 1000)
  return db.booking.findMany({
    where: {
      startsAt: { gte: from, lt: to },
      OR: [
        { status: { in: ["confirmed", "paid", "completed"] } },
        { status: "pending", createdAt: { gt: pendingCutoff } },
      ],
    },
  })
}

// doar calcul: ce ore sunt libere într-o zi, pentru o durată
function computeFreeSlots(date: string, hours: number, bookings: Booking[]) {
  const openingHours = getOpeningHours(date)
  if (openingHours == null) return [] // zi închisă
  const [open, close] = openingHours

  const slots: string[] = []
  for (let hour = open; hour + hours <= close; hour++) {
    const time = `${String(hour).padStart(2, "0")}:00`
    const start = toBookingDate(date, time)
    const end = addHours(start, hours)

    if (start.getTime() < Date.now()) continue // nu în trecut

    // câte programări se suprapun cu ora asta
    const overlapping = bookings.filter(
      (b) => b.startsAt < end && b.endsAt > start,
    ).length

    if (overlapping < BAYS) slots.push(time)
  }
  return slots
}

export async function getFreeSlots(date: string, hours: number) {
  const dayStart = toBookingDate(date, "00:00")
  const bookings = await getActiveBookings(dayStart, addHours(dayStart, 24))
  return computeFreeSlots(date, hours, bookings)
}

// orele libere pentru o zi și un serviciu
bookingsRouter.get("/availability", async (req, res) => {
  const query = z
    .object({ date: dateSchema, serviceId: z.string() })
    .safeParse(req.query)
  if (!query.success) {
    res.status(400).json({ message: "Invalid query" })
    return
  }

  const service = getService(query.data.serviceId)
  if (service == null) {
    res.status(400).json({ message: "Invalid service" })
    return
  }

  res.json({ slots: await getFreeSlots(query.data.date, service.hours) })
})

// starea fiecărei zile din lună: closed | full | free
bookingsRouter.get("/availability/month", async (req, res) => {
  const query = z
    .object({ month: z.string().regex(/^\d{4}-\d{2}$/), serviceId: z.string() })
    .safeParse(req.query)
  if (!query.success) {
    res.status(400).json({ message: "Invalid query" })
    return
  }

  const service = getService(query.data.serviceId)
  if (service == null) {
    res.status(400).json({ message: "Invalid service" })
    return
  }

  const monthStart = toBookingDate(`${query.data.month}-01`, "00:00")
  const nextMonth = new Date(monthStart)
  nextMonth.setUTCMonth(nextMonth.getUTCMonth() + 1)

  const bookings = await getActiveBookings(monthStart, nextMonth)

  const days: Record<string, "closed" | "full" | "free"> = {}
  for (
    let d = new Date(monthStart);
    d < nextMonth;
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    const date = d.toISOString().slice(0, 10)

    if (getOpeningHours(date) == null) {
      days[date] = "closed"
      continue
    }

    days[date] =
      computeFreeSlots(date, service.hours, bookings).length > 0
        ? "free"
        : "full"
  }

  res.json({ days })
})

const checkoutSchema = z.object({
  serviceId: z.string(),
  date: dateSchema,
  startTime: timeSchema,
  name: z.string().trim().min(1),
  email: z.string().trim().email(),
  phone: z.string().trim().min(5),
  registration: z.string().trim().min(2),
  marketingConsent: z.boolean().default(false),
  acceptedDepositTerms: z.literal(true),
})

// creează programarea „pending” și plata avansului
bookingsRouter.post("/checkout", async (req, res) => {
  const body = checkoutSchema.safeParse(req.body)
  if (!body.success) {
    res.status(400).json({ message: "Invalid booking details" })
    return
  }
  const data = body.data

  const service = getService(data.serviceId)
  if (service == null) {
    res.status(400).json({ message: "Invalid service" })
    return
  }

  // verificăm din nou pe server – poate a luat altcineva ora între timp
  const freeSlots = await getFreeSlots(data.date, service.hours)
  if (!freeSlots.includes(data.startTime)) {
    res.status(409).json({ message: "That time is no longer available" })
    return
  }

  const startsAt = toBookingDate(data.date, data.startTime)

  const booking = await db.booking.create({
    data: {
      serviceId: service.id,
      customerName: data.name,
      email: data.email,
      phone: data.phone,
      registration: data.registration.toUpperCase(),
      startsAt,
      endsAt: addHours(startsAt, service.hours),
      totalPrice: service.price,
      deposit: service.deposit,
      marketingConsent: data.marketingConsent,
      status: "pending",
    },
  })

  const paymentIntent = await stripe.paymentIntents.create({
    amount: service.deposit * 100,
    currency: "gbp",
    automatic_payment_methods: { enabled: true },
    receipt_email: data.email,
    description: `${service.name} deposit – ${formatBookingDay(startsAt)} ${data.startTime}`,
    // „app” ca să deosebim plățile magazinului de cele de la ConstanTrader
    metadata: { app: "oil-shop", bookingId: booking.id },
  })

  res.json({ clientSecret: paymentIntent.client_secret, bookingId: booking.id })
})

// trimite pe email programările viitoare
bookingsRouter.post("/find", async (req, res) => {
  const body = z
    .object({ email: z.string().trim().email() })
    .safeParse(req.body)
  if (!body.success) {
    res.status(400).json({ message: "Please enter a valid email" })
    return
  }

  const bookings = await db.booking.findMany({
    where: {
      email: { equals: body.data.email, mode: "insensitive" },
      status: { in: ["confirmed", "paid", "completed"] },
      startsAt: { gte: new Date() },
    },
    orderBy: { startsAt: "asc" },
  })

  const items = bookings.flatMap((booking) => {
    const service = getService(booking.serviceId)
    if (service == null) return []
    return [
      {
        booking: {
          name: booking.customerName,
          email: booking.email,
          date: formatBookingDay(booking.startsAt),
          startTime: formatBookingTime(booking.startsAt),
          registration: booking.registration,
          phone: booking.phone,
        },
        service,
      },
    ]
  })

  try {
    await sendBookingsList(body.data.email, items)
  } catch (error) {
    console.error("Email failed:", error)
  }

  // același mesaj indiferent dacă găsim ceva, ca să nu dezvăluim cine a rezervat
  res.json({
    message: "If you have upcoming bookings, we've emailed them to you",
  })
})
