import items from "./items.json"
import { addToCart } from "./shoppingCart"
import formatCurrency from "./util/formatCurrency"
import addGlobalEventListener from "./util/addGlobalEventListener"
import { watchImage } from "./util/imageSkeleton"

const storeItemTemplate = document.querySelector("#store-item-template")
const storeItemContainer = document.querySelector("[data-store-container]")
const filtersForm = document.querySelector("[data-store-filters]")
const storeCount = document.querySelector("[data-store-count]")
const IMAGE_URL = "https://dummyimage.com/420x260"

export function setupStore() {
  if (storeItemContainer == null) return

  addGlobalEventListener("click", "[data-add-to-cart-button]", (e) => {
    const id = e.target.closest("[data-store-item]").dataset.itemId
    addToCart(parseInt(id))
  })

  fillFilterOptions()

  // se filtrează pe loc, cât scrii sau alegi
  filtersForm.addEventListener("input", renderStore)
  // „reset” golește formularul abia după eveniment, deci așteptăm o clipă
  filtersForm.addEventListener("reset", () => setTimeout(renderStore))

  renderStore()
}

/* ---------- Filtrele ---------- */

// opțiunile din liste se iau din items.json
function fillFilterOptions() {
  addOptions("brand", unique(items.map((i) => i.category)).sort())
  addOptions(
    "viscosity",
    unique(items.map((i) => i.viscosity)).sort(compareViscosity),
  )
  addOptions(
    "size",
    unique(items.map((i) => i.size)).sort(
      (a, b) => parseFloat(a) - parseFloat(b),
    ),
  )
}

function addOptions(selectName, values) {
  const select = filtersForm.elements[selectName]
  values.forEach((value) => {
    const option = document.createElement("option")
    option.value = value
    option.innerText = value
    select.append(option)
  })
}

function unique(values) {
  return [...new Set(values)]
}

// "0W-20" < "0W-30" < "5W-30" < "10W-40" (după numere, nu alfabetic)
function compareViscosity(a, b) {
  const [aCold, aHot] = a.split("W-").map(Number)
  const [bCold, bHot] = b.split("W-").map(Number)
  return aCold - bCold || aHot - bHot
}

function getFilteredItems() {
  const search = filtersForm.elements.search.value.trim().toLowerCase()
  const brand = filtersForm.elements.brand.value
  const viscosity = filtersForm.elements.viscosity.value
  const size = filtersForm.elements.size.value
  const maxPrice = parseFloat(filtersForm.elements.maxPrice.value)

  return items.filter((item) => {
    const fullName = `${item.category} ${item.name}`.toLowerCase()
    if (search !== "" && !fullName.includes(search)) return false
    if (brand !== "" && item.category !== brand) return false
    if (viscosity !== "" && item.viscosity !== viscosity) return false
    if (size !== "" && item.size !== size) return false
    if (!isNaN(maxPrice) && item.priceCents / 100 > maxPrice) return false
    return true
  })
}

/* ---------- Afișarea ---------- */

function renderStore() {
  const filteredItems = getFilteredItems()

  storeItemContainer.innerHTML = ""
  filteredItems.forEach(renderStoreItem)

  if (filteredItems.length === 0) {
    storeCount.innerText = "No oils match your filters."
  } else if (filteredItems.length === items.length) {
    storeCount.innerText = `${items.length} products`
  } else {
    storeCount.innerText = `Showing ${filteredItems.length} of ${items.length} products`
  }
}

function renderStoreItem(item) {
  const storeItem = storeItemTemplate.content.cloneNode(true)

  const container = storeItem.querySelector("[data-store-item]")
  container.dataset.itemId = item.id

  const name = storeItem.querySelector("[data-name]")
  name.innerText = item.name

  const category = storeItem.querySelector("[data-category]")
  category.innerText = item.category

  const image = storeItem.querySelector("[data-image]")
  image.src =
    item.image ?? `${IMAGE_URL}/${item.imageColor}/${item.imageColor}`
  image.alt = `${item.category} ${item.name}`
 watchImage(image)

  const price = storeItem.querySelector("[data-price]")
  price.innerText = formatCurrency(item.priceCents / 100)

  storeItemContainer.appendChild(storeItem)
}