import { listingFlags } from "../config/mongoCollections.js";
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
export const resolveListingFlag = async (id, ownerId) => {
  const record = await (await listingFlags()).findOne({ _id: checkId(id) });
  if (!record) throw new AppError("That listing flag could not be found.", 404);
  const place = await getPlace(record.placeId.toString());
  if (place.ownerId !== checkId(ownerId).toString())
    throw new AppError("Only the contributor can resolve listing flags.", 403);
  const result = await (await listingFlags()).updateOne({ _id: record._id, status: "open" },
    { $set: { status: "resolved", resolvedAt: new Date() } });
  if (!result.modifiedCount) throw new AppError("This flag is already resolved.", 409);
  return { resolved: true, placeId: place._id };
};
