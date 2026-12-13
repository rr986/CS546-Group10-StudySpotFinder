import { randomBytes, timingSafeEqual } from "node:crypto";

const loggingMiddleware = (req, res, next) => {
  if (process.env.NODE_ENV !== "test") {
    const started = performance.now();
    const state = req.session.user ? "Authenticated" : "Guest";
    res.once("finish", () => console.log(
      `[${new Date().toUTCString()}] ${req.method} ${req.path} (${state}) ${res.statusCode} ${Math.round(performance.now() - started)}ms`,
    ));
  }
  next();
};
export const authMiddleware = (req, res, next) => {
  if (!req.session.user) {
    if (req.path.startsWith("/api/"))
      return res.status(401).json({ error: "Please sign in to save a place." });
    return res.redirect("/login");
  }
  next();
};
export const loginRedirectMiddleware = (req, res, next) => {
  if (req.session.user) return res.redirect("/");
  next();
};
export const csrfMiddleware = (req, res, next) => {
  if (!req.session.csrfToken)
    req.session.csrfToken = randomBytes(32).toString("hex");
  res.locals.csrfToken = req.session.csrfToken;
  res.locals.currentUser = req.session.user;
  res.locals.isFavoritesPage = req.path === "/favorites";
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const token = req.get("x-csrf-token") || req.body?._csrf;
  const valid =
    typeof token === "string" &&
    /^[a-f\d]{64}$/.test(token) &&
    timingSafeEqual(Buffer.from(token), Buffer.from(req.session.csrfToken));
  if (!valid) {
    const error = new Error(
      "Your form expired. Reload the page and try again.",
    );
    error.status = 403;
    return next(error);
  }
  next();
};
export default loggingMiddleware;
