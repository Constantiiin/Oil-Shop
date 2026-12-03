// 39
import items from "./items.json"
// 44
import formatCurrency from "./util/formatCurrency"
// 70
import addGlobalEventListener from "./util/addGlobalEventListener"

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
// 28
export function setupShoppingCart() {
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
  //   48 stergem mb-6 ca sa nu avem cart-uri la inceput
  const existingItem = shoppingCart.find((entry) => entry.id === id)
  if (existingItem) {
    existingItem.quantity++
  } else {
    shoppingCart.push({ id: id, quantity: 1 })
  }
  // 43 punem parseInt la id ca nu citeste stringul facem in store
  //   console.log(shoppingCart)
  //   36
  renderCart()
  //   73
  saveCart()
}

// 62
// Remove items from cart
// 64 creem o alta functie la utulity addGlobal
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
  // 50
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
    // 46
        // cantitatea apare mereu, între − și +
    const quantity = cartItem.querySelector("[data-quantity]")
    quantity.innerText = entry.quantity
    // 42 modify price
    const price = cartItem.querySelector("[data-price]")
    price.innerText = formatCurrency((item.priceCents * entry.quantity) / 100)

    cartItemContainer.appendChild(cartItem)
  })
}

//  Calculate an accurate total
