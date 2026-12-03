// "2026-12-10" + "14:00" → Date
export function toBookingDate(date: string, time: string) {
  return new Date(`${date}T${time}:00Z`)
}

export function addHours(date: Date, hours: number) {
  return new Date(date.getTime() + hours * 60 * 60 * 1000)
}

// → "Thu 10 Dec"
export function formatBookingDay(date: Date) {
  return date.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  })
}

// → "14:00"
export function formatBookingTime(date: Date) {
  return date.toISOString().slice(11, 16)
}