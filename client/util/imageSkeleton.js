const FALLBACK_IMAGE = "/images/no-image.svg"

// scoate skeleton-ul când poza s-a încărcat; dacă nu se încarcă, pune poza de rezervă
export function watchImage(img) {
  if (img.complete && img.naturalWidth > 0) {
    img.classList.remove("skeleton")
    return
  }

  img.addEventListener("load", () => img.classList.remove("skeleton"), {
    once: true,
  })

  img.addEventListener(
    "error",
    () => {
      img.classList.remove("skeleton")
      // evităm o buclă dacă lipsește chiar și poza de rezervă
      if (!img.src.endsWith(FALLBACK_IMAGE)) img.src = FALLBACK_IMAGE
    },
    { once: true },
  )
}

// pentru pozele scrise direct în HTML (galeria, serviciile)
export function setupImageSkeletons() {
  document.querySelectorAll("img.skeleton").forEach(watchImage)
}