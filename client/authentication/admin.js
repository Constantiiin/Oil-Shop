import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isBefore,
  isSameMonth,
  isToday,
  parseISO,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subMonths,
} from "date-fns"
import { onAuthStateChanged, signOut } from "firebase/auth"
import formatCurrency from "../util/formatCurrency"
import { OIL_SERVICES } from "../services"
import { auth } from "./firebase"
import "../util/footerYear"

const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3001"
const MAX_EVENTS_PER_DAY = 3
const LOADING_DOTS = `<span class="loading-dots" aria-hidden="true"><span></span><span></span><span></span></span>`
// programările care se mai pot termina sau anula
// („confirmed” = adăugată de mine la telefon, „paid” = avans plătit online)
const ACTIVE_STATUSES = ["confirmed", "paid"]

const logoutButton = document.querySelector("[data-logout]")
const dashboard = document.querySelector("[data-dashboard]")

// calendarul
const daysContainer = document.querySelector("[data-calendar-days]")
const monthTitle = document.querySelector("[data-month-title]")
const dayTemplate = document.querySelector("#day-template")
const eventTemplate = document.querySelector("#booking-event-template")
const viewAllTemplate = document.querySelector("#view-all-template")
const detailsTemplate = document.querySelector("#booking-details-template")
const addBookingTemplate = document.querySelector("#add-booking-template")

// modalul
const modal = document.querySelector("[data-modal]")
const modalBody = document.querySelector("[data-modal-body]")
const overlay = document.querySelector("[data-overlay]")
const modalCloseButton = document.querySelector("[data-modal-close]")

// comenzile
const ordersBody = document.querySelector("[data-orders]")
const orderRowTemplate = document.querySelector("#order-row-template")

// rezumatul
const statBookings = document.querySelector("[data-stat-bookings]")
const statDeposits = document.querySelector("[data-stat-deposits]")
const statShop = document.querySelector("[data-stat-shop]")
const statTop = document.querySelector("[data-stat-top]")
const statElements = [statBookings, statDeposits, statShop, statTop]
let selectedMonth = new Date()
let bookings = []

/* ---------- Ajutoare ---------- */

// toate cererile de admin trec pe aici și trimit token-ul Firebase,
// pe care serverul îl verifică în requireAdmin
async function api(path, options = {}) {
  const token = await auth.currentUser?.getIdToken()
  const res = await fetch(`${API_URL}/admin${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token != null ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  })
  const data = await res.json().catch(() => ({}))

  // contul e logat, dar nu e cel de admin (contul demo doar nu are voie să modifice)
  if (res.status === 403 && data.code !== "DEMO_READ_ONLY") {
    await signOut(auth)
    window.location.replace("/login.html?denied=1")
  }

  if (!res.ok) throw new Error(data.error ?? "Request failed")
  return data
}

// merge și dacă OIL_SERVICES e listă, și dacă e obiect
function getService(id) {
  return Array.isArray(OIL_SERVICES)
    ? OIL_SERVICES.find((service) => service.id === id)
    : OIL_SERVICES[id]
}

// orele sunt salvate ca oră de atelier în UTC (ca în api), deci le citim tot în UTC
function formatTime(isoDate) {
  return new Date(isoDate).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  })
}

function dayKey(isoDate) {
  return isoDate.slice(0, 10) // "2026-12-03"
}

/* ---------- Calendarul ---------- */

function getCalendarDays() {
  return eachDayOfInterval({
    start: startOfWeek(startOfMonth(selectedMonth), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(selectedMonth), { weekStartsOn: 1 }),
  })
}

async function loadMonth() {
  loadStats() // pornește în paralel cu calendarul
  const days = getCalendarDays()
  const title = format(selectedMonth, "MMMM yyyy")

  const from = `${format(days[0], "yyyy-MM-dd")}T00:00:00Z`
  const to = `${format(addDays(days.at(-1), 1), "yyyy-MM-dd")}T00:00:00Z`

  // loading
  monthTitle.innerHTML = `${title} · Loading${LOADING_DOTS}`
  try {
    // fetched
    bookings = await api(`/bookings?from=${from}&to=${to}`)
    monthTitle.innerText = title
  } catch (error) {
    // error
    console.error(error)
    bookings = []
    monthTitle.innerText = `${title} · Could not load bookings`
  }
  renderCalendar(days)
}

function renderCalendar(days) {
  daysContainer.innerHTML = ""
  const today = startOfDay(new Date())

  days.forEach((day, index) => {
    const dayElement = dayTemplate.content.cloneNode(true)
    const wrapper = dayElement.querySelector("[data-date-wrapper]")
    if (!isSameMonth(day, selectedMonth)) wrapper.classList.add("other-month")
    if (isToday(day)) wrapper.classList.add("today")

    // numele zilelor doar pe primul rând, ca la Kyle
    const weekName = dayElement.querySelector("[data-week-name]")
    if (index < 7) {
      weekName.innerText = format(day, "EEE")
    } else {
      weekName.remove()
    }
    dayElement.querySelector("[data-day-number]").innerText = format(day, "d")

    // „+” ca la Kyle: programare la telefon (doar azi sau în viitor)
    const addButton = dayElement.querySelector("[data-add-btn]")
    if (isBefore(day, today)) {
      addButton.remove()
    } else {
      addButton.addEventListener("click", () => openAddBookingModal(day))
    }

    const key = format(day, "yyyy-MM-dd")
    const dayBookings = bookings.filter((b) => dayKey(b.startsAt) === key)
    // click pe zi: lista cu toate programările din ziua aia
    if (dayBookings.length > 0) {
      wrapper.classList.add("has-bookings")
      wrapper.addEventListener("click", (e) => {
        // „+”, o programare sau „+2 more” au deja acțiunea lor
        if (
          e.target.closest("[data-add-btn], [data-event], [data-view-more-btn]")
        )
          return
        openDayModal(day, dayBookings)
      })
    }
    const eventContainer = dayElement.querySelector("[data-event-container]")
    dayBookings
      .slice(0, MAX_EVENTS_PER_DAY)
      .forEach((booking) => eventContainer.append(renderEvent(booking)))

    const viewMore = dayElement.querySelector("[data-view-more-btn]")
    const hiddenCount = dayBookings.length - MAX_EVENTS_PER_DAY
    if (hiddenCount > 0) {
      viewMore.innerText = `+${hiddenCount} more`
      viewMore.addEventListener("click", () => openDayModal(day, dayBookings))
    } else {
      viewMore.remove()
    }

    daysContainer.append(dayElement)
  })
}

function renderEvent(booking) {
  const element = eventTemplate.content.cloneNode(true)
  const button = element.querySelector("[data-event]")
  const service = getService(booking.serviceId)

  element.querySelector("[data-color]").style.background =
    service?.color ?? "var(--muted-text)"
  element.querySelector("[data-time]").innerText = formatTime(booking.startsAt)
  element.querySelector("[data-name]").innerText = booking.customerName

  if (booking.status === "completed") button.classList.add("completed")
  button.addEventListener("click", () => openBookingModal(booking))
  return element
}

/* ---------- Modalul ---------- */

function openModal(content) {
  modalBody.innerHTML = ""
  modalBody.append(content)
  modal.classList.remove("hidden")
}

function closeModal() {
  modal.classList.add("hidden")
}

// „+2 more”: toate programările din zi
function openDayModal(day, dayBookings) {
  const content = viewAllTemplate.content.cloneNode(true)
  content.querySelector("[data-title]").innerText = format(day, "EEEE d MMMM")
  const list = content.querySelector("[data-list]")
  dayBookings.forEach((booking) => list.append(renderEvent(booking)))
  openModal(content)
}

function openBookingModal(booking) {
  const content = detailsTemplate.content.cloneNode(true)
  const service = getService(booking.serviceId)

  content.querySelector("[data-title]").innerText =
    service?.name ?? booking.serviceId
  content.querySelector("[data-date]").innerText = `${format(
    parseISO(dayKey(booking.startsAt)),
    "EEEE d MMMM yyyy",
  )} · ${formatTime(booking.startsAt)}–${formatTime(booking.endsAt)}`

  content.querySelector("[data-customer]").innerText = booking.customerName
  content.querySelector("[data-phone]").innerText = booking.phone
  content.querySelector("[data-email]").innerText = booking.email || "–"
  content.querySelector("[data-registration]").innerText = booking.registration
  content.querySelector("[data-deposit]").innerText =
    booking.deposit > 0
      ? `${formatCurrency(booking.deposit)} paid · non-refundable (accepted by customer)`
      : "None (phone booking)"
  content.querySelector("[data-status]").innerText = booking.status

  const error = content.querySelector("[data-modal-error]")
  const completeButton = content.querySelector("[data-complete-btn]")
  const cancelButton = content.querySelector("[data-cancel-btn]")

  // doar programările active se pot termina sau anula
  if (!ACTIVE_STATUSES.includes(booking.status)) {
    content.querySelector(".admin-modal-actions").remove()
  }

  completeButton?.addEventListener("click", async () => {
    completeButton.disabled = true
    try {
      await api(`/bookings/${booking.id}/complete`, { method: "PATCH" })
      closeModal()
      loadMonth()
    } catch (err) {
      error.innerText = err.message
      completeButton.disabled = false
    }
  })

  // prima apăsare cere confirmarea, a doua anulează
  let confirming = false
  cancelButton?.addEventListener("click", async () => {
    if (!confirming) {
      confirming = true
      cancelButton.innerText =
        booking.deposit > 0
          ? `Confirm – refund ${formatCurrency(booking.deposit)}`
          : "Confirm cancel"
      return
    }

    cancelButton.disabled = true
    cancelButton.innerText = "Cancelling…"
    try {
      await api(`/bookings/${booking.id}/cancel`, { method: "POST" })
      closeModal()
      loadMonth()
    } catch (err) {
      error.innerText = err.message
      cancelButton.disabled = false
      cancelButton.innerText = "Cancel booking"
      confirming = false
    }
  })

  openModal(content)
}

// „+”: programare adăugată de mine, când mă sună cineva (fără avans)
function openAddBookingModal(day) {
  const content = addBookingTemplate.content.cloneNode(true)
  const date = format(day, "yyyy-MM-dd")
  content.querySelector("[data-date]").innerText = format(
    day,
    "EEEE d MMMM yyyy",
  )

  const form = content.querySelector("[data-add-form]")
  const serviceChoices = form.querySelector("[data-service-choices]")
  const slotChoices = form.querySelector("[data-slot-choices]")
  const error = form.querySelector("[data-add-error]")
  const submitButton = form.querySelector("[type=submit]")
  let selectedTime

  // serviciile, cu bulina în culoarea lor (ca radio-urile de culoare de la Kyle)
  OIL_SERVICES.forEach((service, index) => {
    const label = document.createElement("label")
    label.classList.add("admin-service-choice")

    const radio = document.createElement("input")
    radio.type = "radio"
    radio.name = "serviceId"
    radio.value = service.id
    radio.checked = index === 0

    const dot = document.createElement("span")
    dot.classList.add("admin-dot")
    dot.style.background = service.color

    label.append(radio, dot, `${service.name} · ${service.hours}h`)
    serviceChoices.append(label)
  })

  // orele libere vin de la aceeași rută ca în pagina clienților,
  // deci nu pot pune două mașini peste cele 2 boxe
  async function loadFreeTimes() {
    selectedTime = undefined
    submitButton.disabled = true
    slotChoices.innerHTML = `<p class="booking-muted">Loading times${LOADING_DOTS}</p>`
    const serviceId = form.elements.serviceId.value

    try {
      const res = await fetch(
        `${API_URL}/bookings/availability?date=${date}&serviceId=${serviceId}`,
      )
      if (!res.ok) throw new Error()
      const { slots } = await res.json()

      slotChoices.innerHTML = ""
      if (slots.length === 0) {
        slotChoices.innerHTML = `<p class="booking-muted">No free times for this service on this day.</p>`
        return
      }

      slots.forEach((time) => {
        const button = document.createElement("button")
        button.type = "button"
        button.classList.add("slot-button")
        button.innerText = time
        button.addEventListener("click", () => {
          selectedTime = time
          slotChoices
            .querySelectorAll(".slot-button")
            .forEach((b) => b.classList.toggle("selected", b === button))
          submitButton.disabled = false
        })
        slotChoices.append(button)
      })
    } catch {
      slotChoices.innerHTML = `<p class="booking-error">Could not load times.</p>`
    }
  }

  serviceChoices.addEventListener("change", loadFreeTimes)

  form.addEventListener("submit", async (e) => {
    e.preventDefault()
    if (selectedTime == null) return
    submitButton.disabled = true
    error.innerText = ""

    try {
      await api("/bookings", {
        method: "POST",
        body: JSON.stringify({
          serviceId: form.elements.serviceId.value,
          date,
          startTime: selectedTime,
          name: form.elements.name.value,
          phone: form.elements.phone.value,
          registration: form.elements.registration.value,
          email: form.elements.email.value,
        }),
      })
      closeModal()
      loadMonth()
    } catch (err) {
      error.innerText = err.message
      submitButton.disabled = false
      // poate a luat cineva ora între timp: reîncărcăm orele
      loadFreeTimes()
    }
  })

  openModal(content)
  loadFreeTimes()
}

/* ---------- Comenzile ---------- */

async function loadOrders() {
  // loading
  ordersBody.innerHTML = `<tr><td colspan="6">Loading orders${LOADING_DOTS}</td></tr>`
  try {
    // fetched
    renderOrders(await api("/orders"))
  } catch (error) {
    // error
    console.error(error)
    ordersBody.innerHTML = `<tr><td colspan="6">Could not load orders.</td></tr>`
  }
}

function renderOrders(orders) {
  ordersBody.innerHTML = ""
  if (orders.length === 0) {
    ordersBody.innerHTML = `<tr><td colspan="6">No orders yet.</td></tr>`
    return
  }

  orders.forEach((order) => {
    const row = orderRowTemplate.content.cloneNode(true)

    row.querySelector("[data-date]").innerText = format(
      new Date(order.createdAt),
      "d MMM yyyy, HH:mm",
    )
    row.querySelector("[data-customer]").innerText = order.customerName
    row.querySelector("[data-email]").innerText = order.email
    row.querySelector("[data-items]").innerText = order.items
      .map((item) => `${item.quantity}× ${item.name}`)
      .join(", ")
    row.querySelector("[data-total]").innerText = formatCurrency(
      order.totalCents / 100,
    )

    const status = row.querySelector("[data-status]")
    status.innerText = order.status
    status.classList.add(order.status)

    const collectedButton = row.querySelector("[data-collected-btn]")
    if (order.status !== "paid") {
      collectedButton.remove()
    } else {
      collectedButton.addEventListener("click", async () => {
        collectedButton.disabled = true
        try {
          await api(`/orders/${order.id}/collected`, { method: "PATCH" })
          loadOrders()
        } catch (error) {
          console.error(error)
          collectedButton.disabled = false
        }
      })
    }

    // refund: tot cu dublă apăsare, ca la Cancel booking
    const refundButton = row.querySelector("[data-refund-btn]")
    const orderError = row.querySelector("[data-order-error]")
    if (order.status === "refunded") {
      refundButton.remove()
    } else {
      let confirming = false
      refundButton.addEventListener("click", async () => {
        if (!confirming) {
          confirming = true
          refundButton.innerText = `Confirm – refund ${formatCurrency(order.totalCents / 100)}`
          return
        }

        refundButton.disabled = true
        refundButton.innerText = "Refunding…"
        try {
          await api(`/orders/${order.id}/refund`, { method: "POST" })
          loadOrders()
          loadStats()
        } catch (err) {
          orderError.innerText = err.message
          refundButton.disabled = false
          refundButton.innerText = "Refund"
          confirming = false
        }
      })
    }

    ordersBody.append(row)
  })
}

/* ---------- Rezumatul lunii ---------- */

async function loadStats() {
  // loading: schelet animat în loc de „–”
  statElements.forEach((element) => {
    element.innerText = ""
    element.classList.add("skeleton")
  })

  try {
    // fetched
    const stats = await api(
      `/stats?year=${selectedMonth.getFullYear()}&month=${selectedMonth.getMonth() + 1}`,
    )
    statBookings.innerText = stats.bookings
    statDeposits.innerText = formatCurrency(stats.depositsTotal)
    statShop.innerText = formatCurrency(stats.shopTotalCents / 100)
    statTop.innerText = stats.topSeller
      ? `${stats.topSeller.name} (${stats.topSeller.quantity})`
      : "–"
  } catch (error) {
    // error
    console.error(error)
    statElements.forEach((element) => (element.innerText = "–"))
  } finally {
    // oricum s-ar termina, scoatem scheletul
    statElements.forEach((element) => element.classList.remove("skeleton"))
  }
}

/* ---------- Pornire și login ---------- */

logoutButton.addEventListener("click", () => signOut(auth))

// fără login te trimite la login.html; cu login arată panoul
onAuthStateChanged(auth, (user) => {
  if (user == null) {
    window.location.replace("/login.html")
    return
  }
  dashboard.classList.remove("hidden")
  logoutButton.classList.remove("hidden")
  loadMonth()
  loadOrders()
})

document.querySelector("[data-today-btn]").addEventListener("click", () => {
  selectedMonth = new Date()
  loadMonth()
})
document
  .querySelector("[data-prev-month-btn]")
  .addEventListener("click", () => {
    selectedMonth = subMonths(selectedMonth, 1)
    loadMonth()
  })
document
  .querySelector("[data-next-month-btn]")
  .addEventListener("click", () => {
    selectedMonth = addMonths(selectedMonth, 1)
    loadMonth()
  })

overlay.addEventListener("click", closeModal)
modalCloseButton.addEventListener("click", closeModal)
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeModal()
})
