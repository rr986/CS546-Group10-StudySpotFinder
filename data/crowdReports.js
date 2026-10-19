import { crowdReports } from "../config/mongoCollections.js";
import { checkId, checkString, crowdLevels, CROWD_REPORT_MINUTES, serialize, AppError } from "../helpers.js";
import { getPlace } from "./places.js";
import { getUserById } from "./users.js";

export const createCrowdReport = async (placeId, userId, level) => {
  level = checkString(level, "Crowd level", 1, 20).toLowerCase();
  if (!crowdLevels.includes(level)) throw new AppError("Choose a valid crowd level.");
  await getPlace(placeId);
  await getUserById(userId);
  const record = { placeId: checkId(placeId), userId: checkId(userId), level, createdAt: new Date() };
  record._id = (await (await crowdReports()).insertOne(record)).insertedId;
  return serialize(record);
};
export const getCurrentCrowdReport = async placeId => {
  await getPlace(placeId);
  const now = new Date();
  const cutoff = new Date(now.getTime() - CROWD_REPORT_MINUTES * 60 * 1000);
  // No TTL index: expired reports remain available as history.
  const record = await (await crowdReports()).findOne({ placeId: checkId(placeId),
    createdAt: { $gt: cutoff, $lte: now } }, { sort: { createdAt: -1, _id: -1 } });
  if (!record) return null;
  return { ...serialize(record), ageMinutes: Math.floor((now - record.createdAt) / 60000),
    expiresAt: new Date(record.createdAt.getTime() + CROWD_REPORT_MINUTES * 60000) };
};
