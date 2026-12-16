import test from "node:test";
import assert from "node:assert/strict";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ObjectId } from "mongodb";

test("Study Spot Finder integration and validation", { timeout: 120000 }, async (t) => {
  const mongo = await MongoMemoryServer.create({
    instance: { args: process.platform === "win32" ? [] : ["--nounixsocket"] },
  });
  t.after(async () => { await mongo.stop(); });
  process.env.MONGODB_URI = mongo.getUri();
  process.env.DB_NAME = "study_spot_finder_test";
  process.env.NODE_ENV = "test";
  process.env.SESSION_SECRET = "test-only-secret-for-disposable-test-database";
  const connection = await import("../config/mongoConnection.js");
  const collections = await import("../config/mongoCollections.js");
  const people = await import("../data/users.js");
  const places = await import("../data/places.js");
  const reviews = await import("../data/reviews.js");
  const favorites = await import("../data/favorites.js");
  const { seedDemo } = await import("../seed.js");
  const { createApp } = await import("../server.js");
  let server;
  try {
    await collections.ensureIndexes();
    await t.test("concurrent connections share a database and collection getters survive reconnect", async () => {
      const databases = await Promise.all(Array.from({ length: 8 }, () => connection.dbConnection()));
      assert.ok(databases.every(database => database === databases[0]));
      await connection.closeConnection();
      const reopened = await Promise.all(Array.from({ length: 8 }, () => connection.dbConnection()));
      assert.ok(reopened.every(database => database === reopened[0]));
      assert.notEqual(reopened[0], databases[0]);
      assert.equal(await (await collections.users()).countDocuments(), 0);
    });
    await t.test(
      "seed creates complete demo data and never deletes on rerun",
      async () => {
        assert.deepEqual(await seedDemo(), { seeded: true, places: 6, users: 3, reviews: 10 });
        assert.equal(await (await collections.places()).countDocuments(), 6);
        assert.equal((await places.listMappedPlaces()).length, 6);
        assert.equal(await (await collections.reviews()).countDocuments(), 10);
        const library = await (await collections.places()).findOne({ name: "Samuel C. Williams Library" });
        const sam = await (await collections.users()).findOne({ usernameLower: "sam rivera" });
        const flags = await collections.listingFlags();
        const flag = await flags.findOne({ placeId: library._id, userId: sam._id, status: "open" });
        assert.ok(flag, "Sam's correction note should be open on the library listing");
        assert.match(library.description, /Map markers are approximate/);
        assert.match(library.description, /not a specific entrance/);
        const before = await flags.findOne({ _id: flag._id });
        assert.deepEqual(await seedDemo(), { seeded: false });
        assert.deepEqual(await flags.findOne({ _id: flag._id }), before);
        process.env.NODE_ENV = "production";
        try { await assert.rejects(seedDemo(), /disabled in production/); }
        finally { process.env.NODE_ENV = "test"; }
        assert.equal(await (await collections.places()).countDocuments(), 6);
        assert.equal(await flags.countDocuments(), 1);
        assert.ok(await flags.findOne({ _id: flag._id }), "Reseeding should preserve the original note");
      },
    );
    const password = "ValidPassword!2026";
    const alice = await people.register(
      "  Alice Chen  ",
      password,
    );
    const bob = await people.register(
      "Bob Singh",
      password,
    );
    const missing = new ObjectId().toString();
    const valid = {
      name: "  A Quiet Spot  ",
      latitude: 40.70,
      longitude: -74.01,
      address: "  100 Testing Road  ",
      city: "  Test City  ",
      category: " LIBRARY ",
      description: "  A quiet room with desks and power.  ",
    };
    let place;
    let firstReview;
    let secondReview;
    await t.test(
      "accounts preserve username casing, protect hashes, and reject duplicate/invalid inputs",
      async () => {
        assert.deepEqual(alice, { _id: alice._id, username: "Alice Chen" });
        const record = await (await collections.users()).findOne({ _id: new ObjectId(alice._id) });
        assert.deepEqual(Object.keys(record).sort(),
          ["_id", "createdAt", "hashedPassword", "username", "usernameLower"]);
        assert.equal(record.usernameLower, "alice chen");
        assert.ok(record.createdAt instanceof Date);
        assert.match(record.hashedPassword, /^\$2[ab]\$/);
        assert.equal(
          (await people.login(" ALICE cHeN ", password))._id,
          alice._id,
        );
        assert.equal(
          (await people.getUserById(alice._id)).hashedPassword,
          undefined,
        );
        await assert.rejects(
          people.register("alice CHEN", password),
          /already exists/,
        );
        await assert.rejects(
          people.register("  ", password),
        );
        await assert.rejects(
          people.register("Other User", "short"),
        );
        await assert.rejects(
          people.login("alice chen", "WrongPassword!2026"),
          /incorrect/,
        );
        await assert.rejects(
          people.register("Other User", "a".repeat(72)),
          /uppercase/,
        );
      },
    );
    await t.test(
      "create validates all place fields and missing/invalid owners before insertion",
      async () => {
        for (const change of [
          { name: " " },
          { name: 4 },
          { address: null },
          { city: "" },
          { category: "park" },
          { category: ["cafe"] },
          { description: "short" },
          { description: "x".repeat(1001) },
        ]) {
          await assert.rejects(
            places.createPlace(alice._id, { ...valid, ...change }),
          );
        }
        await assert.rejects(places.createPlace(missing, valid), /account/);
        await assert.rejects(places.createPlace("bad-id", valid));
        await assert.rejects(places.createPlace(alice._id));
        place = await places.createPlace(alice._id, valid);
        assert.equal(typeof place._id, "string");
        assert.equal(place.name, "A Quiet Spot");
        assert.equal(place.category, "library");
        assert.equal(place.ownerId, alice._id);
        assert.equal(place.latitude, 40.70);
        assert.equal(place.longitude, -74.01);
        await assert.rejects(
          places.createPlace(alice._id, { ...valid, name: "Bad Map Point", latitude: 40.7, longitude: "" }),
          /both latitude and longitude/,
        );
        await assert.rejects(
          places.createPlace(alice._id, { ...valid, name: "Bad Map Point", latitude: 91, longitude: -74 }),
        );
      },
    );
    await t.test(
      "duplicate places and malformed/missing IDs are rejected",
      async () => {
        await assert.rejects(
          places.createPlace(bob._id, { ...valid, name: "a quiet spot" }),
          /already/,
        );
        for (const id of [undefined, null, "", " ", 123, "bad", missing])
          await assert.rejects(places.getPlace(id));
      },
    );
    await t.test(
      "unrated places have null averages and cannot pass a rating filter",
      async () => {
        assert.equal((await places.getSummary(place._id)).count, 0);
        assert.equal((await places.getSummary(place._id)).wifi, null);
        assert.equal(
          (await places.listPlaces({ search: "Test City", wifi: "1" })).total,
          0,
        );
      },
    );
    const reviewInput = {
      quietness: "5",
      wifi: "4",
      outlets: "3",
      seating: "4",
      comment: "  Good quiet room with plenty of desk space.  ",
    };
    await t.test(
      "reviews validate comment, integer ratings, and related records",
      async () => {
        for (const change of [
          { comment: " " },
          { comment: 2 },
          { quietness: 0 },
          { wifi: 6 },
          { outlets: 1.5 },
          { seating: true },
          { wifi: "NaN" },
          { seating: undefined },
        ]) {
          await assert.rejects(
            reviews.createReview(place._id, alice._id, {
              ...reviewInput,
              ...change,
            }),
          );
        }
        await assert.rejects(
          reviews.createReview(missing, alice._id, reviewInput),
        );
        await assert.rejects(
          reviews.createReview(place._id, missing, reviewInput),
        );
        firstReview = await reviews.createReview(
          place._id,
          alice._id,
          reviewInput,
        );
        assert.equal(firstReview.wifi, 4);
        assert.equal(
          firstReview.comment,
          "Good quiet room with plenty of desk space.",
        );
        assert.equal(
          (await reviews.listReviews(place._id))[0].authorName,
          "Alice Chen",
        );
      },
    );
    await t.test(
      "one-review constraint holds for duplicates and concurrent requests",
      async () => {
        await assert.rejects(
          reviews.createReview(place._id, alice._id, reviewInput),
          /already reviewed/,
        );
        const results = await Promise.allSettled([
          reviews.createReview(place._id, bob._id, {
            ...reviewInput,
            quietness: 3,
            wifi: 2,
          }),
          reviews.createReview(place._id, bob._id, {
            ...reviewInput,
            quietness: 3,
            wifi: 2,
          }),
        ]);
        assert.equal(
          results.filter((result) => result.status === "fulfilled").length,
          1,
        );
        secondReview = results.find(
          (result) => result.status === "fulfilled",
        ).value;
      },
    );
    await t.test(
      "summaries reflect create, edit, and delete without stale averages",
      async () => {
        assert.deepEqual(await places.getSummary(place._id), {
          count: 2,
          quietness: 4,
          wifi: 3,
          outlets: 3,
          seating: 4,
        });
        await reviews.updateReview(secondReview._id, bob._id, {
          ...reviewInput,
          wifi: 5,
        });
        assert.equal((await places.getSummary(place._id)).wifi, 4.5);
        await reviews.deleteReview(secondReview._id, bob._id);
        assert.equal((await places.getSummary(place._id)).count, 1);
        assert.equal((await places.getSummary(place._id)).wifi, 4);
      },
    );
    await t.test(
      "summaries round to one decimal so filters and sorting match the screen",
      async () => {
        const scores = (wifi) => ({ quietness: 3, wifi, outlets: 3, seating: 3 });
        const third = places.summarizeReviews([scores(4), scores(4), scores(5)]);
        assert.equal(third.wifi, 4.3);
        assert.equal(third.count, 3);
        const quarter = places.summarizeReviews([
          scores(4), scores(4), scores(4), scores(5),
        ]);
        assert.equal(quarter.wifi, 4.3);
        assert.equal(places.summarizeReviews([]).wifi, null);
        assert.equal(
          (await places.listPlaces({ search: "test city", category: "LIBRARY", sort: "WIFI" })).filters.sort,
          "wifi",
        );
      },
    );
    await t.test(
      "only contributors can edit listings and only authors can edit/delete reviews",
      async () => {
        await assert.rejects(
          places.updatePlace(place._id, bob._id, valid),
          /only edit/,
        );
        await assert.rejects(
          reviews.updateReview(firstReview._id, bob._id, reviewInput),
          /own review/,
        );
        await assert.rejects(
          reviews.deleteReview(firstReview._id, bob._id),
          /own review/,
        );
        await places.updatePlace(place._id, alice._id, {
          ...valid,
          description: "Updated room description with more details.",
        });
        assert.match((await places.getPlace(place._id)).description, /Updated/);
        await assert.rejects(reviews.deleteReview(missing, alice._id));
      },
    );
    await t.test(
      "search, categories, every rating filter, sorting, ties, and empty results work",
      async () => {
        assert.equal(
          (
            await places.listPlaces({
              search: "test city",
              category: "library",
              quietness: "5",
              wifi: "4",
              outlets: "3",
              seating: "4",
            })
          ).total,
          1,
        );
        assert.equal(
          (await places.listPlaces({ search: "test city", wifi: "4.1" })).total,
          0,
        );
        assert.equal((await places.listPlaces({ search: ".*" })).total, 0);
        const other = await places.createPlace(alice._id, {
          ...valid,
          name: "Z Quiet Spot",
          latitude: 41.7,
        });
        await reviews.createReview(other._id, alice._id, reviewInput);
        const sorted = await places.listPlaces({
          search: "test city",
          sort: "wifi",
        });
        assert.deepEqual(
          sorted.places.map((item) => item.name),
          ["A Quiet Spot", "Z Quiet Spot"],
        );
        await assert.rejects(places.listPlaces({ sort: "invalid" }));
        await assert.rejects(places.listPlaces({ category: ["library"] }));
        await assert.rejects(places.listPlaces({ wifi: "six" }));
        await assert.rejects(places.listPlaces({ page: 0 }));
      },
    );
    await t.test(
      "search matches every word in the name or city and ignores accents",
      async () => {
        const names = async (search) =>
          (await places.listPlaces({ search })).places.map((item) => item.name);
        assert.deepEqual(await names("z test"), ["Z Quiet Spot"]);
        assert.deepEqual(await names("  CITY   z  "), ["Z Quiet Spot"]);
        assert.deepEqual(await names("quiet nowhere"), []);
        await places.createPlace(alice._id, {
          ...valid,
          name: "Café Lumière",
          category: "cafe",
          latitude: 42.7,
        });
        assert.deepEqual(await names("cafe lumiere"), ["Café Lumière"]);
        assert.deepEqual(await names("CAFÉ test"), ["Café Lumière"]);
        assert.deepEqual(await names("lumière"), ["Café Lumière"]);
      },
    );
    await t.test(
      "reviews list the most recently edited review first",
      async () => {
        const other = (await places.listPlaces({ search: "Z Quiet Spot" })).places[0];
        const own = (await reviews.listReviews(other._id))[0];
        const bobReview = await reviews.createReview(other._id, bob._id, {
          ...reviewInput,
          comment: "Bob's newer review of this spot.",
        });
        assert.equal((await reviews.listReviews(other._id))[0]._id, bobReview._id);
        await new Promise((resolve) => setTimeout(resolve, 10));
        await reviews.updateReview(own._id, alice._id, { ...reviewInput, wifi: "5" });
        assert.equal((await reviews.listReviews(other._id))[0]._id, own._id);
        await reviews.deleteReview(bobReview._id, bob._id);
      },
    );
    await t.test(
      "favorites are unique, idempotent, persistent, and private to the active user",
      async () => {
        await Promise.all([
          favorites.setFavorite(alice._id, place._id, true),
          favorites.setFavorite(alice._id, place._id, true),
        ]);
        assert.equal((await favorites.favoriteIds(alice._id)).length, 1);
        assert.equal((await favorites.favoriteIds(bob._id)).length, 0);
        assert.equal((await places.listPlaces({}, alice._id)).total, 1);
        const other = (await places.listPlaces({ search: "Z Quiet Spot" })).places[0];
        await favorites.setFavorite(alice._id, other._id, true);
        await favorites.setFavorite(alice._id, place._id, true);
        const rows = await (await collections.favorites()).find({ userId: new ObjectId(alice._id) }).toArray();
        assert.equal(rows.length, 2);
        for (const row of rows) {
          assert.deepEqual(Object.keys(row).sort(), ["_id", "createdAt", "placeId", "userId"]);
          assert.ok(row._id instanceof ObjectId && row.userId instanceof ObjectId);
          assert.ok(row.placeId instanceof ObjectId && row.createdAt instanceof Date);
        }
        const ordered = await places.listPlaces({}, alice._id);
        assert.deepEqual(ordered.places.map(p => p._id), [other._id, place._id]);
        const byName = await places.listPlaces({ sort: "name" }, alice._id);
        assert.deepEqual(byName.places.map(p => p._id), [place._id, other._id]);
        await favorites.setFavorite(alice._id, other._id, false);
        await assert.rejects(
          favorites.setFavorite(alice._id, place._id, "true"),
        );
        await assert.rejects(favorites.setFavorite(alice._id, missing, true));
        await favorites.setFavorite(alice._id, place._id, false);
        await favorites.setFavorite(alice._id, place._id, false);
        assert.equal((await favorites.favoriteIds(alice._id)).length, 0);
      },
    );
    const app = createApp();
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    class Client {
      cookie = "";
      token = "";
      async request(path, options = {}) {
        const response = await fetch(base + path, {
          signal: AbortSignal.timeout(10000),
          redirect: "manual",
          ...options,
          headers: { Cookie: this.cookie, ...options.headers },
        });
        const setCookie = response.headers.getSetCookie()[0];
        if (setCookie) this.cookie = setCookie.split(";")[0];
        const body = await response.text();
        const token = body.match(/name="csrf-token" content="([a-f\d]+)"/);
        if (token) this.token = token[1];
        return { response, status: response.status, body };
      }
      post(path, fields) {
        return this.request(path, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ _csrf: this.token, ...fields }),
        });
      }
      json(path, fields, token = this.token) {
        return this.request(path, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": token,
          },
          body: JSON.stringify(fields),
        });
      }
    }
    const guest = new Client();
    const client = new Client();
    await t.test(
      "public pages render and protected pages/API require authentication",
      async () => {
        assert.equal((await guest.request("/")).status, 200);
        const mapPage = await guest.request("/map");
        assert.equal(mapPage.status, 200);
        assert.match(mapPage.body, /id="study-map"/);
        assert.match(mapPage.body, /Samuel C\. Williams Library/);
        const detail = await guest.request(`/places/${place._id}`);
        assert.equal(detail.status, 200);
        assert.match(detail.body, /Added by Alice Chen on /);
        assert.doesNotMatch(detail.body, /hashedPassword|usernameLower|\$2b\$/);
        assert.equal((await guest.request("/favorites")).status, 302);
        assert.equal((await guest.request("/places/new")).status, 302);
        assert.equal(
          (await guest.json(`/api/favorites/${place._id}`, { saved: true }))
            .status,
          401,
        );
        assert.equal((await guest.request("/no-such-page")).status, 404);
      },
    );
    await t.test("unknown APIs and malformed requests return safe JSON errors", async () => {
      const unknown = await guest.request("/api/not-a-route");
      assert.equal(unknown.status, 404);
      assert.deepEqual(JSON.parse(unknown.body), { error: "We could not find that endpoint." });
      const malformed = await guest.request("/api/favorites/example", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: '{"private":"do-not-echo",' });
      assert.equal(malformed.status, 400);
      assert.deepEqual(JSON.parse(malformed.body), { error: "The request contains invalid JSON." });
      const oversized = await guest.request("/api/favorites/example", { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "x".repeat(21000) }) });
      assert.equal(oversized.status, 413);
      assert.deepEqual(JSON.parse(oversized.body), { error: "The request is too large." });
      for (const guess of ["wrong", " ValidPassword!2026", "ValidPassword!2026 "])
        await assert.rejects(people.login(alice.username, guess), error => error.status === 401 && /incorrect/.test(error.message));
      await assert.rejects(people.login("MissingUser", password), /incorrect/);
    });
    await t.test(
      "invalid and Unicode CSRF tokens fail safely before any mutation",
      async () => {
        assert.equal(
          (
            await guest.json(
              `/api/favorites/${place._id}`,
              { saved: true },
              "wrong",
            )
          ).status,
          403,
        );
        assert.equal(
          (
            await guest.post("/login", {
              _csrf: "é".repeat(64),
              username: alice.username,
              password,
            })
          ).status,
          403,
        );
      },
    );
    await t.test(
      "login regenerates the session and invalid credentials preserve an error page",
      async () => {
        await client.request("/login");
        assert.equal(
          (
            await client.post("/login", {
              username: alice.username,
              password: "WrongPassword!2026",
            })
          ).status,
          401,
        );
        const oldCookie = client.cookie;
        assert.equal(
          (await client.post("/login", { username: alice.username, password }))
            .status,
          303,
        );
        assert.notEqual(client.cookie, oldCookie);
        const page = await client.request("/");
        assert.equal(page.status, 200);
        assert.match(page.body, /Saved spots/);
      },
    );
    await t.test(
      "AJAX favorites return JSON, persist across logout/login, and reject malformed bodies",
      async () => {
        const saved = await client.json(`/api/favorites/${place._id}`, {
          saved: true,
          userId: bob._id,
        });
        assert.equal(saved.status, 200);
        assert.deepEqual(JSON.parse(saved.body), { saved: true });
        assert.equal((await favorites.favoriteIds(bob._id)).length, 0);
        assert.equal(
          (await client.json(`/api/favorites/${place._id}`, { saved: "true" }))
            .status,
          400,
        );
        assert.match((await client.request("/favorites")).body, /A Quiet Spot/);
        assert.equal((await client.post("/logout", {})).status, 303);
        assert.equal((await client.request("/favorites")).status, 302);
        await client.request("/login");
        await client.post("/login", { username: alice.username, password });
        assert.match((await client.request("/favorites")).body, /A Quiet Spot/);
      },
    );
    await t.test("Cancel returns to the listing when editing and to browse when adding", async () => {
      const details = `/places/${place._id}`;
      const edit = details + "/edit";
      const invalid = { ...valid, name: " " };
      const cancelLink = /<a\s+href="([^"]+)"[^>]*>\s*Cancel\s*<\/a>/;

      for (const [formPath, submitPath, destination] of [
        ["/places/new", "/places", "/"],
        [edit, edit, details],
      ]) {
        const page = await client.request(formPath);
        assert.equal(page.status, 200);
        assert.equal(page.body.match(cancelLink)?.[1], destination);
        const rejected = await client.post(submitPath, invalid);
        assert.equal(rejected.status, 400);
        assert.equal(rejected.body.match(cancelLink)?.[1], destination);
      }
    });
    await t.test(
      "HTML forms handle validation errors without crashing and escape user text",
      async () => {
        await client.request("/places/new");
        assert.equal(
          (await client.post("/places", { ...valid, name: " " })).status,
          400,
        );
        const result = await client.post("/places", {
          ...valid,
          name: "HTML Test Spot",
          description: '<script>alert("not executed")</script> More text.',
        });
        assert.equal(result.status, 303);
        const page = await client.request(
          result.response.headers.get("location"),
        );
        assert.match(page.body, /&lt;script&gt;/);
        assert.doesNotMatch(page.body, /<script>alert/);
        assert.match(
          page.body,
          /<title>HTML Test Spot \| Study Spot Finder<\/title>/,
        );
        assert.equal((await client.request("/?category=invalid")).status, 400);
        assert.equal((await client.request("/places/not-an-id")).status, 400);
      },
    );
    await t.test(
      "review routes edit, detect duplicates/mismatched places, and delete with updated summaries",
      async () => {
        await client.request(`/places/${place._id}`);
        assert.equal(
          (await client.post(`/places/${place._id}/reviews`, reviewInput))
            .status,
          409,
        );
        assert.equal(
          (
            await client.post(
              `/places/${place._id}/reviews/${firstReview._id}/edit`,
              { ...reviewInput, wifi: "5" },
            )
          ).status,
          303,
        );
        assert.equal((await places.getSummary(place._id)).wifi, 5);
        const another = (await places.listPlaces({ search: "Z Quiet Spot" }))
          .places[0];
        assert.equal(
          (
            await client.post(
              `/places/${another._id}/reviews/${firstReview._id}/edit`,
              reviewInput,
            )
          ).status,
          404,
        );
        assert.equal(
          (await client.post(`/reviews/${firstReview._id}/delete`, {})).status,
          303,
        );
        assert.equal((await places.getSummary(place._id)).count, 0);
        assert.match(
          (await client.request(`/places/${place._id}`)).body,
          /Not yet rated/,
        );
      },
    );
    await t.test(
      "registration route rejects mismatch then creates a signed-in account",
      async () => {
        await guest.request("/register");
        const fields = {
          username: "New Student",
          password,
          confirmPassword: password,
        };
        assert.equal(
          (
            await guest.post("/register", {
              ...fields,
              confirmPassword: "OtherPassword!2026",
            })
          ).status,
          400,
        );
        assert.equal((await guest.post("/register", fields)).status, 303);
        const page = await guest.request("/");
        assert.match(page.body, /Saved spots/);
        assert.equal(
          (await guest.request(`/places/${place._id}/edit`)).status,
          403,
        );
      },
    );
    await t.test(
      "deleting the last review restores unrated state and pagination has no crashes",
      async () => {
        assert.equal((await places.getSummary(place._id)).wifi, null);
        assert.equal(
          (await places.listPlaces({ search: "A Quiet Spot", wifi: 1 })).total,
          0,
        );
        assert.deepEqual((await places.listPlaces({ page: "999" })).places, []);
      },
    );
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await connection.closeConnection();
  }
});
