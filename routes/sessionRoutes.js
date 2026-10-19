import express from "express";
import * as sessions from "../data/sessions.js";
import { getPlace } from "../data/places.js";
import { authMiddleware } from "../middleware.js";
import { AppError, easternDateTime, safeFormValues } from "../helpers.js";

const router = express.Router();
const formData = (place, values = {}, id) => ({ title: id ? "Edit study session" : "Create study session",
  place, values, editing: Boolean(id), action: id ? `/sessions/${id}/edit` : `/places/${place._id}/sessions` });
router.get("/places/:id/sessions/new", authMiddleware, async (req, res, next) => {
  try { res.render("session-form", formData(await getPlace(req.params.id))); }
  catch (error) { next(error); }
});
router.post("/places/:id/sessions", authMiddleware, async (req, res, next) => {
  try {
    const session = await sessions.createSession(req.params.id, req.session.user._id, req.body);
    res.redirect(303, `/sessions/${session._id}`);
  } catch (error) {
    if (!error.status || error.status === 404) return next(error);
    try { res.status(error.status).render("session-form", { ...formData(await getPlace(req.params.id),
      safeFormValues(req.body, ["subject", "description", "startsAt", "endsAt"])), error: error.message }); }
    catch (renderError) { next(renderError); }
  }
});
router.get("/sessions/:id", async (req, res, next) => {
  try {
    const session = await sessions.getSession(req.params.id);
    const place = await getPlace(session.placeId);
    const userId = req.session.user?._id;
    const future = session.status === "scheduled" && new Date(session.startsAt) > new Date();
    const organizer = userId === session.organizerId;
    const joined = session.attendeeIds.includes(userId);
    res.render("session-detail", { title: session.subject, session, place, organizer, joined,
      canEdit: organizer && future, canCancel: organizer && session.status === "scheduled",
      canJoin: Boolean(userId && future && !joined), canLeave: Boolean(userId && joined && !organizer),
      closed: !future, canceled: session.status === "canceled" });
  } catch (error) { next(error); }
});
router.get("/sessions/:id/edit", authMiddleware, async (req, res, next) => {
  try {
    const session = await sessions.getSession(req.params.id);
    if (session.organizerId !== req.session.user._id)
      throw new AppError("Only the organizer can edit this session.", 403);
    if (session.status !== "scheduled" || new Date(session.startsAt) <= new Date())
      throw new AppError("Canceled or started sessions cannot be edited.", 409);
    const values = { ...session, startsAt: easternDateTime(session.startsAt), endsAt: easternDateTime(session.endsAt) };
    res.render("session-form", formData(await getPlace(session.placeId), values, session._id));
  } catch (error) { next(error); }
});
router.post("/sessions/:id/edit", authMiddleware, async (req, res, next) => {
  try {
    const session = await sessions.updateSession(req.params.id, req.session.user._id, req.body);
    res.redirect(303, `/sessions/${session._id}`);
  } catch (error) {
    if (!error.status || [403, 404, 409].includes(error.status)) return next(error);
    try {
      const session = await sessions.getSession(req.params.id);
      res.status(error.status).render("session-form", { ...formData(await getPlace(session.placeId),
        safeFormValues(req.body, ["subject", "description", "startsAt", "endsAt"]), session._id), error: error.message });
    } catch (renderError) { next(renderError); }
  }
});
for (const [action, method] of [["join", sessions.joinSession], ["leave", sessions.leaveSession], ["cancel", sessions.cancelSession]]) {
  router.post(`/sessions/:id/${action}`, authMiddleware, async (req, res, next) => {
    try { await method(req.params.id, req.session.user._id); res.redirect(303, `/sessions/${req.params.id}`); }
    catch (error) { next(error); }
  });
}
export default router;
