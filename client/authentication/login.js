import { onAuthStateChanged, signInWithEmailAndPassword } from "firebase/auth"
import { auth } from "./firebase"

// contul demo (îl creezi în Firebase Console → Authentication → Users)
const DEMO_EMAIL = "oil@constantin.com"
const DEMO_PASSWORD = "oiloil"

const form = document.getElementById("login-form")
const errorEl = document.getElementById("error")
const buttons = form.querySelectorAll("button")

// textul de sub formular vine din aceleași constante, ca să nu difere
document.getElementById("demo-email").textContent = DEMO_EMAIL
document.getElementById("demo-password").textContent = DEMO_PASSWORD

// admin.js te trimite înapoi aici cu ?denied=1 dacă contul nu are acces
const denied = new URLSearchParams(window.location.search).has("denied")
if (denied) {
  errorEl.textContent = "This account doesn't have admin access."
}

const messages = {
  "auth/invalid-credential": "Incorrect email or password.",
  "auth/invalid-email": "Please enter a valid email address.",
  "auth/too-many-requests": "Too many attempts. Please try again in a few minutes.",
  "auth/network-request-failed": "Network error. Check your connection.",
}

async function login(email, password) {
  errorEl.textContent = ""
  buttons.forEach((button) => (button.disabled = true))
  try {
    await signInWithEmailAndPassword(auth, email, password)
    window.location.href = "/admin.html"
  } catch (err) {
    console.error(err)
    errorEl.textContent = messages[err.code] ?? "Something went wrong. Please try again."
    buttons.forEach((button) => (button.disabled = false))
  }
}

form.addEventListener("submit", (e) => {
  e.preventDefault()
  login(
    document.getElementById("email").value.trim(),
    document.getElementById("password").value,
  )
})

document.getElementById("demo-login").addEventListener("click", () => {
  login(DEMO_EMAIL, DEMO_PASSWORD)
})

// dacă ești deja logat, mergi direct în panou
onAuthStateChanged(auth, (user) => {
  if (user != null && !denied) window.location.replace("/admin.html")
})