import express from "express";
import * as places from "../data/places.js";
import * as reviews from "../data/reviews.js";
import { getUserById } from "../data/users.js";
import { favoriteIds } from "../data/favorites.js";
import { authMiddleware } from "../middleware.js";
import { listUpcomingSessions } from "../data/sessions.js";
import { getCurrentCrowdReport } from "../data/crowdReports.js";
import { listListingFlags } from "../data/listingFlags.js";
import {
  AppError,
  categories,
  dimensions,
  safeFormValues,
  validateFilters,
} from "../helpers.js";

const router = express.Router();
const categoryOptions = (selected) =>
  categories.map((value) => ({ value, selected: value === selected }));
const ratingOptions = (selected) =>
  [1, 2, 3, 4, 5].map((value) => ({
    value,
    selected: String(value) === String(selected),
  }));
const placeForm = (values = {}, editId) => ({
  title: editId ? "Edit your study spot" : "Share a study spot",
  values,
  editing: Boolean(editId),
  cancelUrl: editId ? `/places/${encodeURIComponent(editId)}` : "/",
  action: editId ? `/places/${editId}/edit` : "/places",
  categoryOptions: categoryOptions(values.category),
  hasMap: true,
  isLocationPicker: true,
});
const browse = async (req, res, favoritesOnly = false) => {
  const listing = await places.listPlaces(
    validateFilters(req.query, favoritesOnly),
    favoritesOnly ? req.session.user._id : undefined,
  );
  const saved = !favoritesOnly && req.session.user ? await favoriteIds(req.session.user._id) : [];
  for (const place of listing.places) place.saved = favoritesOnly || saved.includes(place._id);
  const makePage = (page) => {
    const query = new URLSearchParams({ ...listing.filters, page });
    return `${favoritesOnly ? "/favorites" : "/"}?${query}`;
  };
  return res.render("browse", {
    title: favoritesOnly ? "Your saved study spots" : "Find your study spot",
    ...listing,
    favoritesOnly,
    hasMap: !favoritesOnly,
    mappedPlaces: favoritesOnly ? [] : listing.places,
    categoryOptions: categoryOptions(listing.filters.category),
    sortOptions: [...(favoritesOnly ? ["saved"] : []), "name", ...dimensions].map((value) => ({
      value,
      selected: value === listing.filters.sort,
    })),
    filterDimensions: dimensions.map((key) => ({
      key,
      options: [0, 3, 4, 5].map((value) => ({
        value,
        selected: value === listing.filters[key],
      })),
    })),
    previous:
      listing.filters.page > 1 ? makePage(listing.filters.page - 1) : null,
    next:
      listing.filters.page * 12 < listing.total
        ? makePage(listing.filters.page + 1)
        : null,
  });
};
export const renderDetail = async (
  req,
  res,
  id,
  error,
  submitted,
  status = 200,
  communityError,
) => {
  const place = await places.getPlace(id);
  const contributor = await getUserById(place.ownerId);
  id = place._id;
  const summary = await places.getSummary(id);
  const list = await reviews.listReviews(id);
  const userId = req.session.user?._id;
  const ownReview = list.find((review) => review.userId === userId);
  for (const review of list) review.own = review.userId === userId;
  const values = submitted || ownReview || {};
  const saved = userId ? (await favoriteIds(userId)).includes(id) : false;
  const upcomingSessions = await listUpcomingSessions(id);
  const crowdReport = await getCurrentCrowdReport(id);
  const flags = place.ownerId === userId ? await listListingFlags(id, userId) : [];
  const notices = { "crowd-reported": "Crowd report added. Thank you!", "flag-sent": "Your correction note was sent to the contributor.", "flag-resolved": "Listing flag marked resolved." };
  return res.status(status).render("detail", {
    title: place.name,
    place,
    contributorName: contributor.username,
    summary,
    reviews: list,
    ownReview,
    canEdit: place.ownerId === userId,
    saved,
    error,
    upcomingSessions,
    crowdReport,
    flags,
    communityError,
    notice: typeof req.query.notice === "string" ? notices[req.query.notice] : undefined,
    values,
    reviewAction: ownReview
      ? `/places/${id}/reviews/${ownReview._id}/edit`
      : `/places/${id}/reviews`,
    reviewDimensions: dimensions.map((key) => ({
      key,
      options: ratingOptions(values[key]),
    })),
  });
};
router.get("/", async (req, res, next) => {
  try {
    await browse(req, res);
  } catch (error) {
    next(error);
  }
});
router.get("/favorites", authMiddleware, async (req, res, next) => {
  try {
    await browse(req, res, true);
  } catch (error) {
    next(error);
  }
});
router.get("/map", async (req, res, next) => {
  try {
    res.render("map", { title: "Study spot map", hasMap: true, mappedPlaces: await places.listMappedPlaces() });
  } catch (error) {
    next(error);
  }
});
router.get("/places/new", authMiddleware, (req, res) =>
  res.render("place-form", placeForm()),
);
router.post("/places", authMiddleware, async (req, res, next) => {
  try {
    const place = await places.createPlace(req.session.user._id, req.body);
    return res.redirect(303, `/places/${place._id}`);
  } catch (error) {
    if (!error.status) return next(error);
    res.status(error.status).render("place-form", {
      ...placeForm(
        safeFormValues(req.body, [
          "name",
          "address",
          "city",
          "category",
          "description",
          "latitude",
          "longitude",
        ]),
      ),
      error: error.message,
      matches: error.matches,
    });
  }
});
router.get("/places/:id/edit", authMiddleware, async (req, res, next) => {
  try {
    const place = await places.getPlace(req.params.id);
    if (place.ownerId !== req.session.user._id)
      throw new AppError("You can only edit places you contributed.", 403);
    res.render("place-form", placeForm(place, place._id));
  } catch (error) {
    next(error);
  }
});
router.post("/places/:id/edit", authMiddleware, async (req, res, next) => {
  try {
    const updated = await places.updatePlace(
      req.params.id,
      req.session.user._id,
      req.body,
    );
    return res.redirect(303, `/places/${updated._id}`);
  } catch (error) {
    if (!error.status || error.status === 403 || error.status === 404)
      return next(error);
    res.status(error.status).render("place-form", {
      ...placeForm(
        safeFormValues(req.body, [
          "name",
          "address",
          "city",
          "category",
          "description",
          "latitude",
          "longitude",
        ]),
        req.params.id,
      ),
      error: error.message,
      matches: error.matches,
    });
  }
});
router.get("/places/:id", async (req, res, next) => {
  try {
    await renderDetail(req, res, req.params.id);
  } catch (error) {
    next(error);
  }
});
export default router;
