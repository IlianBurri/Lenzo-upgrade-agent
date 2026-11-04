// Wartelisten-Formulare. Solange data-endpoint leer ist, wird nichts gesendet:
// das Formular prüft nur die Eingabe und sagt ehrlich, dass es noch nicht aktiv ist.
document.querySelectorAll("form[data-endpoint]").forEach((form) => {
  const input = form.querySelector("input[type=email]");
  const help = form.querySelector("[aria-live]");
  const idle = help.textContent;

  const say = (text, state) => {
    help.textContent = text;
    if (state) help.dataset.state = state; else delete help.dataset.state;
  };

  input.addEventListener("input", () => {
    if (input.hasAttribute("aria-invalid") && input.checkValidity()) {
      input.removeAttribute("aria-invalid");
      say(idle);
    }
  });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const value = input.value.trim();
    if (!value) {
      input.setAttribute("aria-invalid", "");
      input.setAttribute("aria-describedby", help.id);
      say("Bitte eine E-Mail-Adresse eingeben.", "error");
      input.focus();
      return;
    }
    if (!input.checkValidity()) {
      input.setAttribute("aria-invalid", "");
      input.setAttribute("aria-describedby", help.id);
      say("Diese Adresse sieht unvollständig aus. Beispiel: name@beispiel.ch", "error");
      input.focus();
      return;
    }
    input.removeAttribute("aria-invalid");
    if (!form.dataset.endpoint) {
      say("Danke. Die Warteliste ist noch nicht aktiv, deine Adresse wurde nicht gespeichert.");
      return;
    }
    const button = form.querySelector("button");
    button.disabled = true;
    fetch(form.dataset.endpoint, { method: "POST", body: new FormData(form), headers: { Accept: "application/json" } })
      .then((r) => say(r.ok ? "Danke, du bist auf der Warteliste." : "Das hat nicht geklappt. Bitte später nochmal versuchen.", r.ok ? "" : "error"))
      .catch(() => say("Das hat nicht geklappt. Bitte später nochmal versuchen.", "error"))
      .finally(() => { button.disabled = false; });
  });
});
