import { Request, Response, NextFunction } from "express"

// Aici vom verifica login-ul (JWT sau Firebase).
// Până atunci: pe localhost merge, online e blocat, ca să nu poată nimeni anula programări.
export function requireAdmin(_req: Request, res: Response, next: NextFunction) {
  if (process.env.NODE_ENV === "production") {
    res.status(401).json({ error: "Admin login is not set up yet" })
    return
  }
  next()
}