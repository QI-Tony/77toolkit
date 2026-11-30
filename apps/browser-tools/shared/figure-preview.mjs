import { simulatePixels } from "./research-data.mjs";

export function addFigurePreview(root, decodeImage) {
  const panel = document.createElement("section");
  panel.className = "tool-panel";
  panel.innerHTML = `<h2>Preview your own figure</h2><p>Compare a local PNG with a simulated view. Large images are scaled to 2,400 pixels on the longest edge for preview.</p>
    <label class="field"><span>Figure PNG</span><input type="file" accept="image/png"></label>
    <div class="toolbar"><label>Simulation <select name="simulation">${["Grayscale","Protanopia","Deuteranopia","Tritanopia"].map(mode => `<option>${mode}</option>`).join("")}</select></label>
    <label>Zoom <select name="zoom"><option value="1">Fit</option><option value="2">2×</option><option value="4">4×</option></select></label></div>
    <p role="status"></p><div class="figure-pair" hidden>${["Original","Simulated"].map(label => `<div><strong>${label}</strong><div class="figure-viewport" tabindex="0" aria-label="${label} figure"><canvas aria-label="${label} preview"></canvas></div></div>`).join("")}</div>`;
  root.append(panel);
  const [original, simulated] = panel.querySelectorAll("canvas");
  const [left, right] = panel.querySelectorAll(".figure-viewport");
  const pair = panel.querySelector(".figure-pair");
  const mode = panel.querySelector('[name="simulation"]');
  const zoom = panel.querySelector('[name="zoom"]');
  const status = panel.querySelector('[role="status"]');
  let version = 0;
  function redraw() {
    if (pair.hidden) return;
    const pixels = original.getContext("2d").getImageData(0, 0, original.width, original.height);
    simulatePixels(pixels.data, mode.value);
    simulated.getContext("2d").putImageData(pixels, 0, 0);
  }
  mode.onchange = redraw;
  zoom.onchange = () => pair.style.setProperty("--figure-width", Number(zoom.value) * 100 + "%");
  for (const [source, target] of [[left,right],[right,left]]) {
    source.onscroll = () => {
      if (target.scrollLeft !== source.scrollLeft || target.scrollTop !== source.scrollTop)
        target.scrollTo(source.scrollLeft, source.scrollTop);
    };
  }
  panel.querySelector("input").onchange = async event => {
    const current = ++version;
    pair.hidden = true;
    status.textContent = "";
    const file = event.target.files[0];
    if (!file) return;
    if (file.type !== "image/png") { status.textContent = "Choose a PNG image."; return; }
    let decoded;
    try {
      decoded = await decodeImage(file);
      if (current !== version) return;
      const scale = Math.min(1, 2400 / Math.max(decoded.width, decoded.height));
      simulated.width = original.width = Math.max(1, Math.round(decoded.width * scale));
      simulated.height = original.height = Math.max(1, Math.round(decoded.height * scale));
      original.getContext("2d", {willReadFrequently:true}).drawImage(decoded.image, 0, 0, original.width, original.height);
      pair.hidden = false;
      redraw();
      status.textContent = `Preview: ${original.width} × ${original.height} pixels. Scroll either view to inspect the same area.`;
    } catch (error) {
      if (current === version) { pair.hidden = true; status.textContent = error.message; }
    } finally { decoded?.image.close?.(); }
  };
}
