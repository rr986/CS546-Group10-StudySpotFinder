import { MongoClient } from "mongodb";
import { mongoConfig } from "./settings.js";

// Reused scheduler pattern, with safe shutdown and failed-connect cleanup.
let _connection;
let _db;
const dbConnection = async () => {
  if (!_connection) {
    _connection = new MongoClient(mongoConfig.serverUrl, {
      serverSelectionTimeoutMS: 5000,
    });
    try {
      await _connection.connect();
      _db = _connection.db(mongoConfig.database);
    } catch (error) {
      await _connection.close();
      _connection = undefined;
      throw error;
    }
  }
  return _db;
};
const closeConnection = async () => {
  if (_connection) await _connection.close();
  _connection = undefined;
  _db = undefined;
};
export { dbConnection, closeConnection };
