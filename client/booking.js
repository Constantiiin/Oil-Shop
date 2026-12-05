import {
  startOfMonth,
  startOfWeek,
  endOfMonth,
  endOfWeek,
  eachDayOfInterval,
  isSameMonth,
  isSameDay,
  format,
  addMonths,
  subMonths,
  isBefore,
  startOfDay,
} from "date-fns"
import { loadStripe } from "@stripe/stripe-js"
import { OIL_SERVICES, OPENING_HOURS } from "./services.js"

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3001"
const MY_BOOKINGS_KEY = "OIL_SHOP-bookings"
const DETAILS_KEY = "OIL_SHOP-details"
const LOADING_DOTS = `<span class="loading-dots" aria-hidden="true"><span></span><span></span><span></span></span>`

const bookingSection = document.querySelector("[data-booking]")
const serviceContainer = document.querySelector("[data-service-options]")
const serviceTemplate = document.querySelector("#service-option-template")
const bookingFormTemplate = document.querySelector("#booking-form-template")
const paymentTemplate = document.querySelector("#payment-template")
const openingHoursElement = document.querySelector("[data-opening-hours]")
const bookingPanel = document.querySelector("[data-booking-panel]")
const monthTitle = document.querySelector("[data-month-title]")
const calendarDays = document.querySelector("[data-calendar-days]")
const sideTitle = document.querySelector("[data-side-title]")
const sidePrice = document.querySelector("[data-side-price]")
const slotsContainer = document.querySelector("[data-slots]")
const findForm = document.querySelector("[data-find-booking]")
const findMessage = document.querySelector("[data-find-message]")
const depositModal = document.querySelector("[data-deposit-modal]")
let findTimeout

// cheia PUBLICĂ (pk_test) – ca stripePromise din ConstanTrader
const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY)

// starea: ca useState-urile din CarePage
let selectedService
let monthDate = new Date()
let selectedDate
let selectedTime
let monthAvailability = {} // { "2026-12-10": "free" | "full" | "closed" }
let slots = []
let isLoadingSlots = false

/* ---------- Programările MELE (copie în localStorage) ---------- */

function getMyBookings() {
  try {
    return JSON.parse(localStorage.getItem(MY_BOOKINGS_KEY)) || []
  } catch {
    return []
  }
}

function saveMyBooking(booking) {
  localStorage.setItem(
    MY_BOOKINGS_KEY,
    JSON.stringify([...getMyBookings(), booking]),
  )
}

// datele clientului, ca să se completeze singure data viitoare
function getSavedDetails() {
  try {
    return JSON.parse(localStorage.getItem(DETAILS_KEY))
  } catch {
    return null
  }
}

/* ---------- Date de la server (ca services/bookings.ts) ---------- */

// eticheta fiecărei zile din lună
async function loadMonthAvailability() {
  const month = format(monthDate, "yyyy-MM")
  try {
    const res = await fetch(
      `${API_URL}/bookings/availability/month?month=${month}&serviceId=${selectedService.id}`,
    )
    if (!res.ok) throw new Error()
    const data = await res.json()
    monthAvailability = data.days
  } catch {
    monthAvailability = {}
  }
  renderCalendar()
}

// orele libere pentru ziua aleasă
async function loadSlots() {
  if (selectedDate == null) return
  const date = format(selectedDate, "yyyy-MM-dd")
  const serviceId = selectedService.id

  isLoadingSlots = true
  renderSlots()

  try {
    const res = await fetch(
      `${API_URL}/bookings/availability?date=${date}&serviceId=${serviceId}`,
    )
    if (!res.ok) throw new Error()
    const data = await res.json()

    // dacă între timp clientul a ales altă zi, ignorăm răspunsul vechi
    if (
      selectedDate == null ||
      format(selectedDate, "yyyy-MM-dd") !== date ||
      selectedService.id !== serviceId
    ) {
      return
    }
    slots = data.slots
  } catch {
    slots = []
  } finally {
    isLoadingSlots = false
  }
  renderSlots()
}

/* ---------- Avansul nereturnabil ---------- */

// modalul cu avansul: true dacă apasă „Yes”, false dacă renunță
function confirmDeposit(service) {
  depositModal.querySelector("[data-deposit-modal-text]").innerText =
    `Do you agree to pay a non-refundable £${service.deposit} deposit for ${service.name}? ` +
    `If you change your mind or miss your appointment, the deposit won't be refunded. ` +
    `By clicking Yes, you accept these terms.`
  depositModal.classList.remove("hidden")
  depositModal.querySelector("[data-deposit-confirm]").focus()

  return new Promise((resolve) => {
    function close(result) {
      depositModal.classList.add("hidden")
      depositModal.removeEventListener("click", onClick)
      document.removeEventListener("keydown", onKey)
      resolve(result)
    }
    function onClick(e) {
      if (e.target.closest("[data-deposit-confirm]")) close(true)
      else if (e.target.closest("[data-deposit-cancel]")) close(false)
    }
    function onKey(e) {
      if (e.key === "Escape") close(false)
    }
    depositModal.addEventListener("click", onClick)
    document.addEventListener("keydown", onKey)
  })
}

/* ---------- Cardurile cu servicii ---------- */

function renderServices() {
  serviceContainer.innerHTML = ""
  OIL_SERVICES.forEach((service) => {
    const card = serviceTemplate.content.cloneNode(true).children[0]

    card.querySelector("[data-dot]").style.backgroundColor = service.color
    card.querySelector("[data-name]").innerText = service.name
    card.querySelector("[data-duration]").innerText =
      `approx. ${service.hours}h`
    card.querySelector("[data-price]").innerText = `£${service.price}`
    const depositElement = card.querySelector("[data-deposit]")
    if (depositElement != null) {
      depositElement.innerText = `£${service.deposit} deposit to book (non-refundable)`
    }

    const list = card.querySelector("[data-includes]")
    service.includes.forEach((line) => {
      const li = document.createElement("li")
      li.innerText = line
      list.append(li)
    })

    if (selectedService?.id === service.id) {
      card.classList.add("selected")
      card.style.borderColor = service.color
    }

    card
      .querySelector("[data-book-button]")
      .addEventListener("click", async () => {
        // întâi acceptă avansul, abia apoi alege ziua și ora
        const accepted = await confirmDeposit(service)
        if (!accepted) return

        selectedService = service
        selectedDate = undefined
        selectedTime = undefined
        monthAvailability = {}
        bookingPanel.classList.remove("hidden")
        renderServices()
        renderCalendar()
        renderSlots()
        loadMonthAvailability()
        bookingPanel.scrollIntoView({ behavior: "smooth", block: "start" })
      })

    serviceContainer.append(card)
  })
}

/* ---------- Calendarul (ca CalendarMonth + CalendarDay) ---------- */

// neschimbat din renderMonth.js
function getCalendarDates(date) {
  const firstWeekStart = startOfWeek(startOfMonth(date), { weekStartsOn: 1 })
  const lastWeekStart = endOfWeek(endOfMonth(date), { weekStartsOn: 1 })
  return eachDayOfInterval({ start: firstWeekStart, end: lastWeekStart })
}

function renderCalendar() {
  monthTitle.innerText = format(monthDate, "MMMM yyyy")
  calendarDays.innerHTML = ""
  const today = startOfDay(new Date())

  getCalendarDates(monthDate).forEach((date, index) => {
    const isPast = isBefore(date, today)
    const isClosed = OPENING_HOURS[date.getDay()] == null
    const isFull =
      !isPast &&
      !isClosed &&
      monthAvailability[format(date, "yyyy-MM-dd")] === "full"

    const day = document.createElement("button")
    day.type = "button"
    day.classList.add("calendar-day")
    if (!isSameMonth(monthDate, date)) day.classList.add("other-month")
    if (isSameDay(date, today)) day.classList.add("today")
    if (selectedDate != null && isSameDay(selectedDate, date)) {
      day.classList.add("selected")
    }
    day.disabled = isPast || isClosed || isFull

    // numele zilei doar pe primul rând
    if (index < 7) {
      const weekName = document.createElement("span")
      weekName.classList.add("calendar-week-name")
      weekName.innerText = format(date, "EEE")
      day.append(weekName)
    }

    const number = document.createElement("span")
    number.classList.add("calendar-day-number")
    number.innerText = format(date, "d")
    day.append(number)

    const label = isPast
      ? null
      : isClosed
        ? { text: "Closed", short: "Closed" }
        : isFull
          ? { text: "Fully booked", short: "FB" }
          : null
    if (label != null) {
      const labelElement = document.createElement("span")
      labelElement.classList.add("calendar-day-label")
      labelElement.innerHTML = `
        <span class="label-short">${label.short}</span>
        <span class="label-full">${label.text}</span>
      `
      day.append(labelElement)
    }

    day.addEventListener("click", () => {
      selectedDate = date
      selectedTime = undefined
      renderCalendar()
      loadSlots()
    })

    calendarDays.append(day)
  })
}

/* ---------- Orele și formularul din dreapta ---------- */

function renderSlots() {
  sideTitle.innerText = selectedService.name
  sidePrice.innerText = `£${selectedService.price} · £${selectedService.deposit} non-refundable deposit today`
  slotsContainer.innerHTML = ""

  if (selectedDate == null) {
    slotsContainer.innerHTML = `<p class="booking-muted">Choose a day in the calendar.</p>`
    return
  }

  if (isLoadingSlots) {
    slotsContainer.innerHTML = `<p class="booking-muted">Loading times${LOADING_DOTS}</p>`
    return
  }

  if (slots.length === 0) {
    slotsContainer.innerHTML = `<p class="booking-muted">No times left on ${format(selectedDate, "EEE d MMM")} for this service.</p>`
    return
  }

  const dayTitle = document.createElement("div")
  dayTitle.classList.add("slots-day")
  dayTitle.innerText = format(selectedDate, "EEEE d MMMM")
  slotsContainer.append(dayTitle)

  const list = document.createElement("div")
  list.classList.add("slots-list")
  slots.forEach((time) => {
    const button = document.createElement("button")
    button.type = "button"
    button.classList.add("slot-button")
    if (selectedTime === time) button.classList.add("selected")
    button.innerText = time
    button.addEventListener("click", () => {
      selectedTime = time
      renderSlots()
    })
    list.append(button)
  })
  slotsContainer.append(list)

  if (selectedTime != null) {
    const chosen = document.createElement("p")
    chosen.classList.add("slots-chosen")
    chosen.innerText = `${format(selectedDate, "EEE d MMM")} at ${selectedTime}`
    slotsContainer.append(chosen)
    slotsContainer.append(renderBookingForm())
  }
}

// ca BookingDetailsForm
function renderBookingForm() {
  const form = bookingFormTemplate.content.cloneNode(true).children[0]
  const submitButton = form.querySelector("[type=submit]")
  submitButton.innerText = "Continue to payment"

  const saved = getSavedDetails()
  if (saved != null) {
    form.elements.name.value = saved.name
    form.elements.email.value = saved.email
    form.elements.phone.value = saved.phone
    form.elements.registration.value = saved.registration
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault()
    submitButton.disabled = true
     submitButton.innerHTML = `Please wait${LOADING_DOTS}`

    const data = new FormData(form)
    const details = {
      name: data.get("name"),
      email: data.get("email"),
      phone: data.get("phone"),
      registration: data.get("registration"),
      marketingConsent: data.get("marketingConsent") === "on",
      // a acceptat în modal că avansul nu se returnează
      acceptedDepositTerms: true,
    }
    const date = format(selectedDate, "yyyy-MM-dd")
    const startTime = selectedTime

    try {
      const res = await fetch(`${API_URL}/bookings/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serviceId: selectedService.id,
          date,
          startTime,
          ...details,
        }),
      })

      // ora a fost luată între timp de altcineva
      if (res.status === 409) {
        selectedTime = undefined
        await loadSlots()
        slotsContainer.insertAdjacentHTML(
          "afterbegin",
          `<p class="booking-error">That time is no longer available. Please choose another.</p>`,
        )
        loadMonthAvailability()
        return
      }

      if (!res.ok) throw new Error()
      const { clientSecret, bookingId } = await res.json()

      localStorage.setItem(
        DETAILS_KEY,
        JSON.stringify({
          name: details.name,
          email: details.email,
          phone: details.phone,
          registration: details.registration,
        }),
      )

      const booking = {
        id: bookingId,
        serviceId: selectedService.id,
        date,
        startTime,
        ...details,
      }
      renderPayment(clientSecret, booking)
    } catch {
      submitButton.disabled = false
      submitButton.innerText = "Continue to payment"
      form.insertAdjacentHTML(
        "afterbegin",
        `<p class="booking-error">Something went wrong. Please try again.</p>`,
      )
    }
  })

  return form
}

// plata avansului (ca Dialog + CarListingCheckoutForm)
async function renderPayment(clientSecret, booking) {
  const form = paymentTemplate.content.cloneNode(true).children[0]
  const payButton = form.querySelector("[data-pay-button]")
  const errorElement = form.querySelector("[data-payment-error]")
  payButton.innerText = `Pay £${selectedService.deposit} deposit`
  payButton.disabled = true

  slotsContainer.innerHTML = `
    <p class="slots-chosen">${format(selectedDate, "EEE d MMM")} at ${booking.startTime}</p>
    <p class="booking-muted">£${selectedService.deposit} non-refundable deposit today, £${selectedService.price - selectedService.deposit} on the day.</p>
  `
  slotsContainer.append(form)

  const stripe = await stripePromise
  const elements = stripe.elements({
    clientSecret,
    appearance: { theme: "stripe" },
  })
  elements.create("payment").mount(form.querySelector("[data-payment-element]"))
  payButton.disabled = false

  form.addEventListener("submit", async (e) => {
    e.preventDefault()
    payButton.disabled = true
    errorElement.innerText = ""

    const { error, paymentIntent } = await stripe.confirmPayment({
      elements,
      confirmParams: {
        return_url: `${window.location.origin}/index.html?booking=complete#booking`,
      },
      // cu cardul de test nu mai pleacă de pe pagină
      redirect: "if_required",
    })

    if (error != null) {
      errorElement.innerText =
        error.type === "card_error" || error.type === "validation_error"
          ? error.message
          : "An unexpected error occurred."
      payButton.disabled = false
      return
    }

    if (paymentIntent?.status === "succeeded") {
      saveMyBooking(booking)
      renderConfirmation(booking)
      loadMonthAvailability()
    }
  })

  // dacă renunță, ora se eliberează singură după 30 de minute
  form.querySelector("[data-cancel-payment]").addEventListener("click", () => {
    selectedTime = undefined
    loadSlots()
  })
}

// ca BookingCompletePage
function renderConfirmation(booking) {
  const due = selectedService.price - selectedService.deposit
  slotsContainer.innerHTML = `
    <div class="booking-confirmation">
      <h3>Your booking is confirmed</h3>
      <p><strong>${selectedService.name}</strong></p>
      <p>${format(selectedDate, "EEEE d MMMM")} at ${booking.startTime}</p>
      <p>Vehicle: ${booking.registration.toUpperCase()}</p>
      <p>Deposit paid: £${selectedService.deposit} (non-refundable) · Due on the day: £${due}</p>
      <p class="booking-muted">Check your email for your booking details.</p>
      <button type="button" class="btn-primary" data-book-another>Book another</button>
    </div>
  `
  slotsContainer
    .querySelector("[data-book-another]")
    .addEventListener("click", () => {
      selectedDate = undefined
      selectedTime = undefined
      renderCalendar()
      renderSlots()
    })
}

/* ---------- Find booking (prin server, cu email) ---------- */

function setupFindBooking() {
  const findButton = findForm.querySelector("button")

  findForm.addEventListener("submit", async (e) => {
    e.preventDefault()
    if (findButton.disabled) return
    findButton.disabled = true
     findButton.innerHTML = `Finding${LOADING_DOTS}`

    try {
      const res = await fetch(`${API_URL}/bookings/find`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: findForm.elements.email.value }),
      })
      const data = await res.json()
      findMessage.innerText = data.message
    } catch {
      findMessage.innerText = "Something went wrong. Please try again."
    } finally {
      findButton.disabled = false
      findButton.innerText = "Find booking"
    }

    // mesajul dispare după 10 secunde, ca în ConstanTrader
    clearTimeout(findTimeout)
    findTimeout = setTimeout(() => {
      findMessage.innerText = ""
    }, 10000)
  })
}

/* ---------- Programul atelierului ---------- */

// Luni → Duminică
const DAYS = [
  { label: "Mon", index: 1 },
  { label: "Tue", index: 2 },
  { label: "Wed", index: 3 },
  { label: "Thu", index: 4 },
  { label: "Fri", index: 5 },
  { label: "Sat", index: 6 },
  { label: "Sun", index: 0 },
]

function formatHours(hours) {
  return hours == null ? "Closed" : `${hours[0]}:00–${hours[1]}:00`
}

// grupează zilele la rând cu același program: "Mon–Fri 9:00–17:00"
function getOpeningGroups() {
  const groups = []
  for (const { label, index } of DAYS) {
    const text = formatHours(OPENING_HOURS[index])
    const last = groups[groups.length - 1]
    if (last != null && last.text === text) {
      last.to = label
    } else {
      groups.push({ from: label, to: label, text })
    }
  }
  return groups
}

function renderOpeningHours() {
  openingHoursElement.innerHTML = getOpeningGroups()
    .map((group) => {
      const days =
        group.from === group.to ? group.from : `${group.from}–${group.to}`
      return `<strong>${days}</strong> ${group.text}`
    })
    .join(" · ")
}

/* ---------- Pornire (la final, după toate const-urile) ---------- */

if (bookingSection != null) {
  document.querySelector("[data-today]").addEventListener("click", () => {
    monthDate = new Date()
    renderCalendar()
    loadMonthAvailability()
  })
  document.querySelector("[data-prev]").addEventListener("click", () => {
    monthDate = subMonths(monthDate, 1)
    renderCalendar()
    loadMonthAvailability()
  })
  document.querySelector("[data-next]").addEventListener("click", () => {
    monthDate = addMonths(monthDate, 1)
    renderCalendar()
    loadMonthAvailability()
  })

  renderOpeningHours()
  renderServices()
  setupFindBooking()

  // revenire după verificarea băncii (3D Secure)
  const params = new URLSearchParams(window.location.search)
  if (params.get("redirect_status") === "succeeded") {
    openingHoursElement.insertAdjacentHTML(
      "afterend",
      `<p class="booking-success">Your deposit is paid and your booking is confirmed. Check your email.</p>`,
    )
    history.replaceState(null, "", "/index.html#booking")
  }
}
