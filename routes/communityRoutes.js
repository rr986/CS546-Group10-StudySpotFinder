import express from "express";
import { createCrowdReport } from "../data/crowdReports.js";
import { createListingFlag, resolveListingFlag } from "../data/listingFlags.js";
import { authMiddleware } from "../middleware.js";
import { renderDetail } from "./placeRoutes.js";
import { crowdLabels, CROWD_REPORT_MINUTES } from "../helpers.js";
const router = express.Router();
for (const [action, method, field, success] of [
  ["crowd-reports", createCrowdReport, "level", "crowd-reported"],
  ["flags", createListingFlag, "note", "flag-sent"],
]) {
  router.post(`/places/:id/${action}`, authMiddleware, async (req, res, next) => {
    try {
      await method(req.params.id, req.session.user._id, req.body[field]);
      res.redirect(303, `/places/${req.params.id}?notice=${success}#community`);
    } catch (error) {
      if (!error.status || error.status === 404) return next(error);
      try {
        if (action === "flags" && (error.status === 400 || error.status === 409)) {
          res.locals.flagError = error.message;
          res.locals.flagNote = typeof req.body.note === "string" ? req.body.note : "";
          return await renderDetail(req, res, req.params.id, null, null, error.status);
        }
        await renderDetail(req, res, req.params.id, null, null, error.status, error.message);
      } catch (renderError) {
        next(renderError);
      }
    }
  });
}
router.post("/api/places/:id/crowd-reports", authMiddleware, async (req, res, next) => {
  try {
    const record = await createCrowdReport(req.params.id, req.session.user._id, req.body?.level);
    res.status(201).json({ report: { level: record.level, label: crowdLabels[record.level],
      createdAt: record.createdAt,
      expiresAt: new Date(record.createdAt.getTime() + CROWD_REPORT_MINUTES * 60000) } });
  } catch (error) {
    next(error);
  }
});
router.post("/flags/:id/resolve", authMiddleware, async (req, res, next) => {
  try {
    const result = await resolveListingFlag(req.params.id, req.session.user._id);
    res.redirect(303, `/places/${result.placeId}?notice=flag-resolved#listing-flags`);
  } catch (error) { next(error); }
});
export default router;
