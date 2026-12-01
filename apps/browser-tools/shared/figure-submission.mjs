import { figureResolution } from "./research-data.mjs";

const form = document.querySelector("#figure-resolution");
const result = document.querySelector("#figure-resolution-result");
form.querySelector("fieldset").disabled = false;

let measurements = "";
const fallback = document.querySelector("#checklist-copy-text");
function clearCopy() {
  fallback.hidden = true;
  fallback.value = "";
  document.querySelector("#figure-copy-status").textContent = "";
}
document.querySelector("#figure-checklist").onchange = clearCopy;
document.querySelector("#include-measurements").onchange = clearCopy;
form.addEventListener("input", () => {
  measurements = "";
  clearCopy();
  document.querySelector("#resolution-reviewed").checked = false;
  result.textContent = "Dimensions changed. Recheck resolution at the new placed size.";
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
    measurements = `Placed width: ${width} ${values.get("unit")}. Image width: ${pixels} px. Target: ${dpi} DPI. Effective: ${effective.toFixed(2)} DPI.`;
    result.textContent = `Effective resolution: ${effective.toFixed(2)} DPI. Required width: ${required.toLocaleString("en-US")} px. ${assessment}`;
  } catch (error) {
    result.textContent = error.message;
  }
});

form.requestSubmit();

const copyButton = document.querySelector("#copy-figure-checklist");
copyButton.hidden = false;
copyButton.addEventListener("click", async () => {
  const checklist = document.querySelector("#figure-checklist");
  let text = [...checklist.querySelectorAll("li")].map(item =>
    `- [${item.querySelector("input").checked ? "x" : " "}] ${item.textContent.trim()}`).join("\n");
  if (document.querySelector("#include-measurements").checked) text += "\n\n" + (measurements || "Resolution requires recalculation.");
  const status = document.querySelector("#figure-copy-status");
  try {
    await navigator.clipboard.writeText(text);
    status.textContent = "Checklist copied.";
  } catch {
    fallback.value = text;
    fallback.hidden = false;
    fallback.focus();
    fallback.select();
    status.textContent = "Checklist selected. Use your device’s copy command.";
  }
});
