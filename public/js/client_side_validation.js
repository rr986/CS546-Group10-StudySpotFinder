document.querySelectorAll("form[data-validate]").forEach((form) => {
  form.noValidate = true;
  form.addEventListener("submit", (event) => {
    const errors = [];
    const errorContainer = form.querySelector(".client-error");
    let firstInvalid;
    const invalid = (field, message) => {
      errors.push(message);
      field.setAttribute("aria-invalid", "true");
      firstInvalid ||= field;
    };
    const registering = new URL(form.action, document.baseURI).pathname === "/register";
    for (const field of form.querySelectorAll('input:not([type="hidden"]):not([type="submit"]), textarea, select')) {
      field.removeAttribute("aria-invalid");
      if (field.disabled) continue;
      if (field.type !== "password") field.value = field.value.trim();
      const label = form.querySelector(`label[for="${field.id}"]`)?.textContent.trim() || field.name;
      const signinPassword = field.type === "password" && !registering;
      if (field.required && !field.value) invalid(field, `${label} is required.`);
      else if (!signinPassword && field.value && field.minLength > 0 && field.value.length < field.minLength)
        invalid(field, `${label} must contain at least ${field.minLength} characters.`);
      else if (field.maxLength > 0 && field.value.length > field.maxLength)
        invalid(field, `${label} must contain at most ${field.maxLength} characters.`);
      else if (field.value && !field.checkValidity()) invalid(field, `${label}: ${field.validationMessage}`);
    }
    const username = form.elements.username;
    if (username && /[\x00-\x1f\x7f]/.test(username.value))
      invalid(username, "Username cannot contain control characters.");
    if (!registering && username && form.elements.password) {
      const password = form.elements.password;
      if (/\s/.test(password.value) || new TextEncoder().encode(password.value).length > 72)
        invalid(password, "Password cannot contain whitespace or exceed 72 UTF-8 bytes.");
    }
    if (form.elements.confirmPassword && form.elements.password.value !== form.elements.confirmPassword.value)
      invalid(form.elements.confirmPassword, "Passwords do not match.");
    if (registering && form.elements.password) {
      const password = form.elements.password.value;
      if (/\s/.test(password)) invalid(form.elements.password, "Password cannot contain whitespace.");
      if (new TextEncoder().encode(password).length > 72)
        invalid(form.elements.password, "Password must be at most 72 UTF-8 bytes.");
      if (!/[A-Z]/.test(password) || !/\d/.test(password) || !/[!@#$%^&*]/.test(password))
        invalid(form.elements.password, "Password needs an uppercase letter, number, and symbol (!@#$%^&*).");
    }
    if (form.elements.startsAt && form.elements.endsAt && form.elements.endsAt.value <= form.elements.startsAt.value)
      invalid(form.elements.endsAt, "End time must be after start time (Eastern).");
    if (errorContainer) {
      errorContainer.textContent = errors.join(" ");
      errorContainer.hidden = errors.length === 0;
    }
    if (errors.length) {
      event.preventDefault();
      firstInvalid.focus();
      firstInvalid.scrollIntoView({ block: "center" });
    }
  });
});
document.querySelectorAll("form[data-confirm]").forEach((form) => {
  form.addEventListener("submit", (event) => {
    if (!window.confirm(form.dataset.confirm)) event.preventDefault();
  });
});
