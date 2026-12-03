import { Router } from "express"
import Stripe from "stripe"
import { stripe } from "../lib/stripe"
import { env } from "../config"
import { db } from "../db"
import { getService } from "../constants/services"
import { formatBookingDay, formatBookingTime } from "../utils/bookingTime"
import {
  sendBookingConfirmation,
  sendNewBookingNotification,
} from "../lib/mailer"

export const stripeRouter = Router()

stripeRouter.post("/booking-paid", async (req, res) => {
  const signature = req.headers["stripe-signature"]

  if (signature == null || req.body == null) {
    res.status(400).json({ message: "No signature" })
    return
  }

  let event: Stripe.Event
  try {
    event = stripe.webhooks.constructEvent(
      req.body,
      signature,
      env.STRIPE_WEBHOOK_SECRET,
    )
  } catch (e) {
    res.status(400).json({
      message: `Webhook Error: ${e instanceof Error ? e.message : "unknown"}`,
    })
    return
  }

  if (event.type !== "payment_intent.succeeded") {
    res.sendStatus(200)
    return
  }

  const paymentIntent = event.data.object as Stripe.PaymentIntent

  // același cont Stripe ca ConstanTrader – ignorăm plățile care nu sunt ale magazinului
  if (
    paymentIntent.metadata.app !== "oil-shop" ||
    paymentIntent.metadata.bookingId == null
  ) {
    res.sendStatus(200)
    return
  }

  await handleBookingPaid(paymentIntent.metadata.bookingId)
  res.sendStatus(200)
})

async function handleBookingPaid(bookingId: string) {
  const booking = await db.booking.findUnique({ where: { id: bookingId } })
  if (booking == null) return

  // Stripe poate trimite același eveniment de două ori – nu trimitem emailurile din nou
  if (booking.status === "paid") return

  await db.booking.update({
    where: { id: bookingId },
    data: { status: "paid" },
  })

  const service = getService(booking.serviceId)
  if (service == null) return

  const emailData = {
    name: booking.customerName,
    email: booking.email,
    date: formatBookingDay(booking.startsAt),
    startTime: formatBookingTime(booking.startsAt),
    registration: booking.registration,
    phone: booking.phone,
  }

  // dacă Brevo dă eroare, plata rămâne înregistrată – doar logăm
  try {
    await sendBookingConfirmation(emailData, service)
    await sendNewBookingNotification(emailData, service)
  } catch (e) {
    console.error("Booking email failed:", e)
  }
}