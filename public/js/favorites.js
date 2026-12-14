document.querySelectorAll("[data-favorite]").forEach((button) => {
  button.addEventListener("click", async () => {
    if (button.disabled) return;
    const state = button.getAttribute("aria-pressed");
    const card = button.closest("[data-place-card]");
    const feedback = (card || document).querySelector(
      "[data-favorite-feedback]",
    );
    if (!/^[a-f0-9]{24}$/i.test(button.dataset.favorite) || !["true", "false"].includes(state)) {
      feedback.textContent = "Invalid favorite. Reload the page and try again.";
      return;
    }
    const saved = state === "true";
    feedback.textContent = "";
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    try {
      const response = await fetch(
        `/api/favorites/${button.dataset.favorite}`,
        {
          method: "POST",
          signal: AbortSignal.timeout(15000),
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
      if (typeof result.saved !== "boolean") throw new Error("The server returned an invalid saved state.");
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
      const message = error.name === "TimeoutError" ? "The request timed out." : error.message;
      feedback.textContent = `${message} Could not confirm the saved state. Reload before trying again.`;
    } finally {
      button.disabled = false;
      button.removeAttribute("aria-busy");
    }
  });
});
