import express from "express";
import { setFavorite } from "../data/favorites.js";
import { authMiddleware } from "../middleware.js";

const router = express.Router();
router.post("/api/favorites/:id", authMiddleware, async (req, res, next) => {
  try {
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
