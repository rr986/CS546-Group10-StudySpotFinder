import { reviews, users } from "../config/mongoCollections.js";
import { checkId, validateReview, serialize, AppError } from "../helpers.js";
import { getPlace } from "./places.js";
import { getUserById } from "./users.js";

export const listReviews = async (placeId) => {
  await getPlace(placeId);
  const records = await (
    await reviews()
  )
    .find({ placeId: checkId(placeId) })
    .sort({ updatedAt: -1, _id: -1 })
    .toArray();
  const authors = await (await users())
    .find(
      { _id: { $in: records.map((record) => record.userId) } },
      { projection: { username: 1 } },
    )
    .toArray();
  for (const record of records) {
    record.authorName =
      authors.find((author) => author._id.equals(record.userId))?.username ||
      "Former member";
  }
  return records.map(serialize);
};
export const createReview = async (placeId, userId, input) => {
  const clean = validateReview(input);
  await getPlace(placeId);
  await getUserById(userId);
  const record = {
    ...clean,
    placeId: checkId(placeId),
    userId: checkId(userId),
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  try {
    record._id = (await (await reviews()).insertOne(record)).insertedId;
  } catch (error) {
    if (error.code === 11000)
      throw new AppError(
        "You already reviewed this place. Edit your existing review instead.",
        409,
      );
    throw error;
  }
  return serialize(record);
};
export const updateReview = async (id, userId, input) => {
  const clean = validateReview(input);
  const collection = await reviews();
  const record = await collection.findOne({ _id: checkId(id) });
  if (!record) throw new AppError("That review could not be found.", 404);
  if (!record.userId.equals(checkId(userId)))
    throw new AppError("You can only edit your own review.", 403);
  const updated = await collection.findOneAndUpdate(
    { _id: record._id, userId: record.userId },
    { $set: { ...clean, updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (!updated) throw new AppError("That review could not be found.", 404);
  return serialize(updated);
};
export const deleteReview = async (id, userId) => {
  const collection = await reviews();
  const record = await collection.findOne({ _id: checkId(id) });
  if (!record) throw new AppError("That review could not be found.", 404);
  if (!record.userId.equals(checkId(userId)))
    throw new AppError("You can only delete your own review.", 403);
  const result = await collection.deleteOne({
    _id: record._id,
    userId: record.userId,
  });
  if (result.deletedCount !== 1)
    throw new AppError("That review could not be found.", 404);
  return { deleted: true, placeId: record.placeId.toString() };
};
