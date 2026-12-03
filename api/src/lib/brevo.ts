import axios from "axios"
import { env } from "../config"

export const brevoApi = axios.create({
  baseURL: "https://api.brevo.com/v3",
  headers: { "api-key": env.BREVO_API_KEY },
})