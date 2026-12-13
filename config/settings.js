const serverUrl = (process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/").trim();
const database = (process.env.DB_NAME || "study_spot_finder").trim();
if (!/^mongodb(?:\+srv)?:\/\/\S+$/.test(serverUrl))
  throw new Error("MONGODB_URI must be a MongoDB connection string.");
if (!database || /[\s/\\.\"$*<>:|?\0]/.test(database) || Buffer.byteLength(database) > 63)
  throw new Error("DB_NAME must be a valid database name of at most 63 bytes.");
export const mongoConfig = {
  serverUrl,
  database,
};
