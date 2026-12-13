import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import {
  ensureIndexes,
  users,
  places,
  reviews,
  favorites,
  studySessions, crowdReports, listingFlags,
} from "./config/mongoCollections.js";
import { closeConnection } from "./config/mongoConnection.js";
import { register } from "./data/users.js";
import { createPlace } from "./data/places.js";
import { createReview } from "./data/reviews.js";
import { setFavorite } from "./data/favorites.js";
import { createSession } from "./data/sessions.js";
import { createCrowdReport } from "./data/crowdReports.js";
import { createListingFlag } from "./data/listingFlags.js";
import { validatePlace, checkPassword } from "./helpers.js";

export const seedDemo = async () => {
  if (process.env.NODE_ENV === "production")
    throw new Error("Demo seeding is disabled in production.");
  const password = checkPassword("StudySpot!2026");
  for (const getCollection of [users, places, reviews, favorites, studySessions, crowdReports, listingFlags]) {
    if (await (await getCollection()).findOne({}, { projection: { _id: 1 } })) {
      console.log(
        "Seed skipped: database already contains data. No records were changed.",
      );
      return { seeded: false };
    }
  }
  const samplePlaces = [
    {
      name: "Samuel C. Williams Library",
      latitude: 40.74416,
      longitude: -74.02492,
      address: "1 Castle Point Terrace",
      city: "Hoboken",
      category: "library",
      description:
        "Stevens library with individual study spaces, collaboration areas, and reservable study rooms. Check current hours and room availability before visiting.",
    },
    {
      name: "Gateway Cafe",
      latitude: 40.74338,
      longitude: -74.02762,
      address: "Gateway Academic Center North, 1 Castle Point Terrace",
      city: "Hoboken",
      category: "cafe",
      description:
        "First-floor cafe in Gateway Academic Center North. Stevens lists coffee and grab-and-go food here; check opening hours before planning a visit.",
    },
    {
      name: "Gateway North Hovey Stairs",
      latitude: 40.74342,
      longitude: -74.02758,
      address: "Gateway Academic Center North, 1 Castle Point Terrace",
      city: "Hoboken",
      category: "campus",
      description:
        "The Rosa and John Hovey stairs are listed among Stevens campus lounge spaces. This is a shared area, so conditions may vary during the day.",
    },
    {
      name: "Gateway South Lobby",
      latitude: 40.74296,
      longitude: -74.0277,
      address: "Gateway Academic Center South, 1 Castle Point Terrace",
      city: "Hoboken",
      category: "campus",
      description:
        "First-floor lobby listed among Stevens lounge spaces. Check whether the space fits your study needs when you arrive.",
    },
    {
      name: "Babbio Center Atrium",
      latitude: 40.74271,
      longitude: -74.02663,
      address: "Lawrence T. Babbio Jr. Center, 1 Castle Point Terrace",
      city: "Hoboken",
      category: "campus",
      description:
        "First-floor atrium in the Babbio Center, listed by Stevens as a campus lounge space. Seating and noise may vary.",
    },
    {
      name: "University Center Commons East",
      latitude: 40.7454,
      longitude: -74.026,
      address: "University Center Complex, 1 Castle Point Terrace",
      city: "Hoboken",
      category: "campus",
      description:
        "The Gina M. Addeo Commons East is a first-floor University Center lounge space. Check current access and event use before visiting.",
    },
  ];
  const notice = "Demo listing: reviews and activity are fictional. Map markers are approximate building locations; addresses identify the campus or building, not a specific entrance.";
  const preparedPlaces = samplePlaces.map(place => validatePlace({ ...place,
    description: `${place.description} ${notice}` }));
  if (new Set(preparedPlaces.map(place => place.listingKey)).size !== preparedPlaces.length)
    throw new Error("Demo places contain duplicate listings.");
  await ensureIndexes();
  const members = [];
  for (const [name, email] of [
    ["Alex Morgan", "alex@example.test"],
    ["Sam Rivera", "sam@example.test"],
    ["Jordan Lee", "jordan@example.test"],
  ]) members.push(await register(name, email, password));
  const created = [];
  for (let i = 0; i < samplePlaces.length; i++)
    created.push(
      await createPlace(members[i % members.length]._id, preparedPlaces[i]),
    );
  const ratings = [
    [5, 4, 4, 5],
    [3, 5, 3, 4],
    [3, 4, 5, 5],
    [4, 4, 3, 3],
    [4, 5, 5, 4],
  ];
  const comments = [
    "Demo review for interface testing. This rating is not from a real visit.",
    "Sample feedback only. Replace with a genuine student review before publishing.",
  ];
  for (let i = 0; i < ratings.length; i++) {
    for (let j = 0; j < 2; j++) {
      const [quietness, wifi, outlets, seating] = ratings[i].map((value) =>
        Math.max(1, value - (j === 1 ? 1 : 0)),
      );
      await createReview(created[i]._id, members[j]._id, {
        quietness,
        wifi,
        outlets,
        seating,
        comment: comments[j],
      });
    }
  }
  await setFavorite(members[0]._id, created[0]._id, true);
  await setFavorite(members[0]._id, created[1]._id, true);
  const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  await createSession(created[0]._id, members[0]._id, {
    subject: "CS 546 practice meetup", description: "Demo session for testing: review routes, validation, and MongoDB queries.",
    startsAt: start.toISOString(), endsAt: end.toISOString(),
  });
  await createCrowdReport(created[0]._id, members[1]._id, "some");
  await createListingFlag(created[0]._id, members[1]._id,
    "The address is for the whole campus. Could you add directions to the library entrance?");
  console.log(
    "Seeded 6 Stevens campus spaces, 3 demo accounts, 10 fictional reviews, 2 favorites, 1 demo session, 1 sample crowd report, and 1 listing flag.",
  );
  console.log("Demo login: alex@example.test / StudySpot!2026");
  console.log("Open Samuel C. Williams Library as Alex to see the sample correction note.");
  console.log(
    "Check current access and hours; demo reviews, sessions, and crowd reports are fictional.",
  );
  return { seeded: true, places: created.length, users: members.length,
    reviews: ratings.length * comments.length };
};

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  seedDemo()
    .catch((error) => {
      console.error(error);
      process.exitCode = 1;
    })
    .finally(closeConnection);
}
