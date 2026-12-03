import express from "express"
import cors from "cors"
import { env } from "./config"
import { bookingsRouter } from "./routes/bookings"
import { ordersRouter } from "./routes/orders"
import { stripeRouter } from "./routes/stripe"

const app = express()

app.use(cors({ origin: env.CLIENT_URL }))

// webhook-ul are nevoie de body „brut”, deci vine înainte de express.json
app.use("/stripe-webhooks", express.raw({ type: "*/*" }), stripeRouter)
app.use(express.json())

app.get("/", (req, res) => {
  res.json({ status: "ok" })
})

app.use("/bookings", bookingsRouter)
app.use("/orders", ordersRouter)

app.listen(env.PORT, () => {
  console.log(`API running on http://localhost:${env.PORT}`)
})