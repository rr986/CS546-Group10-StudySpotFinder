import express from "express";
import { getMyListings, resolveListingFlag, reopenListingFlag } from "../data/listingFlags.js";
import { authMiddleware } from "../middleware.js";
import { AppError } from "../helpers.js";

const router = express.Router();
router.use(authMiddleware);

const checkView = (view = "all") => {
  if (!["all", "open", "resolved"].includes(view))
    throw new AppError("Choose all listings, open notes or resolved notes.");
  return view;
};

const showListings = async (req, res, view, error) => {
  const listings = await getMyListings(req.session.user._id);
  const history = view === "resolved";
  const visible = [];
  let openCount = 0;
  let resolvedCount = 0;
  for (const place of listings) {
    openCount += place.open.length;
    resolvedCount += place.resolved.length;
    const notes = history ? place.resolved : place.open;
    if (view === "all" || notes.length) visible.push({ ...place, notes });
  }
  if (!history) visible.sort((a, b) => b.open.length - a.open.length);
  const notice = req.session.listingNotice;
  delete req.session.listingNotice;
  return res.status(error ? 409 : 200).render("my-listings", {
    title: "My listings",
    isMyListingsPage: true,
    view,
    showAll: view === "all",
    showOpen: view === "open",
    history,
    total: listings.length,
    openCount,
    resolvedCount,
    listings: visible,
    notice: error ? null : notice,
    error,
  });
};

router.get("/", async (req, res, next) => {
  try {
    await showListings(req, res, checkView(req.query.view));
  } catch (error) { next(error); }
});

for (const [action, update, message] of [
  ["resolve", resolveListingFlag, "Note moved to Resolved notes."],
  ["reopen", reopenListingFlag, "Note moved back to Open notes."],
]) {
  router.post("/:id/" + action, async (req, res, next) => {
    try {
      const view = checkView(req.query.view);
      try {
        await update(req.params.id, req.session.user._id);
      } catch (error) {
        if (error.status !== 409) throw error;
        return await showListings(req, res, view, error.message);
      }
      req.session.listingNotice = message;
      res.redirect(303, view === "all" ? "/my-listings" : "/my-listings?view=" + view);
    } catch (error) { next(error); }
  });
}
export default router;
