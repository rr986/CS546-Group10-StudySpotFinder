import { places, reviews, favorites } from "../config/mongoCollections.js";
import {
  checkId,
  validatePlace,
  validateFilters,
  searchWords,
  foldText,
  serialize,
  AppError,
  dimensions,
} from "../helpers.js";
import { getUserById } from "./users.js";

const normalizeName = name =>
  name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();
const similarNames = (firstName, secondName) => {
  const first = normalizeName(firstName);
  const second = normalizeName(secondName);
  if (!first || !second) return firstName.trim() === secondName.trim();
  if (first === second) return true;
  const a = new Set(first.split(" ")), b = new Set(second.split(" "));
  const overlap = [...a].filter(word => b.has(word)).length;
  if (overlap / new Set([...a, ...b]).size >= 0.75) return true;
  const length = Math.max(first.length, second.length);
  if (Math.abs(first.length - second.length) / length > 0.2) return false;
  let previous = Array.from({ length: second.length + 1 }, (_, i) => i);
  for (let i = 1; i <= first.length; i++) {
    const current = [i];
    for (let j = 1; j <= second.length; j++)
      current[j] = Math.min(current[j - 1] + 1, previous[j] + 1,
        previous[j - 1] + (first[i - 1] === second[j - 1] ? 0 : 1));
    previous = current;
  }
  return previous[second.length] / length <= 0.2;
};
export const distanceMeters = (a, b) => {
  const radians = value => value * Math.PI / 180;
  const lat = radians(b.latitude - a.latitude);
  const lng = radians(b.longitude - a.longitude);
  const h = Math.sin(lat / 2) ** 2 + Math.cos(radians(a.latitude)) *
    Math.cos(radians(b.latitude)) * Math.sin(lng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
};
export const findLikelyPlaces = async (clean, excludeId) => {
  const query = { latitude: { $gte: clean.latitude - 0.001, $lte: clean.latitude + 0.001 },
    longitude: { $type: "number" } };
  if (excludeId) query._id = { $ne: checkId(excludeId) };
  const records = await (await places()).find(query).toArray();
  const matches = [];
  for (const place of records) {
    const distance = distanceMeters(clean, place);
    if (distance <= 100 && similarNames(clean.name, place.name)) {
      matches.push({ ...serialize(place), distanceMeters: distance });
    }
  }
  matches.sort((a, b) => a.distanceMeters - b.distanceMeters);
  return matches.map(place => ({
    ...place,
    distanceMeters: Math.round(place.distanceMeters),
  }));
};
const rejectLikelyDuplicate = async (clean, excludeId) => {
  const matches = await findLikelyPlaces(clean, excludeId);
  if (matches.length) {
    const error = new AppError("A similar place already exists within 100 meters. Open the matching listing below.", 409);
    error.matches = matches;
    throw error;
  }
};

export const createPlace = async (ownerId, input) => {
  await getUserById(ownerId);
  ownerId = checkId(ownerId);
  const place = {
    ...validatePlace(input),
    ownerId,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  await rejectLikelyDuplicate(place);
  try {
    place._id = (await (await places()).insertOne(place)).insertedId;
  } catch (error) {
    if (error.code === 11000)
      throw new AppError("This place already has a listing.", 409);
    throw error;
  }
  return serialize(place);
};
export const getPlace = async (id) => {
  const place = await (await places()).findOne({ _id: checkId(id) });
  if (!place) throw new AppError("That study spot could not be found.", 404);
  return serialize(place);
};
export const updatePlace = async (id, ownerId, input) => {
  const place = await getPlace(id);
  const owner = checkId(ownerId);
  if (place.ownerId !== owner.toString())
    throw new AppError("You can only edit places you contributed.", 403);
  const clean = validatePlace(input);
  await rejectLikelyDuplicate(clean, id);
  try {
    const updated = await (
      await places()
    ).findOneAndUpdate(
      { _id: checkId(id), ownerId: owner },
      { $set: { ...clean, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
    if (!updated)
      throw new AppError("That study spot could not be found.", 404);
    return serialize(updated);
  } catch (error) {
    if (error.code === 11000)
      throw new AppError("This place already has a listing.", 409);
    throw error;
  }
};

export const summarizeReviews = (records) => {
  if (!Array.isArray(records) || records.some(review => !review || dimensions.some(dimension =>
    !Number.isInteger(review[dimension]) || review[dimension] < 1 || review[dimension] > 5)))
    throw new AppError("Stored review ratings are invalid.", 500);
  const summary = {
    count: records.length,
    quietness: null,
    wifi: null,
    outlets: null,
    seating: null,
  };
  if (records.length === 0) return summary;
  for (const dimension of dimensions) {
    let total = 0;
    for (const review of records) total += review[dimension];
    summary[dimension] = Math.round((total / records.length) * 10) / 10;
  }
  return summary;
};

export const getSummary = async (id) => {
  await getPlace(id);
  const records = await (await reviews())
    .find({ placeId: checkId(id) })
    .toArray();
  return summarizeReviews(records);
};

export const listMappedPlaces = async () => {
  const records = await (await places())
    .find({ latitude: { $gte: -90, $lte: 90 }, longitude: { $gte: -180, $lte: 180 } })
    .sort({ name: 1 })
    .toArray();
  const allReviews = await (await reviews()).find({ placeId: { $in: records.map(p => p._id) } }).toArray();
  return records.map(place => ({ ...serialize(place), summary: summarizeReviews(
    allReviews.filter(review => review.placeId.equals(place._id))) }));
};

export const listPlaces = async (input = {}, favoriteUserId) => {
  const filters = validateFilters(input, Boolean(favoriteUserId));
  const saveOrder = new Map();
  const match = {};
  const words = searchWords(filters.search);
  if (filters.category) match.category = filters.category;
  if (favoriteUserId) {
    const saved = await (await favorites())
      .find({ userId: checkId(favoriteUserId) }, { projection: { placeId: 1 } })
      .sort({ createdAt: -1, _id: -1 })
      .toArray();
    saved.forEach((row, index) => saveOrder.set(row.placeId.toString(), index));
    match._id = { $in: saved.map((record) => record.placeId) };
  }
  let results = await (await places()).find(match).toArray();
  if (words.length)
    results = results.filter((place) => {
      const text = foldText(`${place.name} ${place.city}`);
      return words.every((word) => text.includes(word));
    });
  const placeReviews = await (await reviews())
    .find({ placeId: { $in: results.map((place) => place._id) } })
    .toArray();
  const grouped = {};
  for (const review of placeReviews) {
    const key = review.placeId.toString();
    if (!grouped[key]) grouped[key] = [];
    grouped[key].push(review);
  }
  results = results.map((place) => ({
    ...serialize(place),
    summary: summarizeReviews(grouped[place._id.toString()] || []),
  }));
  results = results.filter((place) =>
    dimensions.every(
      (key) =>
        filters[key] === 0 ||
        (place.summary.count > 0 && place.summary[key] >= filters[key]),
    ),
  );
  results.sort((a, b) => {
    if (filters.sort === "saved") return saveOrder.get(a._id) - saveOrder.get(b._id);
    if (filters.sort !== "name") {
      const difference =
        (b.summary[filters.sort] || 0) - (a.summary[filters.sort] || 0);
      if (difference !== 0) return difference;
    }
    return (
      a.name.toLowerCase().localeCompare(b.name.toLowerCase()) ||
      a._id.localeCompare(b._id)
    );
  });
  const total = results.length;
  const start = (filters.page - 1) * 12;
  return { places: results.slice(start, start + 12), total, filters };
};
