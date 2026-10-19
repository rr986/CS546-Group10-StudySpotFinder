import { studySessions, users } from "../config/mongoCollections.js";
import { checkId, validateSession, serialize, AppError } from "../helpers.js";
import { getPlace } from "./places.js";
import { getUserById } from "./users.js";

export const createSession = async (placeId, organizerId, input) => {
  const clean = validateSession(input);
  await getPlace(placeId);
  await getUserById(organizerId);
  const organizer = checkId(organizerId);
  const record = { ...clean, placeId: checkId(placeId), organizerId: organizer,
    attendeeIds: [organizer], status: "scheduled", createdAt: new Date(), updatedAt: new Date() };
  record._id = (await (await studySessions()).insertOne(record)).insertedId;
  return serialize(record);
};
export const getSession = async id => {
  const record = await (await studySessions()).findOne({ _id: checkId(id) });
  if (!record) throw new AppError("That study session could not be found.", 404);
  const ids = [record.organizerId, ...record.attendeeIds];
  const members = await (await users()).find({ _id: { $in: ids } }, { projection: { name: 1 } }).toArray();
  const attendees = record.attendeeIds.map(id => ({ _id: id.toString(),
    name: members.find(member => member._id.equals(id))?.name || "Former member" }));
  return { ...serialize(record), attendees,
    organizerName: members.find(member => member._id.equals(record.organizerId))?.name || "Former member" };
};
export const listUpcomingSessions = async placeId => {
  await getPlace(placeId);
  const records = await (await studySessions()).find({ placeId: checkId(placeId),
    status: "scheduled", startsAt: { $gt: new Date() } }).sort({ startsAt: 1, _id: 1 }).toArray();
  return records.map(serialize);
};
export const updateSession = async (id, organizerId, input) => {
  const record = await getSession(id);
  const organizer = checkId(organizerId);
  if (record.organizerId !== organizer.toString())
    throw new AppError("Only the organizer can edit this session.", 403);
  if (record.status !== "scheduled" || new Date(record.startsAt) <= new Date())
    throw new AppError("Canceled or started sessions cannot be edited.", 409);
  const clean = validateSession(input);
  const updated = await (await studySessions()).findOneAndUpdate({ _id: checkId(id),
    organizerId: organizer, status: "scheduled", startsAt: { $gt: new Date() } },
    { $set: { ...clean, updatedAt: new Date() } }, { returnDocument: "after" });
  if (!updated) throw new AppError("The session changed. Reload and try again.", 409);
  return serialize(updated);
};
export const cancelSession = async (id, organizerId) => {
  const record = await getSession(id);
  const organizer = checkId(organizerId);
  if (record.organizerId !== organizer.toString())
    throw new AppError("Only the organizer can cancel this session.", 403);
  const updated = await (await studySessions()).findOneAndUpdate({ _id: checkId(id),
    organizerId: organizer, status: "scheduled" },
    { $set: { status: "canceled", updatedAt: new Date() } }, { returnDocument: "after" });
  if (!updated) throw new AppError("This session is already canceled.", 409);
  return serialize(updated);
};
export const joinSession = async (id, userId) => {
  await getUserById(userId);
  const record = await getSession(id);
  if (record.status !== "scheduled" || new Date(record.startsAt) <= new Date())
    throw new AppError("This session is canceled or has already started.", 409);
  const user = checkId(userId);
  // The membership condition and update are atomic, including simultaneous joins.
  const result = await (await studySessions()).updateOne({ _id: checkId(id),
    status: "scheduled", startsAt: { $gt: new Date() }, attendeeIds: { $ne: user } },
    { $addToSet: { attendeeIds: user }, $set: { updatedAt: new Date() } });
  if (!result.modifiedCount) throw new AppError("You already joined this session, or it is no longer open.", 409);
  return getSession(id);
};
export const leaveSession = async (id, userId) => {
  const record = await getSession(id);
  const user = checkId(userId);
  if (record.organizerId === user.toString())
    throw new AppError("The organizer must cancel the session instead of leaving it.", 409);
  const result = await (await studySessions()).updateOne({ _id: checkId(id), attendeeIds: user },
    { $pull: { attendeeIds: user }, $set: { updatedAt: new Date() } });
  if (!result.modifiedCount) throw new AppError("You are not attending this session.", 409);
  return getSession(id);
};
