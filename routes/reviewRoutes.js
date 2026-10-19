import express from "express";
import * as reviews from "../data/reviews.js";
import { renderDetail } from "./placeRoutes.js";
import { authMiddleware } from "../middleware.js";
import { AppError, safeFormValues } from "../helpers.js";

const router = express.Router();
const handleSave = async (req, res, next, editing) => {
  try {
    if (editing) {
      const list = await reviews.listReviews(req.params.id);
      if (!list.some((review) => review._id === req.params.reviewId))
        throw new AppError("That review does not belong to this place.", 404);
      await reviews.updateReview(
        req.params.reviewId,
        req.session.user._id,
        req.body,
      );
    } else
      await reviews.createReview(req.params.id, req.session.user._id, req.body);
    return res.redirect(303, `/places/${req.params.id}#reviews`);
  } catch (error) {
    if (!error.status || [403, 404].includes(error.status)) return next(error);
    try {
      await renderDetail(
        req,
        res,
        req.params.id,
        error.message,
        safeFormValues(req.body, [
          "comment",
          "quietness",
          "wifi",
          "outlets",
          "seating",
        ]),
        error.status,
      );
    } catch (detailError) {
      next(detailError);
    }
  }
};
router.post("/places/:id/reviews", authMiddleware, (req, res, next) =>
  handleSave(req, res, next, false),
);
router.post(
  "/places/:id/reviews/:reviewId/edit",
  authMiddleware,
  (req, res, next) => handleSave(req, res, next, true),
);
router.post("/reviews/:id/delete", authMiddleware, async (req, res, next) => {
  try {
    const removed = await reviews.deleteReview(
      req.params.id,
      req.session.user._id,
    );
    res.redirect(303, `/places/${removed.placeId}#reviews`);
  } catch (error) {
    next(error);
  }
});
export default router;
