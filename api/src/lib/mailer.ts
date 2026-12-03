import { brevoApi } from "./brevo"
import { env } from "../config"

type BookingEmailData = {
  name: string
  email: string
  date: string // ex: "Thu 17 Dec"
  startTime: string // ex: "09:00"
  registration: string
  phone: string
}

type ServiceEmailData = {
  name: string
  price: number
  deposit: number
  hours: number
  includes: readonly string[]
}

// confirmarea pentru client
export function sendBookingConfirmation(
  booking: BookingEmailData,
  service: ServiceEmailData,
) {
  const due = service.price - service.deposit
  return sendEmail({
    email: booking.email,
    subject: `Your ${service.name} is booked – ${booking.date}, ${booking.startTime}`,
    htmlContent: `
      <h1>Thank you for booking with Constantin's Oils</h1>
      <p>Hi ${escapeHtml(booking.name)},</p>
      <p>Your <strong>${service.name}</strong> is booked for
      <strong>${booking.date} at ${booking.startTime}</strong> (approx. ${service.hours}h).</p>
      <p>Vehicle: ${escapeHtml(booking.registration)}</p>
      <ul>${service.includes.map((line) => `<li>${line}</li>`).join("")}</ul>
      <p>Total: £${service.price}<br>Deposit paid: £${service.deposit}<br>Due on the day: £${due}</p>
      <p>Free cancellation up to 24 hours before. After that the deposit is kept.</p>
    `,
    textContent: `Thank you for booking with Constantin's Oils
Hi ${booking.name},
Your ${service.name} is booked for ${booking.date} at ${booking.startTime} (approx. ${service.hours}h).
Vehicle: ${booking.registration}
${service.includes.map((line) => `- ${line}`).join("\n")}
Total: £${service.price} · Deposit paid: £${service.deposit} · Due on the day: £${due}
Free cancellation up to 24 hours before. After that the deposit is kept.`,
  })
}

// pentru „Find booking”
export function sendBookingsList(
  email: string,
  bookings: { booking: BookingEmailData; service: ServiceEmailData }[],
) {
  if (bookings.length === 0) return

  const lines = bookings.map(
    ({ booking, service }) =>
      `${service.name} – ${booking.date}, ${booking.startTime} (${booking.registration})`,
  )

  return sendEmail({
    email,
    subject: "Your Constantin's Oils bookings",
    htmlContent: `
      <h1>Your upcoming bookings</h1>
      <p>${lines.map(escapeHtml).join("<br>")}</p>
    `,
    textContent: `Your upcoming bookings\n${lines.join("\n")}`,
  })
}

// notificare pentru tine
export function sendNewBookingNotification(
  booking: BookingEmailData,
  service: ServiceEmailData,
) {
  return sendEmail({
    email: env.BOOKINGS_NOTIFY_EMAIL,
    subject: `New booking: ${service.name} – ${booking.date}, ${booking.startTime}`,
    htmlContent: `
      <p><strong>${service.name}</strong> – ${booking.date}, ${booking.startTime}</p>
      <p>Customer: ${escapeHtml(booking.name)} · ${escapeHtml(booking.email)} · ${escapeHtml(booking.phone)}</p>
      <p>Vehicle: ${escapeHtml(booking.registration)}</p>
    `,
    textContent: `${service.name} – ${booking.date}, ${booking.startTime}
Customer: ${booking.name} · ${booking.email} · ${booking.phone}
Vehicle: ${booking.registration}`,
  })
}


type OrderEmailData = {
  id: string
  customerName: string
  email: string
  totalCents: number
  items: { name: string; priceCents: number; quantity: number }[]
}

function formatPounds(cents: number) {
  return `£${(cents / 100).toFixed(2)}`
}

// confirmarea comenzii pentru client
export function sendOrderConfirmation(order: OrderEmailData) {
  const lines = order.items.map(
    (item) =>
      `${item.quantity} × ${item.name} – ${formatPounds(item.priceCents * item.quantity)}`,
  )

  return sendEmail({
    email: order.email,
    subject: `Your Constantin's Oils order is confirmed – ${formatPounds(order.totalCents)}`,
    htmlContent: `
      <h1>Thank you for your order</h1>
      <p>Hi ${escapeHtml(order.customerName)},</p>
      <p>We've received your payment. Here's what you ordered:</p>
      <ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>
      <p><strong>Total paid: ${formatPounds(order.totalCents)}</strong></p>
      <p>Order reference: ${order.id.slice(0, 8).toUpperCase()}</p>
    `,
    textContent: `Thank you for your order
Hi ${order.customerName},
We've received your payment. Here's what you ordered:
${lines.join("\n")}
Total paid: ${formatPounds(order.totalCents)}
Order reference: ${order.id.slice(0, 8).toUpperCase()}`,
  })
}

// notificare pentru tine
export function sendNewOrderNotification(order: OrderEmailData) {
  const lines = order.items.map((item) => `${item.quantity} × ${item.name}`)

  return sendEmail({
    email: env.BOOKINGS_NOTIFY_EMAIL,
    subject: `New order: ${formatPounds(order.totalCents)} – ${order.customerName}`,
    htmlContent: `
      <p>Customer: ${escapeHtml(order.customerName)} · ${escapeHtml(order.email)}</p>
      <ul>${lines.map((line) => `<li>${escapeHtml(line)}</li>`).join("")}</ul>
      <p><strong>Total: ${formatPounds(order.totalCents)}</strong></p>
    `,
    textContent: `Customer: ${order.customerName} · ${order.email}
${lines.join("\n")}
Total: ${formatPounds(order.totalCents)}`,
  })
}

function sendEmail({
  email,
  ...options
}: {
  email: string
  subject: string
  htmlContent: string
  textContent: string
}) {
  const sender = {
    name: "Constantin's Oils",
    email: env.BREVO_SENDER_EMAIL,
  }

  return brevoApi.post("/smtp/email", {
    sender,
    replyTo: sender,
    to: [{ email }],
    ...options,
  })
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}