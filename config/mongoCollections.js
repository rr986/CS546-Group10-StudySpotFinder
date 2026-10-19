import { dbConnection } from "./mongoConnection.js";
// Reused from the scheduler/lecture code: one reference per collection.
const getCollectionFn = (collection) => {
  let _col;
  return async () => {
    if (!_col) {
      const db = await dbConnection();
      _col = db.collection(collection);
    }
    return _col;
  };
};
export const users = getCollectionFn("users");
export const places = getCollectionFn("places");
export const reviews = getCollectionFn("reviews");
export const favorites = getCollectionFn("favorites");
export const studySessions = getCollectionFn("studySessions");
export const crowdReports = getCollectionFn("crowdReports");
export const listingFlags = getCollectionFn("listingFlags");

export const ensureIndexes = async () => {
  await (await users()).createIndex({ email: 1 }, { unique: true });
  await (await places()).createIndex({ listingKey: 1 }, { unique: true });
  await (
    await reviews()
  ).createIndex({ placeId: 1, userId: 1 }, { unique: true });
  await (
    await favorites()
  ).createIndex({ userId: 1, placeId: 1 }, { unique: true });
  await (await favorites()).createIndex({ placeId: 1 });
  await (await places()).createIndex({ latitude: 1, longitude: 1 });
  await (await studySessions()).createIndex({ placeId: 1, status: 1, startsAt: 1 });
  await (await crowdReports()).createIndex({ placeId: 1, createdAt: -1, _id: -1 });
  await (await listingFlags()).createIndex({ placeId: 1, status: 1, createdAt: -1 });
};
