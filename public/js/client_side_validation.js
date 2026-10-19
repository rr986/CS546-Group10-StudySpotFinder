// Reused scheduler pattern: select the form, read fields, show errors, prevent invalid submission.
// Unlike the old script, a validation failure must NOT be followed by form.submit().
document.querySelectorAll("form[data-validate]").forEach((form) => {
  form.addEventListener("submit", (event) => {
    const errors = [];
    const errorContainer = form.querySelector(".client-error");
    for (const field of form.querySelectorAll(
      'input:not([type="hidden"]), textarea',
    )) {
      field.value = field.value.trim();
      const label =
        form.querySelector(`label[for="${field.id}"]`)?.textContent ||
        field.name;
      if (field.required && !field.value) errors.push(`${label} is required.`);
      if (
        field.value &&
        field.minLength > 0 &&
        field.value.length < field.minLength
      )
        errors.push(
          `${label} must contain at least ${field.minLength} characters.`,
        );
    }
    if (
      form.elements.confirmPassword &&
      form.elements.password.value !== form.elements.confirmPassword.value
    )
      errors.push("Passwords do not match.");
    if (form.elements.password && form.action.endsWith("/register")) {
      const password = form.elements.password.value;
      if (
        !/[A-Z]/.test(password) ||
        !/\d/.test(password) ||
        !/[!@#$%^&*]/.test(password)
      )
        errors.push(
          "Password needs an uppercase letter, number, and symbol (!@#$%^&*).",
        );
    }
    errorContainer.textContent = errors.join(" ");
    errorContainer.hidden = errors.length === 0;
    if (errors.length) {
      event.preventDefault();
      errorContainer.scrollIntoView({ block: "center" });
    }
  });
});
document.querySelectorAll("form[data-confirm]").forEach((form) => {
  form.addEventListener("submit", (event) => {
    if (!window.confirm(form.dataset.confirm)) event.preventDefault();
  });
});
