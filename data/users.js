import bcrypt from "bcrypt";
import { users } from "../config/mongoCollections.js";
import {
  checkString,
  checkEmail,
  checkPassword,
  checkId,
  AppError,
} from "../helpers.js";

const publicUser = (user) => ({
  _id: user._id.toString(),
  name: user.name,
  email: user.email,
});
export const getUserById = async (id) => {
  const user = await (await users()).findOne({ _id: checkId(id) },
    { projection: { name: 1, email: 1 } });
  if (!user) throw new AppError("That account could not be found.", 404);
  return publicUser(user);
};
export const register = async (name, email, password) => {
  name = checkString(name, "Display name", 2, 50);
  email = checkEmail(email);
  password = checkPassword(password);
  const user = {
    name,
    email,
    passwordHash: await bcrypt.hash(password, 12),
    createdAt: new Date(),
  };
  try {
    user._id = (await (await users()).insertOne(user)).insertedId;
  } catch (error) {
    if (error.code === 11000)
      throw new AppError("An account with that email already exists.", 409);
    throw error;
  }
  return publicUser(user);
};
export const login = async (email, password) => {
  email = checkEmail(email);
  if (typeof password !== "string" || !password || Buffer.byteLength(password, "utf8") > 72)
    throw new AppError("Email or password is incorrect.", 401);
  const user = await (await users()).findOne({ email });
  const hash =
    user?.passwordHash ||
    "$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW";
  const matches = await bcrypt.compare(password, hash);
  if (!user || !matches || /\s/.test(password))
    throw new AppError("Email or password is incorrect.", 401);
  return publicUser(user);
};
