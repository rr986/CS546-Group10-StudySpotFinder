import express from "express";
import { register, login } from "../data/users.js";
import { checkPassword, AppError, safeFormValues } from "../helpers.js";
import { authMiddleware, loginRedirectMiddleware } from "../middleware.js";

const router = express.Router();
const establishSession = (req, user) =>
  new Promise((resolve, reject) => {
    req.session.regenerate((error) => {
      if (error) return reject(error);
      req.session.user = user;
      req.session.save((error) => (error ? reject(error) : resolve()));
    });
  });
router
  .route("/register")
  .get(loginRedirectMiddleware, (req, res) =>
    res.render("register", { title: "Join Study Spot" }),
  )
  .post(loginRedirectMiddleware, async (req, res, next) => {
    try {
      if (typeof req.body.password !== "string" || typeof req.body.confirmPassword !== "string" ||
          req.body.password !== req.body.confirmPassword)
        throw new AppError("Passwords do not match.");
      checkPassword(req.body.password);
      const user = await register(
        req.body.name,
        req.body.email,
        req.body.password,
      );
      await establishSession(req, user);
      return res.redirect(303, "/");
    } catch (error) {
      if (!error.status) return next(error);
      return res.status(error.status).render("register", {
        title: "Join Study Spot",
        error: error.message,
        values: safeFormValues(req.body, ["name", "email"]),
      });
    }
  });
router
  .route("/login")
  .get(loginRedirectMiddleware, (req, res) =>
    res.render("login", { title: "Welcome back" }),
  )
  .post(loginRedirectMiddleware, async (req, res, next) => {
    try {
      const user = await login(req.body.email, req.body.password);
      await establishSession(req, user);
      return res.redirect(303, "/");
    } catch (error) {
      if (!error.status) return next(error);
      return res.status(error.status).render("login", {
        title: "Welcome back",
        error: error.message,
        values: safeFormValues(req.body, ["email"]),
      });
    }
  });
router.post("/logout", authMiddleware, (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);
    res.clearCookie("AuthenticationState", { path: "/", httpOnly: true, sameSite: "lax",
      secure: process.env.NODE_ENV === "production" });
    return res.redirect(303, "/");
  });
});
export default router;
