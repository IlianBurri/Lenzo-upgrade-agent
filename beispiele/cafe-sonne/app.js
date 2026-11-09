// Öffnungszeiten in Minuten, Index wie Date.getDay(): 0 = Sonntag
const HOURS = [[540, 960], null, [420, 1080], [420, 1080], [420, 1080], [420, 1080], [480, 1020]];
const clock = (m) => `${Math.floor(m / 60)}.${String(m % 60).padStart(2, "0")}`;

// Immer Schweizer Zeit, auch für Gäste im Ausland
const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date()).map((p) => [p.type, p.value]));
const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
const now = Number(parts.hour) * 60 + Number(parts.minute);
const today = HOURS[day];

const status = document.querySelector("[data-status]");
if (today && now >= today[0] && now < today[1]) {
  status.dataset.open = "";
  status.textContent = `Heute offen bis ${clock(today[1])}`;
} else {
  let next = today && now < today[0] ? 0 : 1;
  while (!HOURS[(day + next) % 7]) next++;
  const label = next === 0 ? "heute" : next === 1 ? "morgen" : new Intl.DateTimeFormat("de-CH", { weekday: "long" }).format(new Date(Date.UTC(2024, 0, 7 + (day + next) % 7)));
  status.textContent = `Geschlossen, wieder offen ${label} um ${clock(HOURS[(day + next) % 7][0])}`;
}
document.querySelector(`[data-day="${day}"]`).classList.add("is-today");

const seen = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-in"); seen.unobserve(e.target); }
}, { rootMargin: "0px 0px -8% 0px" });
document.querySelectorAll(".reveal").forEach((el) => seen.observe(el));

const form = document.querySelector("[data-form]");
const msg = form.querySelector("[data-msg]");
const button = form.querySelector("button");
form.addEventListener("submit", (e) => {
  e.preventDefault();
  let first = null;
  for (const field of form.elements) {
    if (!field.willValidate) continue;
    const bad = !field.checkValidity();
    field.setAttribute("aria-invalid", String(bad));
    if (bad && !first) first = field;
  }
  if (first) { msg.textContent = "Bitte die markierten Felder ausfüllen."; first.focus(); return; }
  button.setAttribute("data-loading", "");
  msg.textContent = "";
  setTimeout(() => {
    button.removeAttribute("data-loading");
    msg.textContent = "Das ist eine Beispielseite, es wurde nichts reserviert.";
  }, 900);
});
