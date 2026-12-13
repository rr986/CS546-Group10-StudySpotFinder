import { MongoClient } from "mongodb";
import { mongoConfig } from "./settings.js";

let _connection;
let _db;
let _connecting;
const dbConnection = async () => {
  if (_db) return _db;
  if (!_connecting) {
    const client = new MongoClient(mongoConfig.serverUrl, {
      serverSelectionTimeoutMS: 5000,
    });
    _connecting = (async () => {
      try {
        await client.connect();
        _connection = client;
        _db = client.db(mongoConfig.database);
        return _db;
      } catch (error) {
        await client.close();
        throw error;
      } finally {
        _connecting = undefined;
      }
    })();
  }
  return _connecting;
};
const closeConnection = async () => {
  if (_connecting) {
    try { await _connecting; } catch { return; }
  }
  const client = _connection;
  _connection = undefined;
  _db = undefined;
  if (client) await client.close();
};
export { dbConnection, closeConnection };
