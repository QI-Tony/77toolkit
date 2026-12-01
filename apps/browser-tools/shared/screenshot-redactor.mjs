function orderExample() {
  const image = document.createElement("canvas");
  image.width = 720;
  image.height = 370;
  const ctx = image.getContext("2d");
  ctx.fillStyle = "#f1f4f5";
  ctx.fillRect(0, 0, 720, 370);
  ctx.fillStyle = "#fff";
  ctx.fillRect(28, 28, 664, 314);
  ctx.fillStyle = "#185b56";
  ctx.fillRect(28, 28, 8, 314);
  ctx.font = "bold 32px system-ui";
  ctx.fillText("Order receipt", 64, 92);
  ctx.fillStyle = "#203240";
  ctx.font = "24px system-ui";
  ["Order #DEMO-2048", "Customer: Alex Example", "Email: alex@example.com", "Total: $24.00"].forEach((line, i) => ctx.fillText(line, 64, 151 + 45 * i));
  return image;
}

export function renderRedactor({ root, decodeImage, canvasBlob, downloadBlob, setStatus }) {
  root.innerHTML = `<section class="tool-panel"><h2>Hide details before sharing a screenshot</h2>
    <p>Paste an image, choose a file, or try a fictional order receipt. Drag over each detail to cover it.</p>
    <div class="toolbar"><label class="field"><span>Screenshot</span><input id="shot-file" type="file" accept="image/png,image/jpeg,image/webp"></label>
    <button class="button" id="shot-example">Try sample receipt</button></div>
    <canvas id="shot-canvas" aria-label="Screenshot with applied covers" hidden></canvas>
    <details id="shot-coordinates"><summary>Add a cover by pixel coordinates</summary>
    <div class="control-grid">${["Left","Top","Width","Height"].map(name => `<label class="field"><span>${name} (px)</span><input type="number" min="${name === "Width" || name === "Height" ? 1 : 0}" step="1" id="shot-${name}"></label>`).join("")}</div>
    <button class="button" id="shot-add">Add cover</button></details>
    <label>Applied covers <select id="shot-list"></select></label>
    <button class="button" id="shot-edit">Load coordinates</button><button class="button" id="shot-remove">Remove selected</button>
    <div class="toolbar"><button class="button" id="shot-undo" disabled>Undo last cover</button>
    <button class="button" id="shot-copy" disabled>Copy PNG</button><button class="button button-primary" id="shot-save" disabled>Download PNG</button></div>
    <p id="tool-status" class="status-message" role="status"></p></section>`;
  const el = id => root.querySelector("#shot-" + id);
  const canvas = el("canvas");
  const ctx = canvas.getContext("2d");
  let source = null;
  let covers = [];
  let drag = null;
  let version = 0;
  let editing = -1;
  function listCovers() {
    editing = -1;
    el("add").textContent = "Add cover";
    el("list").replaceChildren(...covers.map(([x,y,w,h],i) => new Option(`Cover ${i+1} · ${x}, ${y} · ${w} × ${h}`,i)));
    el("remove").disabled = el("edit").disabled = !covers.length;
  }
  el("edit").onclick = () => {
    editing = el("list").selectedIndex;
    ["Left","Top","Width","Height"].forEach((name,i) => { el(name).value = covers[editing][i]; });
    el("coordinates").open = true;
    el("add").textContent = "Update selected cover";
    el("Left").focus();
  };
  el("list").onchange = () => { editing=-1; el("add").textContent="Add cover"; };
  el("remove").onclick = () => { covers.splice(el("list").selectedIndex,1); listCovers(); draw(); };

  function rectangle(start, end) {
    const x = Math.floor(Math.min(start.x, end.x)), y = Math.floor(Math.min(start.y, end.y));
    return [x, y, Math.ceil(Math.max(start.x, end.x)) - x, Math.ceil(Math.max(start.y, end.y)) - y];
  }
  function draw() {
    canvas.hidden = !source;
    if (source) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(source, 0, 0);
      ctx.fillStyle = "#171717";
      for (const cover of covers) ctx.fillRect(...cover);
      if (drag) ctx.fillRect(...rectangle(drag.start, drag.end));
    }
    el("undo").disabled = !covers.length || !!drag;
    el("save").disabled = el("copy").disabled = !covers.length || !!drag;
    el("add").disabled = !source || !!drag;
  }
  function reset() {
    version++;
    source?.close?.();
    source = null;
    covers = [];
    listCovers();
    drag = null;
    canvas.width = canvas.height = 1;
    draw();
  }
  function show(image) {
    source = image;
    canvas.width = image.width;
    canvas.height = image.height;
    draw();
    setStatus(`Image ready · ${canvas.width} × ${canvas.height} pixels. Drag to add a cover.`);
  }
  async function load(file) {
    reset();
    const current = version;
    try {
      const decoded = await decodeImage(file);
      if (version === current) show(decoded.image);
      else decoded.image.close?.();
    } catch (error) {
      if (version === current) setStatus(error.message, "error");
    }
  }
  function sample() { reset(); show(orderExample()); }
  el("example").onclick = sample;
  el("file").onchange = event => { if (event.target.files[0]) load(event.target.files[0]); };
  document.addEventListener("paste", event => {
    const file = [...event.clipboardData.items].find(item => item.type.startsWith("image/"))?.getAsFile();
    if (file) { event.preventDefault(); load(file); }
  });
  function point(event) {
    const box = canvas.getBoundingClientRect();
    return {
      x: Math.min(canvas.width, Math.max(0, (event.clientX - box.left) * canvas.width / box.width)),
      y: Math.min(canvas.height, Math.max(0, (event.clientY - box.top) * canvas.height / box.height)),
    };
  }
  canvas.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0 || drag) return;
    const start = point(event);
    canvas.setPointerCapture(event.pointerId);
    drag = { start, end: start, id: event.pointerId };
    draw();
  };
  canvas.onpointermove = event => {
    if (drag?.id === event.pointerId) { drag.end = point(event); draw(); }
  };
  canvas.onpointerup = event => {
    if (drag?.id !== event.pointerId) return;
    const box = rectangle(drag.start, point(event));
    drag = null;
    if (box[2] && box[3]) covers.push(box);
    listCovers();
    draw();
    setStatus(`${covers.length} cover(s) applied. Review all details before export.`);
  };
  canvas.onlostpointercapture = canvas.onpointercancel = event => {
    if (drag?.id === event.pointerId) { drag = null; draw(); }
  };
  el("add").onclick = () => {
    const box = ["Left","Top","Width","Height"].map(name => el(name).valueAsNumber);
    const [x,y,w,h] = box;
    if (!box.every(Number.isInteger) || x < 0 || y < 0 || w < 1 || h < 1 || x+w > canvas.width || y+h > canvas.height) {
      setStatus("Enter a rectangle in whole pixels inside the screenshot.", "error");
      return;
    }
    if (editing >= 0) covers[editing] = box; else covers.push(box);
    listCovers(); draw();
    setStatus(`${covers.length} cover(s) applied.`);
  };
  el("undo").onclick = () => { covers.pop(); listCovers(); draw(); setStatus(`${covers.length} cover(s) remain.`); };
  el("save").onclick = async () => {
    try { downloadBlob(await canvasBlob(canvas, "image/png"), "redacted-screenshot.png"); }
    catch (error) { setStatus(error.message, "error"); }
  };
  el("copy").onclick = async () => {
    try {
      await navigator.clipboard.write([new ClipboardItem({ "image/png": canvasBlob(canvas, "image/png") })]);
      setStatus("Redacted PNG copied.", "success");
    } catch { setStatus("Image copy is unavailable here. Use Download PNG.", "error"); }
  };
  listCovers(); draw();
  if (location.hash === "#example") sample();
}
