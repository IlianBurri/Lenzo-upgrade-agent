const seen = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add("is-in"); seen.unobserve(e.target); }
}, { threshold: .1 });
document.querySelectorAll(".shot img").forEach((img) => seen.observe(img));

const box = document.querySelector("[data-box]");
const large = box.querySelector("img");
document.querySelectorAll("[data-full]").forEach((shot) => shot.addEventListener("click", () => {
  large.src = shot.dataset.full;
  large.alt = shot.querySelector("img").alt;
  box.showModal();
}));
box.querySelector("[data-close]").addEventListener("click", () => box.close());
box.addEventListener("click", (e) => { if (e.target === box) box.close(); });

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
