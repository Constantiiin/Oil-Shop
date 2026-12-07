// anul din footer se actualizează singur în fiecare an
document.querySelectorAll("[data-year]").forEach((element) => {
  element.innerText = new Date().getFullYear()
})
