// 39
import items from "./items.json"
// 44
import formatCurrency from "./util/formatCurrency"
// 70
import addGlobalEventListener from "./util/addGlobalEventListener"
import { loadStripe } from "@stripe/stripe-js"
import { watchImage } from "./util/imageSkeleton"
const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3001"
const stripePromise = loadStripe(import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY)

// 31
const cartButton = document.querySelector("[data-cart-button]")
// 32
const cartitemsWrapper = document.querySelector("[data-cart-items-wrapper]")
// 34
// 74
let shoppingCart = []

// 39
const IMAGE_URL = "https://dummyimage.com/210x130"
// 40
const cartItemTemplate = document.querySelector("#cart-item-template")
// 45
const cartItemContainer = document.querySelector("[data-cart-items]")
// 49
const cartQuantity = document.querySelector("[data-cart-quantity]")
// 52
const cartTotal = document.querySelector("[data-cart-total]")
// 56
const cart = document.querySelector("[data-cart]")
// 73
const SESSION_STORAGE_KEY = "SHOPPING_CART-cart"

// checkout
const checkoutButton = document.querySelector("[data-checkout-button]")
const checkoutForm = document.querySelector("[data-checkout-form]")
const checkoutError = document.querySelector("[data-checkout-error]")
const checkoutPayment = document.querySelector("[data-checkout-payment]")
const checkoutSubmit = document.querySelector("[data-checkout-submit]")
const checkoutSuccess = document.querySelector("[data-checkout-success]")
let checkoutStripe
let checkoutElements

// 28
export function setupShoppingCart() {
  // revenire după verificarea băncii (3D Secure): comanda e plătită, golim coșul
  const params = new URLSearchParams(window.location.search)
  if (params.get("redirect_status") === "succeeded") {
    sessionStorage.removeItem(SESSION_STORAGE_KEY)
    history.replaceState(null, "", window.location.pathname)
  }

  // 71
  addGlobalEventListener("click", "[data-remove-from-cart-button]", (e) => {
    const id = parseInt(e.target.closest("[data-item]").dataset.itemId)
    removeFromCart(id)
  })

  addGlobalEventListener("click", "[data-increase-button]", (e) => {
    const id = parseInt(e.target.closest("[data-item]").dataset.itemId)
    addToCart(id)
  })
  addGlobalEventListener("click", "[data-decrease-button]", (e) => {
    const id = parseInt(e.target.closest("[data-item]").dataset.itemId)
    decreaseQuantity(id)
  })

  checkoutButton.addEventListener("click", () => {
    checkoutButton.classList.add("hidden")
    checkoutForm.classList.remove("hidden")
  })
  checkoutForm.addEventListener("submit", handleCheckoutSubmit)

  //   75
  shoppingCart = loadCart()
  // 54
  renderCart()
  // Show/Hide the cart when clicked / first / 1
  // 30
  cartButton.addEventListener("click", () => {
    cartitemsWrapper.classList.toggle("invisible")
  })
}

//  Persist across multile pages 72
// 72
function saveCart() {
  sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(shoppingCart))
}
// 72

function loadCart() {
  // 73
  const cart = sessionStorage.getItem(SESSION_STORAGE_KEY)
  const savedCart = JSON.parse(cart) || []
  // scoatem produsele care nu mai există în items.json
  return savedCart.filter((entry) => items.some((i) => i.id === entry.id))
}

// Add items to cart/ 2
// handle click event for adding
// 33
export function addToCart(id) {
  // 47
  const existingItem = shoppingCart.find((entry) => entry.id === id)
  if (existingItem) {
    existingItem.quantity++
  } else {
    shoppingCart.push({ id: id, quantity: 1 })
  }
  //   36
  renderCart()
  //   73
  saveCart()
}

// 62
// Remove items from cart
function removeFromCart(id) {
  const existingItem = shoppingCart.find((entry) => entry.id === id)
  //   63 safety
  if (existingItem == null) return
  shoppingCart = shoppingCart.filter((entry) => entry.id !== id)
  renderCart()
  //   74
  saveCart()
}

// scade cu 1; la ultima bucată scoate produsul din coș
function decreaseQuantity(id) {
  const existingItem = shoppingCart.find((entry) => entry.id === id)
  if (existingItem == null) return
  if (existingItem.quantity <= 1) {
    removeFromCart(id)
    return
  }
  existingItem.quantity--
  renderCart()
  saveCart()
}

// 53
// Show/Hide the cart button when it has no items or when it goes from 0 to 1 item.
function renderCart() {
  // orice schimbare în coș resetează checkout-ul, ca să nu plătești un total vechi
  resetCheckout()
  if (shoppingCart.length === 0) {
    hideCart()
  } else {
    showCart()
    renderCartItems()
  }
}

// 54
function hideCart() {
  // 57
  cart.classList.add("invisible")
  //   59
  cartitemsWrapper.classList.add("invisible")
}

// 55
function showCart() {
  // 58
  cart.classList.remove("invisible")
}

// 37
function renderCartItems() {
  // 50 – numărul total de bucăți
  cartQuantity.innerText = shoppingCart.reduce(
    (sum, entry) => sum + entry.quantity,
    0,
  )
  //   52
  const totalCents = shoppingCart.reduce((sum, entry) => {
    const item = items.find((i) => entry.id === i.id)
    return sum + item.priceCents * entry.quantity
  }, 0)
  //   51 calculate an accurate total
  cartTotal.innerText = formatCurrency(totalCents / 100)
  cartItemContainer.innerHTML = ""

  shoppingCart.forEach((entry) => {
    const item = items.find((i) => entry.id === i.id)
    const cartItem = cartItemTemplate.content.cloneNode(true)

    const container = cartItem.querySelector("[data-item]")
    container.dataset.itemId = item.id

    const name = cartItem.querySelector("[data-name]")
    name.innerText = item.name

    const image = cartItem.querySelector("[data-image]")
    image.src =
      item.image ?? `${IMAGE_URL}/${item.imageColor}/${item.imageColor}`
    image.alt = `${item.category} ${item.name}`
    watchImage(image)

    // 46 – cantitatea apare mereu, între − și +
    const quantity = cartItem.querySelector("[data-quantity]")
    quantity.innerText = entry.quantity

    // 42 modify price
    const price = cartItem.querySelector("[data-price]")
    price.innerText = formatCurrency((item.priceCents * entry.quantity) / 100)

    cartItemContainer.appendChild(cartItem)
  })
}

/* ---------- Checkout ---------- */

function resetCheckout() {
  checkoutElements = undefined
  checkoutPayment.innerHTML = ""
  checkoutForm.classList.add("hidden")
  checkoutForm.elements.name.readOnly = false
  checkoutForm.elements.email.readOnly = false
  checkoutSubmit.innerText = "Continue to payment"
  checkoutSubmit.disabled = false
  checkoutError.innerText = ""
  checkoutButton.classList.remove("hidden")
  checkoutSuccess.classList.add("hidden")
}

async function handleCheckoutSubmit(e) {
  e.preventDefault()
  checkoutError.innerText = ""
  checkoutSubmit.disabled = true

  // a doua apăsare: formularul de card e deja afișat, deci plătim
  if (checkoutElements != null) {
    await payOrder()
    return
  }

  checkoutSubmit.innerText = "Please wait…"

  try {
    // trimitem doar id-urile și cantitățile – prețul îl calculează serverul
    const res = await fetch(`${API_URL}/orders/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: checkoutForm.elements.name.value,
        email: checkoutForm.elements.email.value,
        items: shoppingCart.map((entry) => ({
          id: entry.id,
          quantity: entry.quantity,
        })),
      }),
    })
    if (!res.ok) throw new Error()
    const { clientSecret, totalCents } = await res.json()

    checkoutStripe = await stripePromise
    checkoutElements = checkoutStripe.elements({
      clientSecret,
      appearance: { theme: "stripe" },
    })
    checkoutElements.create("payment").mount(checkoutPayment)

    checkoutForm.elements.name.readOnly = true
    checkoutForm.elements.email.readOnly = true
    checkoutSubmit.innerText = `Pay ${formatCurrency(totalCents / 100)}`
  } catch {
    checkoutError.innerText = "Something went wrong. Please try again."
    checkoutSubmit.innerText = "Continue to payment"
  } finally {
    checkoutSubmit.disabled = false
  }
}

async function payOrder() {
  const { error, paymentIntent } = await checkoutStripe.confirmPayment({
    elements: checkoutElements,
    confirmParams: {
      return_url: `${window.location.origin}/store.html`,
    },
    // cu cardul de test nu mai pleacă de pe pagină
    redirect: "if_required",
  })

  if (error != null) {
    checkoutError.innerText =
      error.type === "card_error" || error.type === "validation_error"
        ? error.message
        : "An unexpected error occurred."
    checkoutSubmit.disabled = false
    return
  }

  if (paymentIntent?.status === "succeeded") {
    // golim coșul, dar lăsăm panoul deschis cu mesajul de mulțumire
    shoppingCart = []
    saveCart()
    cartItemContainer.innerHTML = ""
    cartTotal.innerText = formatCurrency(0)
    cartQuantity.innerText = 0
    checkoutForm.classList.add("hidden")
    checkoutSuccess.innerText =
      "Thank you! Your order is confirmed. Check your email for the details."
    checkoutSuccess.classList.remove("hidden")
  }
}