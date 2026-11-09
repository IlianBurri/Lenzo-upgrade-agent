const chips = [...document.querySelectorAll("[data-group]")];
const rows = [...document.querySelectorAll("[data-plan] li")];
for (const chip of chips) chip.addEventListener("click", () => {
  chips.forEach((c) => c.setAttribute("aria-pressed", String(c === chip)));
  rows.forEach((r) => { r.hidden = chip.dataset.group !== "alle" && r.dataset.g !== chip.dataset.group; });
});

const form = document.querySelector("[data-form]");
const msg = form.querySelector("[data-msg]");
const send = form.querySelector("button");
form.addEventListener("submit", (e) => {
  e.preventDefault();
  if (!form.checkValidity()) { msg.textContent = "Bitte alle Felder ausfüllen."; return; }
  send.setAttribute("data-loading", "");
  msg.textContent = "";
  setTimeout(() => {
    send.removeAttribute("data-loading");
    msg.textContent = "Das ist eine Beispielseite, es wurde nichts gesendet.";
  }, 900);
});
