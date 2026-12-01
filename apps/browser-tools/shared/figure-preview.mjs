import { simulatePixels } from "./research-data.mjs";

export function addFigurePreview(root, decodeImage) {
  const panel = document.createElement("section");
  panel.className = "tool-panel";
  panel.innerHTML = `<h2>Preview your own figure</h2><p>Compare a local PNG with a simulated view. Large images are scaled to 2,400 pixels on the longest edge in the overview. Inspect a region at original resolution to see individual pixels.</p>
    <label class="field"><span>Figure PNG</span><input type="file" accept="image/png"></label>
    <div class="toolbar"><label>Simulation <select name="simulation">${["Grayscale","Protanopia","Deuteranopia","Tritanopia"].map(mode => `<option>${mode}</option>`).join("")}</select></label>
    <label>Zoom <select name="zoom"><option value="1">Fit</option><option value="2">2×</option><option value="4">4×</option></select></label>
    <label><input type="checkbox" name="region"> Original pixels (1:1)</label></div>
    <div class="toolbar" id="region-controls" hidden><label>Left pixel <input type="number" name="left" min="0" step="1" value="0"></label>
    <label>Top pixel <input type="number" name="top" min="0" step="1" value="0"></label></div>
    <p role="status"></p><div class="figure-pair" hidden>${["Original","Simulated"].map(label => `<div><strong>${label}</strong><div class="figure-viewport" tabindex="0" aria-label="${label} figure"><canvas aria-label="${label} preview"></canvas></div></div>`).join("")}</div>`;
  root.append(panel);
  const [original, simulated] = panel.querySelectorAll("canvas");
  const [left, right] = panel.querySelectorAll(".figure-viewport");
  const pair = panel.querySelector(".figure-pair");
  const mode = panel.querySelector('[name="simulation"]');
  const zoom = panel.querySelector('[name="zoom"]');
  const status = panel.querySelector('[role="status"]');
  let version = 0, source;
  const region = panel.querySelector('[name="region"]');
  const coords = ["left","top"].map(name => panel.querySelector('[name="' + name + '"]'));
  const controls = panel.querySelector("#region-controls");
  function paint() {
    controls.hidden = !region.checked;
    zoom.disabled = region.checked;
    if (!source) return;
    const scale = Math.min(1, 2400 / Math.max(source.width, source.height));
    const width = region.checked ? Math.min(256,source.width) : Math.max(1,Math.round(source.width * scale));
    const height = region.checked ? Math.min(256,source.height) : Math.max(1,Math.round(source.height * scale));
    const [x,y] = coords.map((input,i) => {
      const max = (i ? source.height-height : source.width-width);
      input.max = max;
      return Math.min(max,Math.max(0,Math.floor(input.valueAsNumber || 0)));
    });
    simulated.width = original.width = width;
    simulated.height = original.height = height;
    const ctx = original.getContext("2d", {willReadFrequently:true});
    if (region.checked) ctx.drawImage(source.image,x,y,width,height,0,0,width,height);
    else ctx.drawImage(source.image,0,0,width,height);
    pair.style.setProperty("--figure-width",region.checked ? width + "px" : Number(zoom.value)*100 + "%");
    pair.hidden = false;
    redraw();
    status.textContent = region.checked ? `Original pixels: (${x}, ${y}), ${width} × ${height} pixels in both views.` :
      `Preview: ${width} × ${height} pixels. Scroll either view to inspect the same area.`;
  }
  region.onchange = paint;
  for (const input of coords) {
    input.oninput = paint;
    input.onchange = () => { input.value = Math.min(Number(input.max),Math.max(0,Math.floor(input.valueAsNumber || 0))); paint(); };
  }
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
    source?.image.close?.();
    source = null;
    for (const input of coords) input.value = 0;
    pair.hidden = true;
    status.textContent = "";
    const file = event.target.files[0];
    if (!file) return;
    if (file.type !== "image/png") { status.textContent = "Choose a PNG image."; return; }
    let decoded;
    try {
      decoded = await decodeImage(file);
      if (current !== version) { decoded.image.close?.(); return; }
      source = decoded;
      paint();
    } catch (error) {
      if (current === version) { pair.hidden = true; status.textContent = error.message; }
    }
  };
}
