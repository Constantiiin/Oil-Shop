export const OIL_SERVICES = [
  {
    id: "oil-change",
    name: "Oil Change",
    price: 60,
    deposit: 15,
    hours: 1,
    color: "#f5b301",
    includes: [
      "Old engine oil drained",
      "New oil filter",
      "Up to 5L of manufacturer-approved oil",
      "Service light reset",
      "Fluid levels checked",
    ],
  },
  {
    id: "carbon-cleaning",
    name: "Engine Carbon Cleaning",
    price: 90,
    deposit: 20,
    hours: 1,
    color: "#1c69d4",
    includes: [
      "Carbon build-up removed from the engine",
      "Helps restore power and fuel economy",
      "Smoother idle",
      "Lower emissions",
    ],
  },
  {
    id: "oil-change-carbon-cleaning",
    name: "Oil Change + Carbon Cleaning",
    price: 135,
    deposit: 25,
    hours: 2,
    color: "#0a7d3b",
    includes: [
      "Everything in Engine Carbon Cleaning",
      "Everything in Oil Change",
      "Carbon clean first, so the new oil goes into a clean engine",
      "Save £15 compared to booking separately",
    ],
  },
]

// programul pe zile: 0 = duminică, 1 = luni ... 6 = sâmbătă; null = închis
export const OPENING_HOURS = {
  0: null,
  1: [9, 17],
  2: [9, 17],
  3: [9, 17],
  4: [9, 17],
  5: [9, 17],
  6: [9, 14],
}

export const BAYS = 2 // câte mașini se pot face în paralel