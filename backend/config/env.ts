import "dotenv/config";

export const port = Number(process.env.PORT ?? 4000);
export const clientOrigin = process.env.CLIENT_ORIGIN ?? "http://localhost:5173";
const configuredJwtSecret = process.env.JWT_SECRET;

if (!configuredJwtSecret || configuredJwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be set to at least 32 characters in backend/.env");
}

export const jwtSecret: string = configuredJwtSecret;
