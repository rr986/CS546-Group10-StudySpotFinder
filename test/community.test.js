import test from "node:test";
import assert from "node:assert/strict";
import { MongoMemoryServer } from "mongodb-memory-server";
import { ObjectId } from "mongodb";

test("Revised proposal community features", async t => {
  const mongo = await MongoMemoryServer.create({ instance: { args: process.platform === "win32" ? [] : ["--nounixsocket"] } });
  process.env.MONGODB_URI = mongo.getUri();
  process.env.DB_NAME = "study_spot_community_test";
  process.env.NODE_ENV = "test";
  const connection = await import("../config/mongoConnection.js");
  const db = await import("../config/mongoCollections.js");
  const people = await import("../data/users.js");
  const places = await import("../data/places.js");
  const sessions = await import("../data/sessions.js");
  const crowds = await import("../data/crowdReports.js");
  const flags = await import("../data/listingFlags.js");
  const { parseSessionDate, easternDateTime } = await import("../helpers.js");
  const { createApp } = await import("../server.js");
  let server;
  try {
    await db.ensureIndexes();
    const password = "StudySpot!2026";
    const owner = await people.register("Listing Owner", password);
    const member = await people.register("Class Mate", password);
    const input = { name: "Williams Study Library", address: "1 Castle Point Terrace", city: "Hoboken",
      category: "library", description: "A quiet library used for community integration testing.",
      latitude: 40.74416, longitude: -74.02492 };
    const place = await places.createPlace(owner._id, input);
    const future = (hours = 24) => new Date(Date.now() + hours * 3600000).toISOString();
    const sessionInput = { subject: " CS 546 review ", description: " Review Express routes and validation together. ", startsAt: future(), endsAt: future(25) };
    let meetup;
    const missing = new ObjectId().toString();
    await t.test("coordinates are required and nearby similar names are detected before insert", async () => {
      await assert.rejects(places.createPlace(owner._id, { ...input, latitude: undefined }));
      await assert.rejects(places.createPlace(owner._id, { ...input, latitude: " " }));
      await assert.rejects(places.createPlace(owner._id, { ...input, longitude: false }));
      await assert.rejects(places.createPlace(member._id, { ...input,
        name: "WILLIAMS STUDY LIBRRY", address: "Different entrance", latitude: 40.7442 }), error =>
        error.status === 409 && error.matches[0]._id === place._id);
      await assert.rejects(places.createPlace(member._id, { ...input,
        name: "Library Study Williams", address: "Another entrance" }), /similar place/);
      const far = await places.createPlace(member._id, { ...input, address: "Far location", latitude: 40.75 });
      assert.ok(far._id);
      const distinct = await places.createPlace(member._id, { ...input, name: "Gateway Cafe", address: "Cafe entrance" });
      assert.ok(distinct._id);
      await places.updatePlace(place._id, owner._id, input);
      assert.equal(await (await db.places()).countDocuments(), 3);
    });
    await t.test("nearby matching keeps distinct place names in their original script", async () => {
      const location = { ...input, latitude: 40.72, longitude: -74.02 };
      const add = (name, address) => places.createPlace(owner._id, { ...location, name, address });
      const matches = (id) => error =>
        error.status === 409 && error.matches?.some(place => place._id === id);

      const library = await add("白石图书馆", "10 River Street");
      const readingRoom = await add("东河阅览室", "12 River Street");
      assert.notEqual(library._id, readingRoom._id);
      await assert.rejects(add("白石图书馆", "14 River Street"), matches(library._id));

      const cafe = await add("Été", "16 River Street");
      await assert.rejects(add("E\u0301te\u0301", "18 River Street"), matches(cafe._id));
      const stars = await add("★★★", "20 River Street");
      await add("◆◆◆", "22 River Street");
      await assert.rejects(add("★★★", "24 River Street"), matches(stars._id));
    });
    await t.test("compatibility Unicode names match without merging unrelated scripts", async () => {
      await assert.rejects(places.createPlace(member._id, { ...input,
        name: "Ｗｉｌｌｉａｍｓ Study Library", address: "Another door" }), /similar place/);
      assert.throws(() => places.summarizeReviews([{ quietness: 5, wifi: NaN, outlets: 3, seating: 4 }]),
        error => error.status === 500);
    });
    await t.test("session validates records, fields, date bounds, and Eastern timezone", async () => {
      for (const change of [{ subject: " " }, { description: "short" }, { startsAt: future(-1) },
        { endsAt: future(23) }, { startsAt: "not a date" }, { startsAt: [] },
        { startsAt: "2027-02-30T12:00:00Z" }, { startsAt: "2027-03-14T02:30" }])
        await assert.rejects(sessions.createSession(place._id, owner._id, { ...sessionInput, ...change }));
      await assert.rejects(sessions.createSession(missing, owner._id, sessionInput));
      await assert.rejects(sessions.createSession(place._id, missing, sessionInput));
      assert.equal(parseSessionDate("2027-01-15T10:00", "Time").toISOString(), "2027-01-15T15:00:00.000Z");
      assert.equal(parseSessionDate("2027-07-15T10:00", "Time").toISOString(), "2027-07-15T14:00:00.000Z");
      assert.throws(() => parseSessionDate("2027-11-07T01:30", "Time"), /ambiguous/);
      assert.equal(easternDateTime("2027-01-15T15:00:00Z"), "2027-01-15T10:00");
      meetup = await sessions.createSession(place._id, owner._id, sessionInput);
      assert.equal(meetup.subject, "CS 546 review");
      assert.deepEqual(meetup.attendeeIds, [owner._id]);
      assert.equal(typeof meetup.organizerId, "string");
    });
    await t.test("joins are unique under concurrent requests and attendees show only names", async () => {
      const results = await Promise.allSettled([sessions.joinSession(meetup._id, member._id), sessions.joinSession(meetup._id, member._id)]);
      assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
      const detail = await sessions.getSession(meetup._id);
      assert.equal(detail.attendeeIds.length, 2);
      assert.deepEqual(detail.attendees.find(p => p._id === member._id), { _id: member._id, name: "Class Mate" });
      assert.equal(detail.organizerName, "Listing Owner");
      await (await db.studySessions()).updateOne({ _id: ObjectId.createFromHexString(meetup._id) },
        { $pull: { attendeeIds: ObjectId.createFromHexString(owner._id) } });
      await assert.rejects(sessions.joinSession(meetup._id, owner._id), /already joined/);
      await (await db.studySessions()).updateOne({ _id: ObjectId.createFromHexString(meetup._id) },
        { $addToSet: { attendeeIds: ObjectId.createFromHexString(owner._id) } });
      await assert.rejects(sessions.joinSession(meetup._id, missing));
    });
    await t.test("only organizer edits or cancels; members can leave and rejoin", async () => {
      await assert.rejects(sessions.updateSession(meetup._id, member._id, sessionInput), /Only the organizer/);
      await assert.rejects(sessions.cancelSession(meetup._id, member._id), /Only the organizer/);
      await assert.rejects(sessions.leaveSession(meetup._id, owner._id), /organizer/);
      await sessions.leaveSession(meetup._id, member._id);
      await assert.rejects(sessions.leaveSession(meetup._id, member._id), /not attending/);
      await sessions.joinSession(meetup._id, member._id);
      await sessions.updateSession(meetup._id, owner._id, { ...sessionInput, subject: "Updated CS 546 review" });
      assert.equal((await sessions.getSession(meetup._id)).subject, "Updated CS 546 review");
    });
    await t.test("canceled and past sessions disappear from upcoming list and cannot be joined", async () => {
      assert.equal((await sessions.listUpcomingSessions(place._id)).length, 1);
      await sessions.cancelSession(meetup._id, owner._id);
      assert.equal((await sessions.listUpcomingSessions(place._id)).length, 0);
      await assert.rejects(sessions.joinSession(meetup._id, member._id), /canceled/);
      await assert.rejects(sessions.updateSession(meetup._id, owner._id, sessionInput), /Canceled/);
      const past = await sessions.createSession(place._id, owner._id, sessionInput);
      await (await db.studySessions()).updateOne({ _id: ObjectId.createFromHexString(past._id) }, { $set: { startsAt: new Date(Date.now() - 1000) } });
      assert.equal((await sessions.listUpcomingSessions(place._id)).length, 0);
      await assert.rejects(sessions.joinSession(past._id, member._id), /started/);
    });
    await t.test("crowd levels validate and expire at 90 minutes without deleting history", async () => {
      assert.equal(await crowds.getCurrentCrowdReport(place._id), null);
      for (const level of [undefined, " ", "packed", 1, [], {}]) await assert.rejects(crowds.createCrowdReport(place._id, member._id, level));
      await assert.rejects(crowds.createCrowdReport(missing, member._id, "some"));
      await assert.rejects(crowds.createCrowdReport(place._id, missing, "some"));
      const report = await crowds.createCrowdReport(place._id, member._id, " SOME ");
      assert.equal((await crowds.getCurrentCrowdReport(place._id)).level, "some");
      await (await db.crowdReports()).updateOne({ _id: ObjectId.createFromHexString(report._id) }, { $set: { createdAt: new Date(Date.now() - 90 * 60000) } });
      assert.equal(await crowds.getCurrentCrowdReport(place._id), null);
      assert.equal(await (await db.crowdReports()).countDocuments(), 1);
      await crowds.createCrowdReport(place._id, owner._id, "plenty");
      await new Promise(resolve => setTimeout(resolve, 5));
      await crowds.createCrowdReport(place._id, member._id, "busy");
      assert.equal((await crowds.getCurrentCrowdReport(place._id)).level, "busy");
      const invalid = await (await db.crowdReports()).insertOne({ placeId: ObjectId.createFromHexString(place._id),
        userId: ObjectId.createFromHexString(member._id), level: "invalid", createdAt: new Date() });
      assert.equal((await crowds.getCurrentCrowdReport(place._id)).level, "busy");
      assert.ok(await (await db.crowdReports()).findOne({ _id: invalid.insertedId }));
    });
    let flag;
    await t.test("correction notes are cleaned, visible only to the contributor, and resolvable", async () => {
      await assert.rejects(flags.createListingFlag(place._id, member._id, " "));
      await assert.rejects(flags.createListingFlag(missing, member._id, "Incorrect location"));
      flag = await flags.createListingFlag(place._id, member._id, " Please correct the location. ");
      assert.equal(flag.note, "Please correct the location.");
      await assert.rejects(flags.listListingFlags(place._id, member._id), /Only the contributor/);
      assert.equal((await flags.listListingFlags(place._id, owner._id)).length, 1);
      await assert.rejects(flags.resolveListingFlag(flag._id, member._id), /Only the contributor/);
    });
    server = createApp().listen(0, "127.0.0.1");
    await new Promise(resolve => server.once("listening", resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    class Client {
      cookie = ""; token = "";
      async get(path, options = {}) {
        const response = await fetch(base + path, { redirect: "manual", ...options,
          headers: { Cookie: this.cookie, ...options.headers } });
        const cookie = response.headers.getSetCookie()[0];
        if (cookie) this.cookie = cookie.split(";")[0];
        const body = await response.text();
        const token = body.match(/name="csrf-token" content="([a-f\d]+)"/);
        if (token) this.token = token[1];
        return { response, body, status: response.status };
      }
      post(path, data = {}) { return this.get(path, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ _csrf: this.token, ...data }) }); }
      async login(username) { await this.get("/login"); await this.post("/login", { username, password }); await this.get("/"); }
    }
    const ownerClient = new Client(), memberClient = new Client(), guest = new Client();
    await ownerClient.login(owner.username);
    await memberClient.login(member.username);
    await t.test("only the contributor gets form errors when editing a listing", async () => {
      const path = `/places/${place._id}/edit`;
      const before = await places.getPlace(place._id);
      const invalid = { ...input, name: " " };
      assert.equal((await memberClient.post(path, invalid)).status, 403);
      assert.equal((await memberClient.post(path, { ...input, ownerId: member._id })).status, 403);
      assert.equal((await ownerClient.post(`/places/${missing}/edit`, invalid)).status, 404);
      const form = await ownerClient.post(path, invalid);
      assert.equal(form.status, 400);
      assert.match(form.body, /Place name must/);
      assert.deepEqual(await places.getPlace(place._id), before);
    });
    await t.test("browse map has ratings and the place form has a map selector", async () => {
      const browse = await guest.get("/");
      assert.match(browse.body, /id="study-map"/);
      assert.match(browse.body, /maplibre-gl@5.6.0/);
      assert.match(browse.body, /Not yet rated/);
      assert.match(browse.body, new RegExp(`<li data-place-id="${place._id}"`));
      assert.match(browse.body, new RegExp(`data-show-on-map="${place._id}"`));
      assert.match(browse.body, /data-map-overlay hidden/);
      assert.match(browse.body, /data-map-retry hidden/);
      assert.match(browse.response.headers.get("content-security-policy"), /tiles.openfreemap.org/);
      const form = await ownerClient.get("/places/new");
      assert.match(form.body, /id="location-picker"/);
      assert.match(form.body, /location-picker.js/);
      assert.match(form.body, /data-map-overlay hidden/);
      const duplicate = await ownerClient.post("/places", { ...input, name: "Williams Study Librar", address: "Alternate library address" });
      assert.equal(duplicate.status, 409);
      assert.match(duplicate.body, new RegExp(`/places/${place._id}`));
      assert.match(duplicate.body, /within 100 meters/);
    });
    await t.test("nearby warning shows the closest listing first and excludes places past 100 meters", async () => {
      const search = { ...input, name: "Harbor Reading Room", latitude: 40.73, longitude: -74.03 };
      const far = await places.createPlace(owner._id, { ...search, address: "10 South Street", latitude: 40.72924 });
      const near = await places.createPlace(owner._id, { ...search, address: "20 North Street", latitude: 40.73032 });
      const outside = await places.createPlace(owner._id, { ...search, address: "30 East Street", longitude: -74.0288 });

      const warning = await memberClient.post("/places", { ...search, address: "40 Center Street" });
      assert.equal(warning.status, 409);
      const nearLink = warning.body.indexOf(`href="/places/${near._id}"`);
      const farLink = warning.body.indexOf(`href="/places/${far._id}"`);
      assert.ok(nearLink >= 0 && farLink > nearLink);
      assert.match(warning.body.slice(nearLink, farLink), /about 36 m away/);
      assert.match(warning.body.slice(farLink), /about 85 m away/);
      assert.ok(!warning.body.includes(outside._id));
      assert.equal(await (await db.places()).countDocuments({ name: search.name }), 3);
    });
    let active;
    await t.test("session routes create a shareable detail page and handle invalid forms", async () => {
      assert.equal((await guest.get(`/places/${place._id}/sessions/new`)).status, 302);
      const bad = await ownerClient.post(`/places/${place._id}/sessions`, { ...sessionInput, subject: " " });
      assert.equal(bad.status, 400);
      assert.match(bad.body, /Course or subject/);
      const result = await ownerClient.post(`/places/${place._id}/sessions`, sessionInput);
      assert.equal(result.status, 303);
      active = result.response.headers.get("location").split("/").pop();
      const detail = await guest.get(`/sessions/${active}`);
      assert.equal(detail.status, 200);
      assert.match(detail.body, /Listing Owner/);
      assert.match(detail.body, /Copy session link/);
      assert.doesNotMatch(detail.body, /hashedPassword|usernameLower/);
      assert.match((await guest.get(`/places/${place._id}`)).body, new RegExp(`/sessions/${active}`));
    });
    await t.test("HTTP ownership cannot be forged and join/leave/cancel routes enforce state", async () => {
      assert.equal((await memberClient.get(`/sessions/${active}/edit`)).status, 403);
      assert.equal((await memberClient.post(`/sessions/${active}/edit`, { ...sessionInput, organizerId: member._id })).status, 403);
      assert.equal((await memberClient.post(`/sessions/${active}/cancel`)).status, 403);
      assert.equal((await memberClient.post(`/sessions/${active}/join`)).status, 303);
      assert.equal((await memberClient.post(`/sessions/${active}/join`)).status, 409);
      assert.equal((await memberClient.post(`/sessions/${active}/leave`)).status, 303);
      assert.equal((await ownerClient.post(`/sessions/${active}/edit`, { ...sessionInput, subject: "Edited route meetup" })).status, 303);
      assert.equal((await ownerClient.get(`/sessions/${active}/edit`)).status, 200);
      assert.equal((await ownerClient.post(`/sessions/${active}/cancel`)).status, 303);
      assert.match((await guest.get(`/sessions/${active}`)).body, /This session was canceled/);
      assert.doesNotMatch((await guest.get(`/places/${place._id}`)).body, new RegExp(`/sessions/${active}`));
      assert.equal((await guest.get(`/sessions/${missing}`)).status, 404);
    });
    await t.test("a correction keeps the original listing details private after an edit", async () => {
      const original = { ...input, name: "River Study Hall", address: "18 Main & First", latitude: 40.71 };
      const hall = await places.createPlace(owner._id, original);
      const path = `/places/${hall._id}`;
      const note = "The entrance is at number 20.";
      const sent = await memberClient.post(path + "/flags", { note, address: "Wrong address" });
      assert.equal(sent.status, 303);
      const edited = await ownerClient.post(path + "/edit", { ...original, address: "20 Main Street" });
      assert.equal(edited.status, 303);
      const page = await ownerClient.get(path);
      assert.match(page.body, /20 Main Street/);
      assert.match(page.body, /When reported: River Study Hall, 18 Main &amp; First, Hoboken/);
      for (const client of [guest, memberClient]) {
        const other = await client.get(path);
        assert.equal(other.status, 200);
        assert.doesNotMatch(other.body, /18 Main|The entrance is at number 20/);
      }
    });
    await t.test("an identical correction is only saved once per user while open", async () => {
      const note = "Please update the entrance.";
      const send = () => flags.createListingFlag(place._id, member._id, note);
      const attempts = await Promise.allSettled([send(), send()]);
      assert.equal(attempts.filter(result => result.status === "fulfilled").length, 1);
      assert.equal(attempts.find(result => result.status === "rejected").reason.status, 409);
      const path = `/places/${place._id}/flags`;
      const duplicate = await memberClient.post(path, { note: ` ${note} ` });
      assert.equal(duplicate.status, 409);
      assert.match(duplicate.body, /already sent this correction note/);
      const open = await flags.listListingFlags(place._id, owner._id);
      const matching = open.filter(flag => flag.note === note);
      assert.equal(matching.length, 1);
      assert.equal((await ownerClient.post(path, { note })).status, 303);
      await flags.resolveListingFlag(matching[0]._id, owner._id);
      assert.equal((await memberClient.post(path, { note })).status, 303);
    });
    await t.test("an invalid correction note stays in the form and is not saved", async () => {
      const collection = await db.listingFlags();
      const before = await collection.countDocuments();
      const detailPath = `/places/${place._id}`;
      const rejected = await memberClient.post(`${detailPath}/flags`, { note: "<x>" });
      assert.equal(rejected.status, 400);
      assert.match(rejected.body, /id="flag-error"[^>]*>[^<]*Correction note/);
      assert.match(rejected.body, /<textarea id="flag-note"[^>]*aria-describedby="flag-error"[^>]*>&lt;x&gt;<\/textarea>/);
      assert.equal(await collection.countDocuments(), before);

      const fresh = await memberClient.get(detailPath);
      assert.equal(fresh.status, 200);
      assert.match(fresh.body, /<textarea id="flag-note"[^>]*><\/textarea>/);
      assert.doesNotMatch(fresh.body, /id="flag-error"/);
    });
    await t.test("crowd and flag routes validate, protect writes, and render contributor feedback", async () => {
      assert.equal((await memberClient.post(`/places/${place._id}/crowd-reports`, { level: "wrong" })).status, 400);
      const result = await memberClient.post(`/places/${place._id}/crowd-reports`, { level: "plenty", userId: owner._id });
      assert.equal(result.status, 303);
      assert.equal((await crowds.getCurrentCrowdReport(place._id)).userId, member._id);
      assert.match((await guest.get(`/places/${place._id}`)).body, /Plenty of seating/);
      // The page's script sends JSON and updates the section in place.
      const jsonPost = (path, data, client = memberClient) => client.get(path, { method: "POST", body: JSON.stringify(data),
        headers: { "Content-Type": "application/json", Accept: "application/json", "X-CSRF-Token": client.token } });
      const ajax = await jsonPost(`/api/places/${place._id}/crowd-reports`, { level: " BUSY ", userId: owner._id });
      assert.equal(ajax.status, 201);
      const { report: sentReport } = JSON.parse(ajax.body);
      assert.equal(sentReport.level, "busy");
      assert.equal(sentReport.label, "Busy");
      assert.equal(new Date(sentReport.expiresAt) - new Date(sentReport.createdAt), 90 * 60000);
      assert.equal((await crowds.getCurrentCrowdReport(place._id)).userId, member._id);
      const badAjax = await jsonPost(`/api/places/${place._id}/crowd-reports`, { level: "packed" });
      assert.equal(badAjax.status, 400);
      assert.match(JSON.parse(badAjax.body).error, /valid crowd level/);
      const missingAjax = await jsonPost(`/api/places/${missing}/crowd-reports`, { level: "some" });
      assert.equal(missingAjax.status, 404);
      assert.match(JSON.parse(missingAjax.body).error, /could not be found/);
      const guestAjax = await jsonPost(`/api/places/${place._id}/crowd-reports`, { level: "some" }, guest);
      assert.equal(guestAjax.status, 401);
      assert.ok(JSON.parse(guestAjax.body).error);
      const forged = await memberClient.get(`/api/places/${place._id}/crowd-reports`, { method: "POST",
        body: JSON.stringify({ level: "some" }), headers: { "Content-Type": "application/json", "X-CSRF-Token": "0".repeat(64) } });
      assert.equal(forged.status, 403);
      assert.match(JSON.parse(forged.body).error, /form expired/);
      assert.equal((await crowds.getCurrentCrowdReport(place._id)).level, "busy");
      const sent = await memberClient.post(`/places/${place._id}/flags`, { note: "<script>alert(1)</script> incorrect hours" });
      assert.equal(sent.status, 303);
      const privatePage = await ownerClient.get(`/places/${place._id}`);
      assert.match(privatePage.body, /&lt;script&gt;alert/);
      assert.doesNotMatch((await memberClient.get(`/places/${place._id}`)).body, /&lt;script&gt;alert/);
      assert.equal((await memberClient.post(`/flags/${flag._id}/resolve`)).status, 403);
      assert.equal((await ownerClient.post(`/flags/${flag._id}/resolve`)).status, 303);
      assert.equal((await guest.post(`/places/${place._id}/crowd-reports`, { level: "some" })).status, 302);
      assert.equal((await memberClient.post(`/places/${place._id}/flags`, { note: "Real note", _csrf: "bad" })).status, 403);
    });

    const contributor = await people.register("Campus Guide", password);
    const guide = new Client();
    await guide.login(contributor.username);
    const page = "/my-listings";
    await t.test("My listings requires login and handles a contributor with no places", async () => {
      assert.equal((await guest.get(page)).status, 302);
      assert.doesNotMatch((await guest.get("/")).body, /href="\/my-listings"/);
      const empty = await guide.get(page);
      assert.equal(empty.status, 200);
      assert.match(empty.body, /Add your first spot/);
      assert.equal((await guide.get(page + "?view=unknown")).status, 400);
      assert.equal((await guide.get(page + "?view=open&view=resolved")).status, 400);
    });

    const westHall = { ...input, name: "West Hall", latitude: 40.61 };
    const hall = await places.createPlace(contributor._id, westHall);
    await places.createPlace(contributor._id, { ...input, name: "Art Annex", latitude: 40.62 });
    const correction = await flags.createListingFlag(hall._id, member._id, "Use the <west> entrance.");
    const path = page + "/" + correction._id;
    await t.test("My listings puts corrections first and keeps each contributor's notes private", async () => {
      await places.updatePlace(hall._id, contributor._id, { ...westHall, address: "15 Front Street" });
      const all = await guide.get(page);
      assert.match(all.body, /All listings \(2\)/);
      assert.match(all.body, /Open notes \(1\)/);
      assert.match(all.body, /West Hall[\s\S]*Use the &lt;west&gt; entrance[\s\S]*Art Annex/);
      assert.match(all.body, /15 Front Street/);
      assert.match(all.body, /When reported: West Hall, 1 Castle Point Terrace/);
      assert.ok(all.body.includes(`href="/places/${hall._id}/edit"`));
      assert.doesNotMatch(all.body, /<west>|Class Mate|Williams Study Library/);
      assert.doesNotMatch((await guide.get(page + "?view=open")).body, /Art Annex/);
      const other = await memberClient.get(page + "?ownerId=" + contributor._id);
      assert.doesNotMatch(other.body, /West Hall|&lt;west&gt;/);
      assert.equal((await memberClient.post(path + "/resolve", { ownerId: contributor._id })).status, 403);
      assert.equal((await guide.post(path + "/resolve", { _csrf: "bad" })).status, 403);
      assert.equal((await guide.post(path + "/resolve?view=other")).status, 400);
      assert.equal((await guide.post(page + "/invalid/reopen")).status, 400);
      assert.equal((await guide.post(page + "/" + missing + "/reopen")).status, 404);
    });
    await t.test("only the contributor can resolve and reopen a note across both pages", async () => {
      const moved = await guide.post(path + "/resolve?view=open");
      assert.equal(moved.status, 303);
      assert.equal(moved.response.headers.get("location"), page + "?view=open");
      assert.doesNotMatch((await guide.get(page + "?view=open")).body, /&lt;west&gt;/);
      const history = await guide.get(page + "?view=resolved");
      assert.match(history.body, /Resolved notes \(1\)/);
      assert.match(history.body, /Use the &lt;west&gt; entrance/);
      assert.doesNotMatch(history.body, /Art Annex/);
      assert.doesNotMatch((await memberClient.get(page + "?view=resolved")).body, /&lt;west&gt;/);
      assert.equal((await memberClient.post(path + "/reopen", { ownerId: contributor._id })).status, 403);
      assert.equal((await guide.post(path + "/reopen", { _csrf: "bad" })).status, 403);
      assert.equal((await guide.post(path + "/reopen?view=resolved")).status, 303);
      assert.equal((await guide.post(path + "/reopen")).status, 409);
      assert.match((await guide.get("/places/" + hall._id)).body, /Use the &lt;west&gt; entrance/);
      const [reopened] = await flags.listListingFlags(hall._id, contributor._id);
      assert.equal(reopened._id, correction._id);
      assert.equal(reopened.resolvedAt, undefined);
      assert.deepEqual(reopened.reportedListing, correction.reportedListing);
    });
    await t.test("reopening cannot duplicate a replacement note", async () => {
      await flags.resolveListingFlag(correction._id, contributor._id);
      const newer = await flags.createListingFlag(hall._id, member._id, correction.note);
      const conflict = await guide.post(path + "/reopen?view=resolved");
      assert.equal(conflict.status, 409);
      assert.match(conflict.body, /identical note/);
      const open = await flags.listListingFlags(hall._id, contributor._id);
      assert.deepEqual(open.map(note => note._id), [newer._id]);
      assert.match((await guide.get(page + "?view=resolved")).body, /Resolved notes \(1\)/);
    });
  } finally {
    if (server) await new Promise(resolve => server.close(resolve));
    await connection.closeConnection();
    await mongo.stop();
  }
});
