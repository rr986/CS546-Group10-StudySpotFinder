import { createApp } from "./server.js";
import { dbConnection, closeConnection } from "./config/mongoConnection.js";
import { ensureIndexes } from "./config/mongoCollections.js";

const start = async () => {
  await dbConnection();
  await ensureIndexes();
  const app = createApp();
  const server = app.listen(Number(process.env.PORT || 3000), () => {
    console.log(
      `Study Spot Finder is running at http://localhost:${process.env.PORT || 3000}`,
    );
  });
  server.on("error", async (error) => {
    console.error(error);
    await closeConnection();
    process.exitCode = 1;
  });
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, () =>
      server.close(async () => {
        await closeConnection();
        process.exit(0);
      }),
    );
  }
};
start().catch(async (error) => {
  console.error(
    "Could not start. Check that MongoDB is running and config/settings.js is correct.",
  );
  console.error(error.message);
  await closeConnection();
  process.exitCode = 1;
});
