// Same fetch + JSON approach used in the scheduler's client_side_validation.js.
// Update the interface only after the database confirms the intended state.
document.querySelectorAll("[data-favorite]").forEach((button) => {
  button.addEventListener("click", async () => {
    const saved = button.getAttribute("aria-pressed") === "true";
    const card = button.closest("[data-place-card]");
    const feedback = (card || document).querySelector(
      "[data-favorite-feedback]",
    );
    feedback.textContent = "";
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    try {
      const response = await fetch(
        `/api/favorites/${button.dataset.favorite}`,
        {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": document.querySelector('meta[name="csrf-token"]')
              .content,
          },
          body: JSON.stringify({ saved: !saved }),
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Could not save your change.");
      button.setAttribute("aria-pressed", String(result.saved));
      button.classList.toggle("is-saved", result.saved);
      button.setAttribute(
        "aria-label",
        `${result.saved ? "Unsave" : "Save"} ${button.dataset.name}`,
      );
      button.querySelector("[data-label]").textContent = result.saved
        ? "Saved"
        : "Save spot";
      feedback.textContent = result.saved
        ? "Saved to your spots."
        : "Removed from your saved spots.";
      const favoritesPage = document.querySelector(
        '[data-favorites-page="true"]',
      );
      if (favoritesPage && !result.saved && card) {
        card.remove();
        const count = favoritesPage.querySelector("[data-result-count]");
        count.textContent = Number(count.textContent) - 1;
        if (!favoritesPage.querySelector("[data-place-card]"))
          favoritesPage.querySelector("[data-empty-state]").hidden = false;
      }
    } catch (error) {
      feedback.textContent = `${error.message} Your previous saved state is unchanged.`;
    } finally {
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
  });
});
