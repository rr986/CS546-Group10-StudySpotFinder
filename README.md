# Study Spot Finder

**CS 546 · Group 10 · Stevens Institute of Technology**

Study Spot Finder helps students compare places to study and organize study sessions. Browse campus spots on a map, check recent crowd reports, and compare ratings for quietness, Wi-Fi, power outlets, and seating.

## What you can do

Anyone can browse places, view ratings on the interactive map, read reviews, and open shared study session links. Create an account to contribute or save places.

| Feature | How it works |
| --- | --- |
| Search and filters | Search by keyword, choose a place type, and filter by the ratings that matter to you. For a long laptop session, try filtering for Wi-Fi and outlets. |
| Place listings | Pin a location on the map and add its details. The app checks for similar names within 100 meters to prevent duplicates. Contributors can edit their own listings. |
| Reviews | Rate quietness, Wi-Fi, outlets, and seating separately. Each member can post one review per place and edit or delete it later. |
| Favorites | Save places to a personal list and remove them without reloading the page. |
| Crowd reports | Report how busy a place is. Reports stop appearing after 90 minutes so old updates don't influence the current crowd level. |
| Study sessions | Schedule a meetup at a place and share its link. Members can join or leave. Only the organizer can edit or cancel. Times use Eastern time. |
| Corrections | Send a private note about an inaccurate listing. The contributor can review and resolve it. |

## Run locally

You'll need Node.js 20.19.0 or later, npm, and a running MongoDB server. By default, the app connects to `mongodb://127.0.0.1:27017` and uses the `study_spot_finder` database.

### Open the project

**From the submitted ZIP:** Extract the ZIP file. Open a terminal in the extracted folder that contains both `package.json` and `seed.js`.

**From GitHub:** Alternatively, clone the [repository](https://github.com/rr986/CS546-Group10-StudySpotFinder) and enter the project folder.

```sh
git clone https://github.com/rr986/CS546-Group10-StudySpotFinder.git
cd CS546-Group10-StudySpotFinder
```

### Install dependencies, populate the database, and start the app

For either option, make sure MongoDB is running, then run these commands in order from the project folder.

```sh
npm install
npm run seed
npm start
```

Keep the server running and open [Study Spot Finder](http://localhost:3000). To start with an empty database, skip `npm run seed`.

The interactive maps load MapLibre GL JS from unpkg and map data from OpenFreeMap. Both require internet access.

## Try the demo

Run the seed script **before registering an account**. It skips the entire import if any app collection already contains data. To try the demo without disturbing existing records, choose a new database name in the configuration below.

The seed includes six Stevens campus locations, three accounts, ten reviews, two favorites, a study session, a crowd report, and a correction note.

1. Sign in with the demo credentials printed by `npm run seed`.
2. Search for **Samuel C. Williams Library** on the browse page. Open the listing to see a correction note from another student.
3. Compare the library's ratings with another spot and save a favorite.
4. Open a study session to see who’s attending, or organize your own and share its link.

Demo reviews, crowd reports, and sessions are fictional. Past and canceled sessions disappear from the upcoming list.

## Configuration

The local defaults work without a configuration file. To customize them, copy `.env.example` to `.env` and edit the values. The npm scripts read the shell environment. To load the file directly, run these commands from the project directory.

```sh
node --env-file=.env seed.js
node --env-file=.env app.js
```

| Variable | Purpose | Default |
| --- | --- | --- |
| `MONGODB_URI` | MongoDB connection string | `mongodb://127.0.0.1:27017/` |
| `DB_NAME` | Database used by the app and seed script | `study_spot_finder` |
| `PORT` | HTTP server port | `3000` |
| `SESSION_SECRET` | Signs session cookies | Generated at startup in development |
| `NODE_ENV` | Controls production settings | Development behavior when unset |

Keep `.env` private and replace the example secret with a random value. Production requires a secret of at least 32 characters, uses secure cookies, and disables demo seeding.

## Development

- `npm run dev` starts the server in watch mode.
- `npm test` runs the Node.js test suite. Integration tests use temporary MongoDB instances through `mongodb-memory-server`. The first run may need internet access to download MongoDB.

## How the application works

The Node.js server uses Express to handle requests and Handlebars to render pages. Browser JavaScript adds interactive maps, form validation, and updates to favorites. The server validates submissions before writing to MongoDB.

For example, when you save a place, `public/js/favorites.js` sends a request to `POST /api/favorites/:id`. The server checks the session and CSRF token. The route passes the signed-in user's ID, place ID, and requested save state to `data/favorites.js`. The browser uses the JSON response to update the button.

### Repository guide

| Path | Responsibility |
| --- | --- |
| `app.js` | Connects to MongoDB, creates indexes, and starts the HTTP server. |
| `server.js` | Configures Express, Handlebars, static files, sessions, and error handling. |
| `middleware.js` | Logs requests, checks sign-in status, and validates CSRF tokens. |
| `routes/` | Handles accounts, places, reviews, favorites, study sessions, crowd reports, and corrections. Start with `routes/index.js`. |
| `data/` | Implements database operations and rules such as ownership and duplicate checks. |
| `config/` | Reads database settings and manages connections, collections, and indexes. |
| `helpers.js` | Provides shared validation, normalization, and date handling. |
| `views/` | Contains Handlebars pages, shared layouts, and partials. |
| `public/` | Contains CSS and browser JavaScript. |
| `seed.js` | Populates an empty development database with sample data. |
| `test/` | Covers validation, database behavior, HTTP routes, and community features. |

### MongoDB collections

The application links activity to users and places by ID. The startup code in `config/mongoCollections.js` creates unique indexes to prevent duplicate listings, reviews, and favorites.

| Collection | What it stores |
| --- | --- |
| `users` | Member profiles and bcrypt password hashes |
| `places` | Locations, descriptions, coordinates, and contributor IDs |
| `reviews` | Ratings and comments for each user and place pair |
| `favorites` | Links between members and their saved places |
| `studySessions` | Meeting details, organizers, attendees, and session status |
| `crowdReports` | Timestamped crowd observations for each place |
| `listingFlags` | Correction notes and their resolution status |

## Team

Aryan Gupta, Christopher Kaldas, Madelyn Pagkalinawan, Ragini Ravichandren, and York Wang
