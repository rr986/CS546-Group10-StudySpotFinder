// Adapted from the scheduler's config/settings.js.
export const mongoConfig = {
  serverUrl: process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/",
  database: process.env.DB_NAME || "study_spot_finder",
};
