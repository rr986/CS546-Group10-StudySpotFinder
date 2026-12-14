import { listingFlags, places } from "../config/mongoCollections.js";
import { checkId, checkString, serialize, AppError } from "../helpers.js";
import { getPlace } from "./places.js";
import { getUserById } from "./users.js";

export const createListingFlag = async (placeId, userId, note) => {
  note = checkString(note, "Correction note", 5, 500);
  const place = await getPlace(placeId);
  await getUserById(userId);
  const openNote = { placeId: checkId(placeId), userId: checkId(userId), note, status: "open" };
  const reportedListing = { name: place.name, address: place.address, city: place.city };
  const createdAt = new Date();
  const duplicate = new AppError("You already sent this correction note. It is still open.", 409);
  const collection = await listingFlags();
  try {
    const result = await collection.updateOne(
      openNote,
      { $setOnInsert: { reportedListing, createdAt } },
      { upsert: true },
    );
    if (!result.upsertedId) throw duplicate;
    return serialize({ _id: result.upsertedId, ...openNote, reportedListing, createdAt });
  } catch (error) {
    if (error.code === 11000) throw duplicate;
    throw error;
  }
};
export const listListingFlags = async (placeId, ownerId) => {
  const place = await getPlace(placeId);
  if (place.ownerId !== checkId(ownerId).toString())
    throw new AppError("Only the contributor can view listing flags.", 403);
  return (await (await listingFlags()).find({ placeId: checkId(placeId), status: "open" })
    .sort({ createdAt: -1 }).toArray()).map(serialize);
};

export const getMyListings = async (ownerId) => {
  const spots = await (await places()).find(
    { ownerId: checkId(ownerId) },
    { projection: { name: 1, address: 1, city: 1 } },
  ).sort({ name: 1, _id: 1 }).toArray();
  const listings = spots.map(place => ({ ...serialize(place), open: [], resolved: [] }));
  if (!listings.length) return listings;

  const byId = new Map(listings.map(place => [place._id, place]));
  const notes = await (await listingFlags()).find(
    { placeId: { $in: spots.map(place => place._id) }, status: { $in: ["open", "resolved"] } },
    { projection: { placeId: 1, note: 1, status: 1, createdAt: 1, resolvedAt: 1, reportedListing: 1 } },
  ).sort({ resolvedAt: -1, createdAt: -1, _id: -1 }).toArray();
  for (const note of notes) {
    const place = byId.get(note.placeId.toString());
    place[note.status].push(serialize(note));
  }
  return listings;
};

const getOwnedFlag = async (id, ownerId) => {
  const record = await (await listingFlags()).findOne({ _id: checkId(id) });
  if (!record) throw new AppError("That listing flag could not be found.", 404);
  const place = await getPlace(record.placeId.toString());
  if (place.ownerId !== checkId(ownerId).toString())
    throw new AppError("Only the contributor can manage listing flags.", 403);
  return record;
};
export const resolveListingFlag = async (id, ownerId) => {
  const record = await getOwnedFlag(id, ownerId);
  const result = await (await listingFlags()).updateOne({ _id: record._id, status: "open" },
    { $set: { status: "resolved", resolvedAt: new Date() } });
  if (!result.modifiedCount) throw new AppError("This flag is already resolved.", 409);
  return { resolved: true, placeId: record.placeId.toString() };
};
export const reopenListingFlag = async (id, ownerId) => {
  const record = await getOwnedFlag(id, ownerId);
  if (record.status !== "resolved") throw new AppError("This note is already open.", 409);
  const collection = await listingFlags();
  const { placeId, userId, note } = record;
  const duplicate = new AppError("An identical note from this person is already open.", 409);
  if (await collection.findOne({ placeId, userId, note, status: "open" })) throw duplicate;
  try {
    // Older notes have no snapshot. Include them in the open-note index without inventing an address.
    const result = await collection.updateOne(
      { _id: record._id, status: "resolved" },
      { $set: { status: "open", reportedListing: record.reportedListing ?? null }, $unset: { resolvedAt: "" } },
    );
    if (!result.modifiedCount) throw new AppError("This note is already open.", 409);
    return { reopened: true, placeId: placeId.toString() };
  } catch (error) {
    if (error.code === 11000) throw duplicate;
    throw error;
  }
};
