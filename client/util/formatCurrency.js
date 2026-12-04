const formatter = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "GBP",
})

export default function formatCurrency(amount) {
  return formatter.format(amount)
}