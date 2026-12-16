import { ObjectId } from "mongodb";

export class AppError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}
export const categories = ["library", "cafe", "campus", "coworking"];
export const dimensions = ["quietness", "wifi", "outlets", "seating"];

export const isValidString = (value, min, max, name) => {
  if (typeof value !== "string") throw new AppError(`${name} must be text.`);
  if (/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/.test(value))
    throw new AppError(`${name} contains an invalid control character.`);
  value = value.trim();
  if (value.length < min || value.length > max) {
    throw new AppError(`${name} must contain ${min}–${max} characters.`);
  }
  return value;
};
export const checkString = (value, name, min = 1, max = 200) =>
  isValidString(value, min, max, name);
export const checkId = (value) => {
  value = checkString(value, "ID", 24, 24);
  if (!/^[a-f\d]{24}$/i.test(value)) throw new AppError("Invalid record ID.");
  return ObjectId.createFromHexString(value);
};
export const checkNumber = (value, name, min, max, integer = true) => {
  if (typeof value === "string") {
    value = value.trim();
    if (!value || !/^-?\d+(\.\d+)?$/.test(value))
      throw new AppError(`${name} must be a number.`);
    value = Number(value);
  }
  if (
    !Number.isFinite(value) ||
    (integer && !Number.isInteger(value)) ||
    value < min ||
    value > max
  ) {
    throw new AppError(
      `${name} must be ${integer ? "a whole number " : ""}between ${min} and ${max}.`,
    );
  }
  return value;
};
export const checkUsername = (value) => {
  const username = checkString(value, "Username", 2, 50);
  if (/[\r\n\t]/.test(username))
    throw new AppError("Username must be a single line without tabs.");
  return username;
};
export const checkLoginPassword = (password) => {
  if (typeof password !== "string" || !password || /\s/.test(password) ||
      Buffer.byteLength(password, "utf8") > 72)
    throw new AppError("Username or password is incorrect.", 401);
  return password;
};
export const checkPassword = (value) => {
  if (typeof value !== "string" || value.length < 10 || value.length > 72)
    throw new AppError("Password must contain 10–72 characters.");
  if (/\s/.test(value)) throw new AppError("Password cannot contain whitespace.");
  if (Buffer.byteLength(value, "utf8") > 72)
    throw new AppError("Password must be at most 72 UTF-8 bytes.");
  if (!/[A-Z]/.test(value) || !/\d/.test(value) || !/[!@#$%^&*]/.test(value))
    throw new AppError(
      "Password needs an uppercase letter, number, and symbol (!@#$%^&*).",
    );
  return value;
};
export const validatePlace = (input) => {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new AppError("Place details are required.");
  const name = checkString(input.name, "Place name", 3, 80);
  const address = checkString(input.address, "Street address", 3, 120);
  const city = checkString(input.city, "City", 2, 60);
  const category = checkString(input.category, "Category").toLowerCase();
  if (!categories.includes(category))
    throw new AppError("Choose a valid place category.");
  const description = checkString(input.description, "Description", 10, 1000);
  if (input.latitude === undefined || input.longitude === undefined ||
      input.latitude === "" || input.longitude === "")
    throw new AppError("Select a location on the map or enter both latitude and longitude.");
  const latitude = checkNumber(input.latitude, "Latitude", -90, 90, false);
  const longitude = checkNumber(input.longitude, "Longitude", -180, 180, false);
  const listingKey = [name, address, city]
    .map((value) => value.toLowerCase())
    .join("\u0000");
  return { name, address, city, category, description, latitude, longitude, listingKey };
};
export const validateReview = (input) => {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new AppError("Review details are required.");
  const clean = { comment: checkString(input.comment, "Review", 10, 1000) };
  for (const dimension of dimensions)
    clean[dimension] = checkNumber(input[dimension], dimension, 1, 5);
  return clean;
};
export const validateFilters = (input, favoritesOnly = false) => {
  const search =
    input.search === undefined
      ? ""
      : checkString(input.search, "Search", 0, 100);
  const category =
    input.category === undefined
      ? ""
      : checkString(input.category, "Category", 0, 20).toLowerCase();
  if (category && !categories.includes(category))
    throw new AppError("Unknown category filter.");
  const defaultSort = favoritesOnly ? "saved" : "name";
  const sort =
    input.sort === undefined
      ? defaultSort
      : checkString(input.sort, "Sort", 1, 20).toLowerCase();
  if (!["name", ...dimensions, ...(favoritesOnly ? ["saved"] : [])].includes(sort))
    throw new AppError("Unknown sort option.");
  const filters = { search, category, sort };
  for (const dimension of dimensions) {
    const value = input[dimension];
    filters[dimension] =
      value === undefined || value === ""
        ? 0
        : checkNumber(value, dimension, 0, 5, false);
  }
  filters.page =
    input.page === undefined ? 1 : checkNumber(input.page, "Page", 1, 100000);
  return filters;
};
export const foldText = (value) =>
  String(value).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export const searchWords = (value) =>
  foldText(value).split(/\s+/).filter(Boolean);
export const escapeRegex = (value) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const serialize = (record) => {
  if (!record) return record;
  const result = { ...record, _id: record._id.toString() };
  for (const field of ["ownerId", "userId", "placeId", "organizerId"])
    if (result[field]) result[field] = result[field].toString();
  if (result.attendeeIds) result.attendeeIds = result.attendeeIds.map(id => id.toString());
  return result;
};
export const safeFormValues = (input, fields) =>
  Object.fromEntries(
    fields.map((field) => [
      field,
      typeof input[field] === "string" ? input[field] : "",
    ]),
  );

export const crowdLevels = ["plenty", "some", "busy"];
export const crowdLabels = { plenty: "Plenty of seating", some: "Some seating", busy: "Busy" };
export const CROWD_REPORT_MINUTES = 90;

const easternFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York", year: "numeric", month: "2-digit",
  day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});
export const easternDateTime = (value) => {
  const date = new Date(value);
  if (value === null || !Number.isFinite(date.getTime()))
    throw new AppError("Enter a valid date and time.");
  const parts = easternFormatter.formatToParts(date);
  const get = name => parts.find(part => part.type === name).value;
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
};
export const parseSessionDate = (value, name) => {
  value = checkString(value, name, 16, 40);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    const calendar = new Date(value + ":00Z");
    if (!Number.isFinite(calendar.getTime()) || calendar.toISOString().slice(0, 16) !== value)
      throw new AppError(`${name} must be a valid calendar date and time.`);
    const candidates = ["-04:00", "-05:00"].map(offset => new Date(value + offset))
      .filter(date => Number.isFinite(date.getTime()) && easternDateTime(date) === value);
    if (candidates.length !== 1)
      throw new AppError(`${name} is invalid or ambiguous because of daylight-saving time. Choose another time.`);
    return candidates[0];
  }
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(value))
    throw new AppError(`${name} must be a valid date and time.`);
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 19) !== value.slice(0, 19))
    throw new AppError(`${name} must be a valid date and time.`);
  return date;
};
export const validateSession = input => {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw new AppError("Session details are required.");
  const subject = checkString(input.subject, "Course or subject", 2, 100);
  const description = checkString(input.description, "Session description", 10, 1000);
  const startsAt = parseSessionDate(input.startsAt, "Start time");
  const endsAt = parseSessionDate(input.endsAt, "End time");
  if (startsAt.getTime() <= Date.now()) throw new AppError("Sessions must start in the future.");
  if (endsAt <= startsAt) throw new AppError("End time must be after start time.");
  return { subject, description, startsAt, endsAt };
};
