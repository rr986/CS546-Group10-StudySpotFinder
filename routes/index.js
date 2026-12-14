import authRoutes from "./auth_routes.js";
import placeRoutes from "./placeRoutes.js";
import reviewRoutes from "./reviewRoutes.js";
import favoriteRoutes from "./favoriteRoutes.js";
import sessionRoutes from "./sessionRoutes.js";
import communityRoutes from "./communityRoutes.js";
import myListings from "./myListings.js";

const constructorMethod = (app) => {
  app.use("/", authRoutes);
  app.use("/", placeRoutes);
  app.use("/", reviewRoutes);
  app.use("/", favoriteRoutes);
  app.use("/", sessionRoutes);
  app.use("/", communityRoutes);
  app.use("/my-listings", myListings);
  app.use((req, res) => {
    if (req.path.startsWith("/api/"))
      return res.status(404).json({ error: "We could not find that endpoint." });
    return res
      .status(404)
      .render("error", {
        title: "Page not found",
        message: "We could not find that page.",
        status: 404,
      });
  });
};
export default constructorMethod;
