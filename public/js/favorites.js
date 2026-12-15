document.querySelectorAll("form[data-favorite-form]").forEach((form) => {
  const button = form.elements.saved;
  button.disabled = false;
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (button.disabled) return;
    const card = button.closest("[data-place-card]");
    const feedback = (card || document).querySelector(
      "[data-favorite-feedback]",
    );
    if (!/^[a-f0-9]{24}$/i.test(button.dataset.favorite) || !["true", "false"].includes(button.value)) {
      feedback.textContent = "Invalid favorite. Reload the page and try again.";
      return;
    }
    feedback.textContent = "";
    button.disabled = true;
    button.setAttribute("aria-busy", "true");
    try {
      const response = await fetch(
        form.action,
        {
          method: "POST",
          signal: AbortSignal.timeout(15000),
          credentials: "same-origin",
          headers: {
            "Content-Type": "application/json",
            "X-CSRF-Token": document.querySelector('meta[name="csrf-token"]')
              .content,
          },
          body: JSON.stringify({ saved: button.value === "true" }),
        },
      );
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error || "Could not save your change.");
      if (typeof result.saved !== "boolean") throw new Error("The server returned an invalid saved state.");
      button.value = String(!result.saved);
      button.setAttribute("aria-pressed", String(result.saved));
      button.classList.toggle("is-saved", result.saved);
      button.setAttribute(
        "aria-label",
        `${result.saved ? "Unsave" : "Save"} ${button.dataset.name}`,
      );
      button.querySelector("[data-label]").textContent = result.saved ? "Unsave" : (card ? "Save" : "Save spot");
      feedback.textContent = result.saved
        ? "Saved to your spots."
        : "Removed from your saved spots.";
      const favoritesPage = document.querySelector(
        '[data-favorites-page="true"]',
      );
      if (favoritesPage && !result.saved && card) {
        card.remove();
        const count = favoritesPage.querySelector("[data-result-count]");
        const total = Number(count.dataset.resultCount) - 1;
        count.dataset.resultCount = String(total);
        count.textContent = total === 1 ? "1 spot found" : total + " spots found";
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
