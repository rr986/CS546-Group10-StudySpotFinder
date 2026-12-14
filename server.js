import express from "express";
import session from "express-session";
import { create } from "express-handlebars";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { randomBytes } from "node:crypto";
import configRoutes from "./routes/index.js";
import loggingMiddleware, { csrfMiddleware } from "./middleware.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const labels = {
  wifi: "Wi-Fi",
  quietness: "Quietness",
  outlets: "Outlets",
  seating: "Seating",
  name: "Name A–Z",
  saved: "Recently saved",
  library: "Library",
  cafe: "Café",
  campus: "Campus space",
  coworking: "Coworking",
  plenty: "Plenty of seating",
  some: "Some seating",
  busy: "Busy",
};
export const createApp = () => {
  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set("X-Content-Type-Options", "nosniff");
    res.set("X-Frame-Options", "DENY");
    res.set("Referrer-Policy", "same-origin");
    const mapPage = req.path === "/" || req.path === "/map" || req.path.startsWith("/places");
    res.set(
      "Content-Security-Policy",
      `default-src 'self'; script-src 'self'${mapPage ? " https://unpkg.com" : ""}; style-src 'self'${mapPage ? " https://unpkg.com" : ""}; img-src 'self' data:${mapPage ? " blob: https://unpkg.com https://tiles.openfreemap.org https://assets.openfreemap.com" : ""}; connect-src 'self'${mapPage ? " https://tiles.openfreemap.org https://assets.openfreemap.com" : ""}; worker-src 'self'${mapPage ? " blob:" : ""}; child-src 'self'${mapPage ? " blob:" : ""}; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'`,
    );
    next();
  });
  app.use("/public", express.static(join(__dirname, "public")));
  app.use(express.json({ limit: "20kb" }));
  app.use(express.urlencoded({ extended: false, limit: "20kb" }));
  const hbs = create({
    extname: ".handlebars",
    defaultLayout: "main",
    layoutsDir: join(__dirname, "views/layouts"),
    partialsDir: join(__dirname, "views/partials"),
    helpers: {
      label: (value) => labels[value] || value,
      plural: (count) => (count === 1 ? "" : "s"),
      rating: (value) =>
        typeof value === "number" ? String(Number(value.toFixed(1))) : "—",
      date: (value) =>
        new Date(value).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          year: "numeric",
          timeZone: "America/New_York",
        }),
      initial: (value) => value?.slice(0, 1).toUpperCase() || "?",
      dateTime: value => new Date(value).toLocaleString("en-US", {
        dateStyle: "medium", timeStyle: "short", timeZone: "America/New_York" }),
      iso: value => new Date(value).toISOString(),
    },
  });
  app.engine("handlebars", hbs.engine);
  app.set("view engine", "handlebars");
  app.set("views", join(__dirname, "views"));
  const production = process.env.NODE_ENV === "production";
  const secret = process.env.SESSION_SECRET || randomBytes(32).toString("hex");
  if (production && (!process.env.SESSION_SECRET || secret.length < 32))
    throw new Error(
      "Set SESSION_SECRET to at least 32 characters for production.",
    );
  app.use(
    session({
      name: "AuthenticationState",
      secret,
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: production,
        maxAge: 1000 * 60 * 60 * 24,
      },
    }),
  );
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use(loggingMiddleware);
  app.use(csrfMiddleware);
  configRoutes(app);
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status =
      error.status >= 400 && error.status < 600 ? error.status : 500;
    if (status >= 500) console.error(error);
    const message = error.type === "entity.parse.failed" ? "The request contains invalid JSON." :
      error.type === "entity.too.large" ? "The request is too large." :
      status >= 500 ? "Something went wrong. Please try again." : error.message;
    if (req.path.startsWith("/api/"))
      return res.status(status).json({ error: message });
    return res
      .status(status)
      .render("error", {
        title: status === 404 ? "Not found" : "Unable to complete request",
        message,
        status,
      });
  });
  return app;
};
