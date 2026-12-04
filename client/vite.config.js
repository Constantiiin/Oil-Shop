import { resolve } from "path"
import { defineConfig } from "vite"

export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, "index.html"),
        team: resolve(import.meta.dirname, "team.html"),
        store: resolve(import.meta.dirname, "store.html"),
          admin: resolve(import.meta.dirname, "admin.html"),
        login: resolve(import.meta.dirname, "login.html"),
      },
    },
  },
})
