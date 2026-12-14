import bcrypt from "bcrypt";
import { users } from "../config/mongoCollections.js";
import {
  checkUsername,
  checkPassword,
  checkLoginPassword,
  checkId,
  AppError,
} from "../helpers.js";

const publicUser = (user) => ({
  _id: user._id.toString(),
  username: user.username,
});
export const getUserById = async (id) => {
  const user = await (await users()).findOne({ _id: checkId(id) },
    { projection: { username: 1 } });
  if (!user) throw new AppError("That account could not be found.", 404);
  return publicUser(user);
};
export const register = async (username, password) => {
  username = checkUsername(username);
  password = checkPassword(password);
  const user = {
    username,
    usernameLower: username.toLowerCase(),
    hashedPassword: await bcrypt.hash(password, 12),
    createdAt: new Date(),
  };
  try {
    user._id = (await (await users()).insertOne(user)).insertedId;
  } catch (error) {
    if (error.code === 11000)
      throw new AppError("An account with that username already exists.", 409);
    throw error;
  }
  return publicUser(user);
};
export const login = async (username, password) => {
  const usernameLower = checkUsername(username).toLowerCase();
  checkLoginPassword(password);
  const user = await (await users()).findOne({ usernameLower });
  const hash =
    user?.hashedPassword ||
    "$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW";
  const matches = await bcrypt.compare(password, hash);
  if (!user || !matches)
    throw new AppError("Username or password is incorrect.", 401);
  return publicUser(user);
};
