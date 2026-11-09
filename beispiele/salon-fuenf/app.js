const form = document.querySelector("[data-book]");
const steps = [...form.querySelectorAll("[data-step]")];
const marks = [...form.querySelectorAll(".steps li")];
const next = form.querySelector("[data-next]");
const back = form.querySelector("[data-back]");
const msg = form.querySelector("[data-msg]");
let at = 0;

function show(i) {
  at = i;
  steps.forEach((s, n) => { s.hidden = n !== i; });
  marks.forEach((m, n) => m.classList.toggle("is-on", n === i));
  back.hidden = i === 0;
  next.textContent = i === steps.length - 1 ? "Termin anfragen" : "Weiter";
  msg.textContent = "";
}

back.addEventListener("click", () => show(at - 1));
form.addEventListener("submit", (e) => {
  e.preventDefault();
  const fields = [...steps[at].querySelectorAll("input")];
  if (!fields.every((f) => f.checkValidity())) { msg.textContent = "Bitte zuerst alles auswählen."; return; }
  if (at < steps.length - 1) { show(at + 1); return; }
  next.setAttribute("data-loading", "");
  setTimeout(() => {
    next.removeAttribute("data-loading");
    msg.textContent = "Das ist eine Beispielseite, es wurde kein Termin gebucht.";
  }, 900);
});
