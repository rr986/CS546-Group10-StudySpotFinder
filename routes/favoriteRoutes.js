import { AppError, checkId } from "../helpers.js";
import express from "express";
import { setFavorite } from "../data/favorites.js";
import { authMiddleware } from "../middleware.js";

const router = express.Router();
router.post("/api/favorites/:id", authMiddleware, async (req, res, next) => {
  try {
    checkId(req.params.id);
    if (typeof req.body?.saved !== "boolean")
      throw new AppError("Saved must be true or false.");
    const result = await setFavorite(
      req.session.user._id,
      req.params.id,
      req.body?.saved,
    );
    res.json(result);
  } catch (error) {
    next(error);
  }
});
export default router;
