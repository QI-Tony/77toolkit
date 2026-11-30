import { figureResolution } from "./research-data.mjs";

const form = document.querySelector("#figure-resolution");
const result = document.querySelector("#figure-resolution-result");
form.querySelector("fieldset").disabled = false;

form.addEventListener("input", () => {
  result.textContent = "";
});

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const values = new FormData(form);
  const pixels = Number(values.get("pixels"));
  const width = Number(values.get("width"));
  const dpi = Number(values.get("dpi"));
  try {
    const { effective, required } = figureResolution(pixels, width, values.get("unit"), dpi);
    if (!Number.isFinite(effective) || !Number.isSafeInteger(required)) {
      throw new Error("Enter dimensions and a target DPI within a practical range.");
    }
    const assessment = pixels >= required ? "Meets the target." : "Below target. Re-export from the source at a larger pixel width.";
    result.textContent = `Effective resolution: ${effective.toFixed(2)} DPI. Required width: ${required.toLocaleString("en-US")} px. ${assessment}`;
  } catch (error) {
    result.textContent = error.message;
  }
});

const copyButton = document.querySelector("#copy-figure-checklist");
copyButton.hidden = false;
copyButton.addEventListener("click", async () => {
  const checklist = document.querySelector("#figure-checklist");
  const text = [...checklist.querySelectorAll("li")].map((item) => `- [ ] ${item.textContent}`).join("\n");
  const status = document.querySelector("#figure-copy-status");
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = "Checklist copied.";
  } catch {
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(checklist);
    selection.removeAllRanges();
    selection.addRange(range);
    status.textContent = "Checklist selected. Use your device’s copy command.";
  }
});
