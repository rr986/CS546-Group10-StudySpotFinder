import { dbConnection } from "./mongoConnection.js";
const getCollectionFn = (collection) => {
  return async () => {
    const db = await dbConnection();
    return db.collection(collection);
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
  const accounts = await users();
  if (await accounts.findOne({ usernameLower: { $exists: false } }, { projection: { _id: 1 } }))
    throw new Error("Legacy accounts found. Migrate email accounts to usernames or choose a fresh DB_NAME.");
  await accounts.createIndex({ usernameLower: 1 }, { unique: true });
  if (await accounts.indexExists("email_1")) await accounts.dropIndex("email_1");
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
  // Older notes may already have duplicates. Keep them when the app starts.
  await (await listingFlags()).createIndex(
    { placeId: 1, userId: 1, note: 1 },
    { unique: true, partialFilterExpression: { status: "open", reportedListing: { $exists: true } } },
  );
};
