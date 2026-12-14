import { favorites } from "../config/mongoCollections.js";
import { checkId, AppError } from "../helpers.js";
import { getPlace } from "./places.js";
import { getUserById } from "./users.js";

export const favoriteIds = async (userId) => {
  const rows = await (await favorites())
    .find({ userId: checkId(userId) }, { projection: { placeId: 1 } })
    .sort({ createdAt: -1, _id: -1 })
    .toArray();
  return rows.map((row) => row.placeId.toString());
};
export const setFavorite = async (userId, placeId, saved) => {
  if (typeof saved !== "boolean")
    throw new AppError("Saved must be true or false.");
  await getPlace(placeId);
  await getUserById(userId);
  const pair = { userId: checkId(userId), placeId: checkId(placeId) };
  const collection = await favorites();
  if (saved) {
    try {
      await collection.updateOne(
        pair,
        { $setOnInsert: { ...pair, createdAt: new Date() } },
        { upsert: true },
      );
    } catch (error) {
      if (error.code !== 11000 || !(await collection.findOne(pair, { projection: { _id: 1 } })))
        throw error;
    }
  } else await collection.deleteOne(pair);
  return { saved };
};
