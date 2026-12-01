import { jpegReport } from "./jpeg-metadata.mjs";
import { addFigurePreview } from "./figure-preview.mjs";
import { renderTableDiff } from "./table-diff.mjs";
import { renderRedactor } from "./screenshot-redactor.mjs";
import { renderResearch } from "./research.mjs";
import { convertInteger, convertJsonString, buildCampaignUrl } from "./utilities.mjs";

const root = document.querySelector("#tool-root");
const configNode = document.querySelector("#tool-config");
const config = configNode ? JSON.parse(configNode.textContent) : null;

const byId = (id) => document.getElementById(id);

function setStatus(message, type = "info") {
  const status = byId("tool-status");
  if (!status) return;
  status.textContent = message;
  status.dataset.type = type;
}

async function copyText(value, success = "Copied to clipboard.") {
  try {
    await navigator.clipboard.writeText(value);
    setStatus(success, "success");
  } catch {
    setStatus("Clipboard access was blocked. Select the result and copy it manually.", "error");
  }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 1) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 2)} ${units[index]}`;
}

function stringifyValue(value) {
  if (typeof value === "string") return value;
  if (value === undefined) return "—";
  return JSON.stringify(value, null, 2);
}

function renderEmpty(message) {
  const cell = document.createElement("p");
  cell.className = "status-message";
  cell.textContent = message;
  return cell;
}

function renderJsonDiff() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading">
        <div><h2>JSON documents</h2><p>Paste two valid JSON values to compare their structure.</p></div>
      </div>
      <div class="input-grid">
        <label class="field"><span>Original JSON</span><textarea id="json-left" spellcheck="false" placeholder='{"status":"draft","count":2}'></textarea></label>
        <label class="field"><span>Updated JSON</span><textarea id="json-right" spellcheck="false" placeholder='{"status":"ready","count":3}'></textarea></label>
      </div>
      <div class="toolbar">
        <button class="button button-primary" id="compare-json" type="button">Compare JSON</button>
        <button class="button" id="json-sample" type="button">Load example</button>
        <button class="button" id="json-clear" type="button">Clear</button>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <div class="panel-heading"><div><h2>Changes</h2><p id="diff-summary">Run a comparison to see changed paths.</p></div></div>
      <div id="json-diff-results"></div>
    </section>`;

  const missing = Symbol("missing");

  function kind(value) {
    if (value === missing) return "missing";
    if (value === null) return "null";
    if (Array.isArray(value)) return "array";
    return typeof value === "object" ? "object" : typeof value;
  }

  function compare(left, right, path = "$") {
    if (left === missing) return [{ type: "added", path, before: undefined, after: right }];
    if (right === missing) return [{ type: "removed", path, before: left, after: undefined }];
    const leftKind = kind(left);
    const rightKind = kind(right);
    if (leftKind !== rightKind) return [{ type: "changed", path, before: left, after: right }];
    if (leftKind === "array") {
      const changes = [];
      const length = Math.max(left.length, right.length);
      for (let index = 0; index < length; index += 1) {
        changes.push(...compare(index in left ? left[index] : missing, index in right ? right[index] : missing, `${path}[${index}]`));
      }
      return changes;
    }
    if (leftKind === "object") {
      const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])].sort();
      return keys.flatMap((key) =>
        compare(
          Object.hasOwn(left, key) ? left[key] : missing,
          Object.hasOwn(right, key) ? right[key] : missing,
          /^[A-Za-z_$][\w$]*$/.test(key) ? `${path}.${key}` : `${path}[${JSON.stringify(key)}]`,
        ),
      );
    }
    return Object.is(left, right) ? [] : [{ type: "changed", path, before: left, after: right }];
  }

  function run() {
    try {
      const left = JSON.parse(byId("json-left").value);
      const right = JSON.parse(byId("json-right").value);
      const changes = compare(left, right);
      const results = byId("json-diff-results");
      results.replaceChildren();
      if (!changes.length) {
        results.append(renderEmpty("The documents are structurally identical."));
        byId("diff-summary").textContent = "No differences found.";
        setStatus("Comparison complete. No differences found.", "success");
        return;
      }

      const wrapper = document.createElement("div");
      wrapper.className = "result-table-wrap";
      const table = document.createElement("table");
      table.className = "result-table";
      table.innerHTML = "<thead><tr><th>Change</th><th>Path</th><th>Before</th><th>After</th></tr></thead>";
      const body = document.createElement("tbody");
      for (const change of changes) {
        const row = document.createElement("tr");
        row.className = `change-${change.type}`;
        const values = [change.type, change.path, stringifyValue(change.before), stringifyValue(change.after)];
        values.forEach((value, index) => {
          const cell = document.createElement("td");
          if (index > 0) {
            const code = document.createElement("code");
            code.textContent = value;
            cell.append(code);
          } else {
            cell.textContent = value;
          }
          row.append(cell);
        });
        body.append(row);
      }
      table.append(body);
      wrapper.append(table);
      results.append(wrapper);
      const counts = changes.reduce((total, item) => ({ ...total, [item.type]: (total[item.type] || 0) + 1 }), {});
      byId("diff-summary").textContent = `${changes.length} changes · ${counts.added || 0} added · ${counts.removed || 0} removed · ${counts.changed || 0} changed`;
      setStatus(`Comparison complete with ${changes.length} changes.`, "success");
    } catch (error) {
      setStatus(`JSON error: ${error.message}`, "error");
    }
  }

  byId("compare-json").addEventListener("click", run);
  byId("json-sample").addEventListener("click", () => {
    byId("json-left").value = JSON.stringify({ id: 77, status: "draft", tags: ["tools", "web"], owner: { name: "Qi" } }, null, 2);
    byId("json-right").value = JSON.stringify({ id: 77, status: "ready", tags: ["tools", "browser", "local"], owner: { name: "Qi", active: true } }, null, 2);
    run();
  });
  byId("json-clear").addEventListener("click", () => {
    byId("json-left").value = "";
    byId("json-right").value = "";
    byId("json-diff-results").replaceChildren();
    byId("diff-summary").textContent = "Run a comparison to see changed paths.";
    setStatus("");
  });
}

function renderTimestamp() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Current time</h2><p>Updated every second using your device clock.</p></div></div>
      <div class="stat-grid">
        <div class="metric"><strong id="now-seconds">—</strong><span>Unix seconds</span></div>
        <div class="metric"><strong id="now-milliseconds">—</strong><span>Unix milliseconds</span></div>
        <div class="metric" style="grid-column: span 2"><strong id="now-iso">—</strong><span>UTC / ISO 8601</span></div>
        <div class="metric" style="grid-column: span 2"><strong id="now-local">—</strong><span>Local time</span></div>
      </div>
    </section>
    <section class="tool-panel panel-divider">
      <div class="panel-heading"><div><h2>Convert a value</h2><p>Numbers are detected as seconds or milliseconds automatically.</p></div></div>
      <div class="control-grid">
        <label class="field" style="grid-column: span 2"><span>Timestamp, ISO date, or date text</span><input id="timestamp-input" type="text" placeholder="1721044800"></label>
        <label class="field">Numeric unit<select id="timestamp-unit"><option value="auto">Automatic</option><option>seconds</option><option>milliseconds</option></select></label>
        <label class="field" style="grid-column: span 2"><span>Local date and time</span><input id="datetime-input" type="datetime-local" step="1"></label>
      </div>
      <div class="toolbar">
        <button class="button button-primary" id="convert-timestamp" type="button">Convert value</button>
        <button class="button" id="convert-date" type="button">Convert local date</button>
        <button class="button" id="use-now" type="button">Use current time</button>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <div class="output-grid">
        <label class="field"><span>Unix seconds</span><input id="result-seconds" type="text" readonly></label>
        <label class="field"><span>Unix milliseconds</span><input id="result-milliseconds" type="text" readonly></label>
        <label class="field"><span>UTC / ISO 8601</span><input id="result-iso" type="text" readonly></label>
        <label class="field"><span>Your local time</span><input id="result-local" type="text" readonly></label>
      </div>
      <div class="toolbar"><button class="button" id="copy-iso" type="button">Copy ISO time</button></div>
    </section>`;

  function updateNow() {
    const date = new Date();
    byId("now-seconds").textContent = Math.floor(date.getTime() / 1000);
    byId("now-milliseconds").textContent = date.getTime();
    byId("now-iso").textContent = date.toISOString();
    byId("now-local").textContent = date.toLocaleString();
  }

  function showDate(date) {
    if (Number.isNaN(date.getTime())) {
      for (const key of ["seconds","milliseconds","iso","local"]) byId("result-"+key).value = "";
      setStatus("Enter a valid timestamp or date.", "error");
      return;
    }
    byId("result-seconds").value = String(Math.floor(date.getTime() / 1000));
    byId("result-milliseconds").value = String(date.getTime());
    byId("result-iso").value = date.toISOString();
    byId("result-local").value = date.toLocaleString(undefined, { dateStyle: "full", timeStyle: "long" });
    setStatus("Time converted using your device timezone.", "success");
  }

  let detectedUnit = "";
  function parseInput() {
    detectedUnit = "";
    const value = byId("timestamp-input").value.trim();
    if (!value) return new Date(Number.NaN);
    if (/^-?\d+(\.\d+)?$/.test(value)) {
      const number = Number(value);
      const mode = byId("timestamp-unit").value;
      detectedUnit = mode === "auto" ? (Math.abs(number) < 100_000_000_000 ? "seconds" : "milliseconds") : mode;
      return new Date(detectedUnit === "seconds" ? number * 1000 : number);
    }
    return new Date(value);
  }

  updateNow();
  const clock = setInterval(updateNow, 1000);
  window.addEventListener("pagehide", () => clearInterval(clock), { once: true });
  const convertTimestamp = () => { const date = parseInput(); showDate(date); if (detectedUnit && Number.isFinite(date.getTime())) setStatus("Input interpreted as " + detectedUnit + ".", "success"); };
  byId("convert-timestamp").addEventListener("click", convertTimestamp);
  byId("timestamp-unit").onchange = convertTimestamp;
  byId("convert-date").addEventListener("click", () => showDate(new Date(byId("datetime-input").value)));
  byId("use-now").addEventListener("click", () => {
    const now = new Date();
    byId("timestamp-input").value = String(byId("timestamp-unit").value === "milliseconds" ? now.getTime() : Math.floor(now.getTime() / 1000));
    showDate(now);
  });
  byId("copy-iso").addEventListener("click", () => copyText(byId("result-iso").value));
}

function renderJwt() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Encoded token</h2><p>JWT contents are decoded locally. A decoded token is not necessarily trustworthy.</p></div></div>
      <label class="field"><span>JWT</span><textarea id="jwt-input" spellcheck="false" placeholder="eyJhbGciOi..." autocomplete="off"></textarea></label>
      <div class="toolbar">
        <button class="button button-primary" id="decode-jwt" type="button">Decode token</button>
        <button class="button" id="jwt-sample" type="button">Load example</button>
        <button class="button" id="jwt-clear" type="button">Clear</button>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <div class="output-grid">
        <div class="field"><span>Header</span><pre class="code-output" id="jwt-header">—</pre></div>
        <div class="field"><span>Payload</span><pre class="code-output" id="jwt-payload">—</pre></div>
      </div>
      <div class="toolbar">
        <button class="button" id="copy-jwt-payload" type="button">Copy payload</button>
      </div>
    </section>`;

  function decodePart(part) {
    const normalized = part.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    const bytes = Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  function decode() {
    try {
      const parts = byId("jwt-input").value.trim().split(".");
      if (parts.length !== 3) throw new Error("A JWT must contain three dot-separated sections.");
      const header = decodePart(parts[0]);
      const payload = decodePart(parts[1]);
      byId("jwt-header").textContent = JSON.stringify(header, null, 2);
      byId("jwt-payload").textContent = JSON.stringify(payload, null, 2);
      let message = "Decoded only — the signature has not been verified.";
      for (const key of ["iat","nbf","exp"]) {
        const date = new Date(typeof payload?.[key] === "number" ? payload[key] * 1000 : NaN);
        const label = {iat:"Issued", nbf:"Valid from", exp:"Expires"}[key];
        message += typeof payload?.[key] === "number" && Number.isFinite(date.getTime())
          ? ` ${label}: ${date.toISOString()} (${date.toLocaleString()}).` : ` ${label}: missing or invalid.`;
        if (key === "nbf" && typeof payload?.nbf === "number" && date > new Date()) message += " Not yet active.";
      }
      if (typeof payload?.exp === "number" && Number.isFinite(new Date(payload.exp * 1000).getTime()) && payload.exp * 1000 <= Date.now()) message += " Token expired.";
      setStatus(message, "success");
    } catch (error) {
      byId("jwt-header").textContent = "—";
      byId("jwt-payload").textContent = "—";
      setStatus(`Could not decode token: ${error.message}`, "error");
    }
  }

  byId("decode-jwt").addEventListener("click", decode);
  byId("jwt-sample").addEventListener("click", () => {
    byId("jwt-input").value = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI3N3Rvb2xraXQtdXNlciIsIm5hbWUiOiJMb2NhbCBVc2VyIiwiaWF0IjoxNzIxMDQ0ODAwfQ.example-signature";
    decode();
  });
  byId("jwt-clear").addEventListener("click", () => {
    byId("jwt-input").value = "";
    byId("jwt-header").textContent = "—";
    byId("jwt-payload").textContent = "—";
    setStatus("");
  });
  byId("copy-jwt-payload").addEventListener("click", () => copyText(byId("jwt-payload").textContent));
}

function renderBase64() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Text and Base64</h2><p>UTF-8 characters are preserved correctly.</p></div></div>
      <div class="input-grid">
        <label class="field"><span>Plain text</span><textarea id="plain-input" placeholder="Type or paste text…"></textarea></label>
        <label class="field"><span>Base64</span><textarea id="base64-input" spellcheck="false" placeholder="SGVsbG8sIDc3IFRvb2xraXQh"></textarea></label>
      </div>
      <div class="toolbar">
        <button class="button button-primary" id="encode-base64" type="button">Encode →</button>
        <button class="button button-primary" id="decode-base64" type="button">← Decode</button>
        <label class="check-row"><input id="url-safe" type="checkbox"> URL-safe Base64</label>
        <button class="button" id="copy-base64" type="button">Copy Base64</button>
        <button class="button" id="binary-save" disabled>Download decoded bytes</button><button class="button" id="base64-clear" type="button">Clear</button>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>`;

  let binaryResult;
  const clearBytes = () => { binaryResult = null; byId("binary-save").disabled = true; };
  byId("base64-input").oninput = clearBytes;
  byId("binary-save").onclick = () => { if (binaryResult) downloadBlob(binaryResult, "decoded.bin"); };
  function encode() {
    clearBytes();
    const bytes = new TextEncoder().encode(byId("plain-input").value);
    let binary = "";
    const chunk = 8192;
    for (let index = 0; index < bytes.length; index += chunk) {
      binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
    }
    let result = btoa(binary);
    if (byId("url-safe").checked) result = result.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
    byId("base64-input").value = result;
    setStatus(`Encoded ${bytes.length.toLocaleString()} UTF-8 bytes.`, "success");
  }

  function decode() {
    clearBytes();
    byId("plain-input").value = "";
    try {
      let value = byId("base64-input").value.trim().replace(/\s/g, "");
      value = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
      const binary = atob(value);
      const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
      binaryResult = new Blob([bytes]);
      byId("binary-save").disabled = false;
      byId("plain-input").value = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      setStatus(`Decoded ${bytes.length.toLocaleString()} bytes as UTF-8.`, "success");
    } catch (error) {
      setStatus(binaryResult ? `Decoded ${binaryResult.size} binary bytes. Download the file to use them.` : `Invalid Base64: ${error.message}`, binaryResult ? "info" : "error");
    }
  }

  byId("encode-base64").addEventListener("click", encode);
  byId("decode-base64").addEventListener("click", decode);
  byId("copy-base64").addEventListener("click", () => copyText(byId("base64-input").value));
  byId("base64-clear").addEventListener("click", () => {
    clearBytes();
    byId("plain-input").value = "";
    byId("base64-input").value = "";
    setStatus("");
  });
}

function renderRegex() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Regular expression</h2><p>JavaScript regular expression syntax is used.</p></div></div>
      <div class="control-grid">
        <label class="field" style="grid-column: span 3"><span>Pattern (without / delimiters)</span><input id="regex-pattern" type="text" value="\\btool\\w*" spellcheck="false"></label>
        <label class="field"><span>Flags</span><input id="regex-flags" type="text" value="gi" maxlength="8" spellcheck="false"></label>
      </div>
      <label class="field" style="margin-top: 14px"><span>Test text</span><textarea id="regex-text" spellcheck="false">77 Toolkit collects useful tools. Each tool runs locally in your browser.</textarea></label>
      <div class="toolbar">
        <button class="button button-primary" id="run-regex" type="button">Run test</button>
        <button class="button" id="regex-cancel" disabled>Cancel</button><button class="button" id="regex-clear" type="button">Clear</button>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <div class="panel-heading"><div><h2>Highlighted matches</h2><p id="regex-summary">Run the test to inspect matches.</p></div></div>
      <div class="match-preview" id="regex-preview"></div>
      <div id="regex-results" style="margin-top: 14px"></div>
    </section>`;

  let worker;
  function cancel() {
    worker?.terminate();
    worker = null;
    byId("regex-cancel").disabled = true;
    byId("regex-preview").replaceChildren();
    byId("regex-results").replaceChildren();
    byId("regex-summary").textContent = "Run the test to inspect matches.";
    setStatus("");
  }
  byId("regex-cancel").onclick = cancel;
  for (const id of ["regex-pattern","regex-text","regex-flags"]) byId(id).oninput = cancel;
  function run() {
    cancel();
    const pattern = byId("regex-pattern").value;
    const source = byId("regex-text").value;
    try {
      if (!pattern) throw new Error("Pattern cannot be empty.");
      const requestedFlags = [...new Set(byId("regex-flags").value.trim())].join("");
      const flags = requestedFlags.includes("g") ? requestedFlags : `${requestedFlags}g`;
      const task = new Worker(new URL("./regex-worker.mjs", import.meta.url), {type:"module"});
      worker = task;
      byId("regex-cancel").disabled = false;
      task.onerror = () => { if (worker === task) { cancel(); setStatus("Could not run the expression.", "error"); } };
      task.onmessage = ({data}) => {
        if (worker !== task) return;
        cancel();
        if (data.error) { setStatus(data.error, "error"); return; }
        const {matches,truncated} = data;
        const preview = byId("regex-preview");
        preview.replaceChildren();
        const previewEnd = Math.min(source.length,12000);
        let cursor = 0;
        for (const match of matches) {
          if (match.index >= previewEnd) break;
          preview.append(document.createTextNode(source.slice(cursor, match.index)));
          const mark = document.createElement("mark");
          mark.textContent = match[0].slice(0,previewEnd-match.index) || "​";
          preview.append(mark);
          cursor = match.index + match[0].length;
        }
        preview.append(document.createTextNode(source.slice(cursor,previewEnd)));
        if (source.length > previewEnd) preview.append("… (preview limited to 12,000 characters)");
        if (!source) preview.textContent = "Paste text above to test the expression.";

        const results = byId("regex-results");
        results.replaceChildren();
        if (matches.length) {
          const wrapper = document.createElement("div");
          wrapper.className = "result-table-wrap";
          const table = document.createElement("table");
          table.className = "result-table";
          table.innerHTML = "<thead><tr><th>#</th><th>Match</th><th>Index</th><th>Capture groups</th></tr></thead>";
          const body = document.createElement("tbody");
          matches.forEach((match, index) => {
            const row = document.createElement("tr");
            [index + 1, match[0] || "(empty)", match.index, match.slice(1).join(" · ") || "—"].forEach((value) => {
              const cell = document.createElement("td");
              cell.textContent = value;
              row.append(cell);
            });
            body.append(row);
          });
          table.append(body);
          wrapper.append(table);
          results.append(wrapper);
        } else {
          results.append(renderEmpty("No matches found."));
        }
        byId("regex-summary").textContent = `${matches.length} match${matches.length === 1 ? "" : "es"}${truncated ? " (first 500 shown)" : ""}.`;
        setStatus("Expression is valid.", "success");
      };
      task.postMessage({pattern,flags,source});
    } catch (error) {
      setStatus(`Regular expression error: ${error.message}`, "error");
    }
  }

  byId("run-regex").addEventListener("click", run);
  byId("regex-clear").addEventListener("click", () => {
    cancel();
    byId("regex-pattern").value = "";
    byId("regex-text").value = "";
    byId("regex-preview").textContent = "";
    byId("regex-results").replaceChildren();
    setStatus("");
  });
  run();
}

function renderUuid() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Generate UUID v4</h2><p>Values are created with the browser's cryptographically secure random generator.</p></div></div>
      <div class="control-grid">
        <label class="field"><span>Quantity (1–100)</span><input id="uuid-count" type="number" min="1" max="100" value="5"></label>
        <label class="check-row"><input id="uuid-uppercase" type="checkbox"> Uppercase</label>
        <label class="check-row"><input id="uuid-hyphens" type="checkbox" checked> Include hyphens</label>
      </div>
      <div class="toolbar">
        <button class="button button-primary" id="generate-uuid" type="button">Generate UUIDs</button>
        <button class="button" id="copy-uuids" type="button">Copy all</button>
      </div>
      <label class="field" style="margin-top: 14px"><span>Generated values</span><textarea id="uuid-output" readonly spellcheck="false"></textarea></label>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <div class="panel-heading"><div><h2>Validate a UUID</h2><p>Checks the standard 8-4-4-4-12 representation and reports its version.</p></div></div>
      <div class="toolbar">
        <input id="uuid-validate-input" type="text" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" style="flex: 1; min-width: 260px">
        <button class="button" id="validate-uuid" type="button">Validate</button>
      </div>
      <p class="status-message" id="uuid-validation" aria-live="polite"></p>
    </section>`;

  function generate() {
    const count = Math.min(100, Math.max(1, Number(byId("uuid-count").value) || 1));
    const upper = byId("uuid-uppercase").checked;
    const hyphens = byId("uuid-hyphens").checked;
    const values = Array.from({ length: count }, () => {
      let value = crypto.randomUUID();
      if (!hyphens) value = value.replaceAll("-", "");
      return upper ? value.toUpperCase() : value;
    });
    byId("uuid-output").value = values.join("\n");
    setStatus(`Generated ${count} UUID${count === 1 ? "" : "s"}.`, "success");
  }

  byId("generate-uuid").addEventListener("click", generate);
  byId("copy-uuids").addEventListener("click", () => copyText(byId("uuid-output").value));
  byId("validate-uuid").addEventListener("click", () => {
    const value = byId("uuid-validate-input").value.trim();
    const canonical = /^[0-9a-f]{32}$/i.test(value) ? value.replace(/^(........)(....)(....)(....)(............)$/, "$1-$2-$3-$4-$5") : value;
    const match = canonical.match(/^[0-9a-f]{8}-[0-9a-f]{4}-([1-8])[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    const status = byId("uuid-validation");
    status.textContent = match ? `Valid ${value === canonical ? "canonical" : "compact"} UUID, version ${match[1]}. Canonical: ${canonical.toLowerCase()}` : "Not a valid canonical UUID.";
    status.dataset.type = match ? "success" : "error";
  });
  generate();
}

function renderHash() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Hash input</h2><p>Choose text or a local file. Files never leave this browser tab.</p></div></div>
      <label class="field"><span>Text</span><textarea id="hash-text" placeholder="Text to hash…"></textarea></label>
      <div class="control-grid" style="margin-top: 14px">
        <label class="field"><span>Algorithm</span><select id="hash-algorithm"><option>SHA-256</option><option>SHA-384</option><option>SHA-512</option></select></label>
        <label class="field" style="grid-column: span 2"><span>Or choose a file</span><input id="hash-file" type="file"></label>
      </div>
      <div class="toolbar">
        <button class="button button-primary" id="calculate-hash" type="button">Calculate hash</button>
        <button class="button" id="copy-hash" type="button">Copy result</button>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <label class="field"><span>Expected hex digest (optional)</span><input id="hash-expected"></label><p id="hash-check" role="status"></p><label class="field"><span>Hex digest</span><textarea class="compact-output" id="hash-output" readonly spellcheck="false"></textarea></label>
    </section>`;

  let revision = 0;
  function checkDigest() {
    const expected = byId("hash-expected").value.trim().toLowerCase();
    const hex = byId("hash-output").value;
    const length = Number(byId("hash-algorithm").value.split("-")[1]) / 4;
    let report = "";
    if (expected && (!/^[a-f0-9]+$/.test(expected) || expected.length !== length)) report = `Expected ${length} hexadecimal digits.`;
    else if (expected && hex) report = expected === hex ? "Digests match." : "Digests differ.";
    byId("hash-check").textContent = report;
  }
  byId("hash-expected").oninput = checkDigest;
  for (const id of ["hash-text","hash-file","hash-algorithm"]) byId(id).oninput = () => { revision++; byId("hash-output").value = ""; setStatus(""); checkDigest(); };
  byId("calculate-hash").addEventListener("click", async () => {
    const request = ++revision;
    try {
      const file = byId("hash-file").files[0];
      const data = file ? await file.arrayBuffer() : new TextEncoder().encode(byId("hash-text").value);
      const algorithm = byId("hash-algorithm").value;
      const digest = await crypto.subtle.digest(algorithm, data);
      const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
      if (request !== revision) return;
      byId("hash-output").value = hex;
      checkDigest();
      setStatus(`${algorithm} calculated for ${file ? `${file.name} (${formatBytes(file.size)})` : `${data.byteLength.toLocaleString()} UTF-8 bytes`}.`, "success");
    } catch (error) {
      if (request !== revision) return;
      setStatus(`Could not calculate hash: ${error.message}`, "error");
    }
  });
  byId("copy-hash").addEventListener("click", () => copyText(byId("hash-output").value));
}

function renderTextDiff() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Text versions</h2><p>Comparison is line based and preserves repeated lines.</p></div></div>
      <div class="input-grid">
        <label class="field"><span>Original text</span><textarea id="text-left" placeholder="Paste the original text…"></textarea></label>
        <label class="field"><span>Updated text</span><textarea id="text-right" placeholder="Paste the updated text…"></textarea></label>
      </div>
      <div class="toolbar">
        <button class="button button-primary" id="compare-text" type="button">Compare text</button>
        <button class="button" id="text-diff-sample" type="button">Load example</button>
        <label class="check-row"><input id="ignore-space" type="checkbox"> Ignore surrounding whitespace</label>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <div class="panel-heading"><div><h2>Line changes</h2><p id="text-diff-summary">Run a comparison to see changes.</p></div></div>
      <div id="text-diff-results"></div>
    </section>`;

  function createDiff(left, right, normalize) {
    let prefix = 0, suffix = 0;
    const common = Math.min(left.length,right.length);
    while (prefix < common && normalize(left[prefix]) === normalize(right[prefix])) prefix++;
    while (suffix < common - prefix && normalize(left[left.length-1-suffix]) === normalize(right[right.length-1-suffix])) suffix++;
    const same = (a,b) => ({type:"same",left:left[a],right:right[b],leftNumber:a+1,rightNumber:b+1});
    const leading = Array.from({length:prefix}, (_,i) => same(i,i));
    const trailing = Array.from({length:suffix}, (_,i) => same(left.length-suffix+i,right.length-suffix+i));
    left = left.slice(prefix,left.length-suffix);
    right = right.slice(prefix,right.length-suffix);
    const leftComparable = left.map(normalize);
    const rightComparable = right.map(normalize);
    if (left.length * right.length > 2_000_000) {
      throw new Error("The changed region is too large to compare. Split it into smaller sections.");
    }
    const rows = Array.from({ length: left.length + 1 }, () => new Uint32Array(right.length + 1));
    for (let i = left.length - 1; i >= 0; i -= 1) {
      for (let j = right.length - 1; j >= 0; j -= 1) {
        rows[i][j] = leftComparable[i] === rightComparable[j] ? rows[i + 1][j + 1] + 1 : Math.max(rows[i + 1][j], rows[i][j + 1]);
      }
    }
    const result = [];
    let i = 0;
    let j = 0;
    while (i < left.length || j < right.length) {
      if (i < left.length && j < right.length && leftComparable[i] === rightComparable[j]) {
        result.push({ type: "same", left: left[i], right: right[j], leftNumber: i + 1, rightNumber: j + 1 });
        i += 1;
        j += 1;
      } else if (j < right.length && (i === left.length || rows[i][j + 1] >= rows[i + 1][j])) {
        result.push({ type: "added", left: "", right: right[j], leftNumber: "", rightNumber: j + 1 });
        j += 1;
      } else {
        result.push({ type: "removed", left: left[i], right: "", leftNumber: i + 1, rightNumber: "" });
        i += 1;
      }
    }
    for (const row of result) { if (row.leftNumber) row.leftNumber += prefix; if (row.rightNumber) row.rightNumber += prefix; }
    return leading.concat(result,trailing);
  }

  function run() {
    try {
      const left = byId("text-left").value.split("\n");
      const right = byId("text-right").value.split("\n");
      const normalize = byId("ignore-space").checked ? (line) => line.trim() : (line) => line;
      const diff = createDiff(left, right, normalize);
      const changed = diff.filter((row) => row.type !== "same");
      const results = byId("text-diff-results");
      results.replaceChildren();
      const wrapper = document.createElement("div");
      wrapper.className = "result-table-wrap";
      const table = document.createElement("table");
      table.className = "result-table";
      table.innerHTML = "<thead><tr><th>Old</th><th>Original line</th><th>New</th><th>Updated line</th></tr></thead>";
      const body = document.createElement("tbody");
      diff.forEach((entry) => {
        const row = document.createElement("tr");
        if (entry.type !== "same") row.className = `change-${entry.type}`;
        [entry.leftNumber, entry.left, entry.rightNumber, entry.right].forEach((value, index) => {
          const cell = document.createElement("td");
          cell.textContent = value;
          if (index === 1 || index === 3) cell.style.whiteSpace = "pre-wrap";
          row.append(cell);
        });
        body.append(row);
      });
      table.append(body);
      wrapper.append(table);
      results.append(wrapper);
      const additions = changed.filter((row) => row.type === "added").length;
      const removals = changed.filter((row) => row.type === "removed").length;
      byId("text-diff-summary").textContent = `${additions} added · ${removals} removed · ${diff.length - changed.length} unchanged`;
      setStatus(changed.length ? `Found ${changed.length} changed lines.` : "The texts are identical.", "success");
    } catch (error) {
      setStatus(error.message, "error");
    }
  }

  byId("compare-text").addEventListener("click", run);
  byId("text-diff-sample").addEventListener("click", () => {
    byId("text-left").value = "77 Toolkit\nSmall browser tools\nNo uploads required\nFast and focused";
    byId("text-right").value = "77 Toolkit\nUseful browser tools\nNo uploads required\nPrivate, fast, and focused";
    run();
  });
}

function renderCaseConverter() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Convert text case</h2><p>Works with spaces, punctuation, kebab-case, snake_case, and camelCase input.</p></div></div>
      <label class="field"><span>Input</span><textarea id="case-input" placeholder="make useful browser tools"></textarea></label>
      <div class="toolbar" id="case-actions">
        <button class="button button-primary" data-case="title" type="button">Title Case</button>
        <button class="button" data-case="sentence" type="button">Sentence case</button>
        <button class="button" data-case="upper" type="button">UPPER CASE</button>
        <button class="button" data-case="lower" type="button">lower case</button>
        <button class="button" data-case="camel" type="button">camelCase</button>
        <button class="button" data-case="pascal" type="button">PascalCase</button>
        <button class="button" data-case="snake" type="button">snake_case</button>
        <button class="button" data-case="kebab" type="button">kebab-case</button>
        <button class="button" data-case="constant" type="button">CONSTANT_CASE</button>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <label class="field"><span>Converted text</span><textarea id="case-output" readonly></textarea></label>
      <div class="toolbar"><button class="button" id="copy-case" type="button">Copy result</button><button class="button" id="swap-case" type="button">Use as input</button></div>
    </section>`;

  function words(value) {
    return value
      .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1 $2")
      .replace(/([\p{Ll}\d])([\p{Lu}])/gu, "$1 $2")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .trim()
      .split(/\s+/u)
      .filter(Boolean)
      .map((word) => word.toLocaleLowerCase());
  }

  const converters = {
    upper: (value) => value.toLocaleUpperCase(),
    lower: (value) => value.toLocaleLowerCase(),
    title: (value) => words(value).map((word) => word.charAt(0).toLocaleUpperCase() + word.slice(1)).join(" "),
    sentence: (value) => {
      const result = words(value).join(" ");
      return result ? result.charAt(0).toLocaleUpperCase() + result.slice(1) : "";
    },
    camel: (value) => words(value).map((word, index) => index ? word.charAt(0).toLocaleUpperCase() + word.slice(1) : word).join(""),
    pascal: (value) => words(value).map((word) => word.charAt(0).toLocaleUpperCase() + word.slice(1)).join(""),
    snake: (value) => words(value).join("_"),
    kebab: (value) => words(value).join("-"),
    constant: (value) => words(value).join("_").toLocaleUpperCase(),
  };

  byId("case-actions").addEventListener("click", (event) => {
    const button = event.target.closest("[data-case]");
    if (!button) return;
    const value = byId("case-input").value;
    byId("case-output").value = converters[button.dataset.case](value);
    setStatus(`Converted to ${button.textContent}.`, "success");
  });
  byId("copy-case").addEventListener("click", () => copyText(byId("case-output").value));
  byId("swap-case").addEventListener("click", () => {
    byId("case-input").value = byId("case-output").value;
    byId("case-input").focus();
    setStatus("Result moved to input.", "success");
  });
}

function renderLineProcessor() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Process a list of lines</h2><p>Choose one operation at a time, then chain operations by using the result as input.</p></div></div>
      <label class="field"><span>Input lines</span><textarea id="line-input" placeholder="One item per line…"></textarea></label>
      <div class="control-grid" style="margin-top: 14px">
        <label class="field"><span>Operation</span><select id="line-operation"><option value="trim">Trim every line</option><option value="pipeline">Trim → remove blank lines → deduplicate</option><option value="empty">Remove empty lines</option><option value="dedupe">Remove duplicates</option><option value="sort-asc">Sort A → Z</option><option value="sort-desc">Sort Z → A</option><option value="reverse">Reverse line order</option><option value="number">Add line numbers</option><option value="prefix">Add prefix</option><option value="suffix">Add suffix</option></select></label>
        <label class="field" style="grid-column: span 2"><span>Prefix or suffix value</span><input id="line-affix" type="text" placeholder="Example: - "></label>
        <label class="check-row"><input id="line-case-sensitive" type="checkbox" checked> Case-sensitive</label>
      </div>
      <div class="toolbar">
        <button class="button button-primary" id="process-lines" type="button">Process lines</button>
        <button class="button" id="line-sample" type="button">Load example</button>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <label class="field"><span>Result</span><textarea id="line-output" readonly></textarea></label>
      <div class="toolbar"><button class="button" id="copy-lines" type="button">Copy result</button><button class="button" id="reuse-lines" type="button">Use as input</button></div>
    </section>`;

  function process() {
    const input = byId("line-input").value;
    let lines = input.split("\n");
    const operation = byId("line-operation").value;
    const affix = byId("line-affix").value;
    const sensitive = byId("line-case-sensitive").checked;
    const inputCount = lines.length;
    let nonemptyCount;
    if (operation === "pipeline") { lines = lines.map(line => line.trim()).filter(Boolean); nonemptyCount = lines.length; }
    if (operation === "trim") lines = lines.map((line) => line.trim());
    if (operation === "empty") lines = lines.filter((line) => line.trim());
    if (operation === "dedupe" || operation === "pipeline") {
      const seen = new Set();
      lines = lines.filter((line) => {
        const key = sensitive ? line : line.toLocaleLowerCase();
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    }
    if (operation === "sort-asc" || operation === "sort-desc") {
      const direction = operation === "sort-asc" ? 1 : -1;
      lines = [...lines].sort((left, right) => left.localeCompare(right, undefined, { sensitivity: sensitive ? "variant" : "base", numeric: true }) * direction);
    }
    if (operation === "reverse") lines = [...lines].reverse();
    if (operation === "number") lines = lines.map((line, index) => `${index + 1}. ${line}`);
    if (operation === "prefix") lines = lines.map((line) => `${affix}${line}`);
    if (operation === "suffix") lines = lines.map((line) => `${line}${affix}`);
    byId("line-output").value = lines.join("\n");
    if (operation === "pipeline") { setStatus(`${inputCount} input lines. Trimmed all rows, removed ${inputCount-nonemptyCount} blank and ${nonemptyCount-lines.length} duplicate lines. ${lines.length} remain.`); return; }
    setStatus(`${input.split("\n").length} input lines → ${lines.length} output lines.`, "success");
  }

  byId("process-lines").addEventListener("click", process);
  byId("line-sample").addEventListener("click", () => {
    byId("line-input").value = "  orange\nApple\nbanana\nApple\n\n  pear  ";
    byId("line-operation").value = "trim";
    process();
  });
  byId("copy-lines").addEventListener("click", () => copyText(byId("line-output").value));
  byId("reuse-lines").addEventListener("click", () => {
    byId("line-input").value = byId("line-output").value;
    setStatus("Result moved to input. Choose another operation to continue.", "success");
  });
}

function renderWordCounter() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Live text statistics</h2><p>Counts update as you type. Reading time assumes 200 words per minute.</p></div></div>
      <label class="field"><span>Text</span><textarea id="word-input" style="min-height: 260px" placeholder="Write or paste text here…"></textarea></label>
      <div class="toolbar"><button class="button" id="word-sample" type="button">Load example</button><button class="button" id="word-clear" type="button">Clear</button></div>
    </section>
    <section class="tool-panel panel-divider">
      <div class="stat-grid">
        <div class="metric"><strong id="count-words">0</strong><span>Words</span></div>
        <div class="metric"><strong id="count-characters">0</strong><span>Characters</span></div>
        <div class="metric"><strong id="count-no-spaces">0</strong><span>No spaces</span></div>
        <div class="metric"><strong id="count-lines">0</strong><span>Lines</span></div>
        <div class="metric"><strong id="count-sentences">0</strong><span>Sentences</span></div>
        <div class="metric"><strong id="count-reading">0 min</strong><span>Reading time</span></div>
      </div>
      <div class="panel-heading" style="margin-top: 24px"><div><h2>Most frequent words</h2><p>Common short English words are excluded.</p></div></div>
      <div id="word-frequency"></div><label>Segmentation <select id="word-language"><option value="">English / word groups</option><option value="zh">Chinese</option><option value="ja">Japanese</option><option value="ko">Korean</option></select></label><details><summary>Word segments</summary><p id="segments"></p></details>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>`;

  const stopWords = new Set(["the", "a", "an", "and", "or", "but", "to", "of", "in", "on", "for", "is", "are", "was", "were", "be", "with", "that", "this", "it", "as", "at", "by", "from"]);

  function update() {
    const text = byId("word-input").value;
    const language = byId("word-language").value;
    const words = language && typeof Intl.Segmenter === "function" ? Array.from(new Intl.Segmenter(language,{granularity:"word"}).segment(text)).filter(part => part.isWordLike).map(part => part.segment) : text.match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu) || [];
    byId("segments").textContent = words.join(" · ");
    const sentences = text.trim() ? (text.match(/[^.!?。！？]+[.!?。！？]+|[^.!?。！？]+$/gu) || []).length : 0;
    const lines = text ? text.split("\n").length : 0;
    byId("count-words").textContent = words.length.toLocaleString();
    byId("count-characters").textContent = [...text].length.toLocaleString();
    byId("count-no-spaces").textContent = [...text.replace(/\s/gu, "")].length.toLocaleString();
    byId("count-lines").textContent = lines.toLocaleString();
    byId("count-sentences").textContent = sentences.toLocaleString();
    byId("count-reading").textContent = words.length ? `${Math.max(1, Math.ceil(words.length / 200))} min` : "0 min";

    const frequency = new Map();
    words.forEach((word) => {
      const normalized = word.toLocaleLowerCase();
      if (normalized.length > 2 && !stopWords.has(normalized)) frequency.set(normalized, (frequency.get(normalized) || 0) + 1);
    });
    const common = [...frequency.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0])).slice(0, 10);
    const container = byId("word-frequency");
    container.replaceChildren();
    if (!common.length) {
      container.append(renderEmpty("Add more text to see word frequency."));
      return;
    }
    const list = document.createElement("div");
    list.className = "badge-list";
    common.forEach(([word, count]) => {
      const badge = document.createElement("span");
      badge.className = "result-badge pass";
      badge.textContent = `${word} · ${count}`;
      list.append(badge);
    });
    container.append(list);
  }

  byId("word-language").onchange = update;
  byId("word-input").addEventListener("input", update);
  byId("word-sample").addEventListener("click", () => {
    byId("word-input").value = "77 Toolkit brings focused browser tools together. The tools run locally, load quickly, and help people finish small digital tasks without uploading private content.";
    update();
  });
  byId("word-clear").addEventListener("click", () => {
    byId("word-input").value = "";
    update();
  });
  update();
}

function renderXmlFormatter() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Validate and reshape XML</h2><p>Checks well-formed syntax only. No schema or external resource is loaded.</p></div></div>
      <label class="field"><span>XML document</span><textarea id="xml-input" style="min-height: 280px" spellcheck="false" placeholder='<catalog><tool id="77">XML Formatter</tool></catalog>'></textarea></label>
      <div class="toolbar">
        <button class="button button-primary" id="format-xml" type="button">Validate and format</button>
        <button class="button" id="minify-xml" type="button">Validate and minify</button>
        <label><input type="checkbox" id="compact-indent"> Normalize newline indentation in element-only containers</label>
        <button class="button" id="xml-sample" type="button">Load example</button>
        <button class="button" id="xml-clear" type="button">Clear</button>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <label class="field"><span>Normalized XML</span><textarea id="xml-output" style="min-height: 280px" readonly spellcheck="false"></textarea></label>
      <div class="toolbar"><button class="button" id="copy-xml" type="button">Copy XML</button><button class="button" id="reuse-xml" type="button">Use as input</button></div>
    </section>`;

  function parseXml() {
    const source = byId("xml-input").value.trim();
    if (!source) throw new Error("Paste one complete XML document.");
    if (source.length > 2_000_000) throw new Error("Keep XML below 2 MB for responsive browser processing.");
    const documentNode = new DOMParser().parseFromString(source, "application/xml");
    const parserError = documentNode.querySelector("parsererror");
    if (parserError) {
      const message = parserError.textContent.replace(/\s+/g, " ").trim();
      throw new Error(message.slice(0, 320) || "The document is not well formed.");
    }
    return documentNode;
  }

  function reshapeXml(element, depth, pretty) {
    if (element.getAttribute("xml:space") === "preserve") return;
    const children = [...element.childNodes];
    // Spaces between inline elements can carry meaning. Only treat existing
    // line indentation as layout whitespace in an element-only container.
    if (children.some(node => node.nodeType === Node.CDATA_SECTION_NODE ||
      (node.nodeType === Node.TEXT_NODE && (!byId("compact-indent").checked || !/^\s*$/.test(node.data) || !/[\r\n]/.test(node.data))))) return;
    if (!children.length) return;
    for (const node of children) {
      if (node.nodeType === Node.TEXT_NODE) { node.remove(); continue; }
      if (pretty) element.insertBefore(element.ownerDocument.createTextNode("\n" + "  ".repeat(depth + 1)), node);
      if (node.nodeType === Node.ELEMENT_NODE) reshapeXml(node, depth + 1, pretty);
    }
    if (pretty && element.hasChildNodes()) element.append("\n" + "  ".repeat(depth));
  }

  function convert(mode) {
    try {
      const documentNode = parseXml();
      reshapeXml(documentNode.documentElement, 0, mode === "format");
      const result = new XMLSerializer().serializeToString(documentNode);
      byId("xml-output").value = result;
      const elements = documentNode.getElementsByTagName("*").length;
      setStatus(`Valid, well-formed XML with ${elements.toLocaleString()} element${elements === 1 ? "" : "s"}. ${mode === "format" ? "Review whitespace-sensitive content after formatting." : "XML serialized with the selected whitespace settings."}`, "success");
    } catch (error) {
      byId("xml-output").value = "";
      setStatus(`XML error: ${error.message}`, "error");
    }
  }

  byId("format-xml").addEventListener("click", () => convert("format"));
  byId("minify-xml").addEventListener("click", () => convert("minify"));
  byId("xml-sample").addEventListener("click", () => {
    byId("xml-input").value = '<?xml version="1.0" encoding="UTF-8"?>\n<catalog xmlns="https://77toolkit.com/catalog"><tool id="77" local="true"><name>XML Formatter</name><tags><tag>validate</tag><tag>format</tag></tags></tool></catalog>';
    convert("format");
  });
  byId("xml-clear").addEventListener("click", () => {
    byId("xml-input").value = "";
    byId("xml-output").value = "";
    setStatus("");
  });
  byId("copy-xml").addEventListener("click", () => copyText(byId("xml-output").value));
  byId("reuse-xml").addEventListener("click", () => {
    byId("xml-input").value = byId("xml-output").value;
    setStatus("Result moved to input.", "success");
  });
}

function renderCronInspector() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Inspect a five-field cron schedule</h2><p>Field order: minute · hour · day of month · month · day of week.</p></div></div>
      <label class="field"><span>Cron expression</span><input id="cron-input" type="text" value="15 9 * * 1-5" spellcheck="false" autocomplete="off"></label>
      <label class="field">Start from (local, optional)<input type="datetime-local" id="cron-start"></label>
      <div class="toolbar">
        <button class="button button-primary" id="inspect-cron" type="button">Inspect schedule</button>
        <button class="button" id="cron-weekdays" type="button">Weekday example</button>
        <button class="button" id="cron-monthly" type="button">Monthly example</button>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <div class="panel-heading"><div><h2>Field interpretation</h2><p id="cron-timezone">Upcoming runs use this device's timezone.</p></div></div>
      <div id="cron-fields"></div>
      <div class="panel-heading" style="margin-top: 24px"><div><h2>Next five matching minutes</h2><p>Preview searches up to 32 years and does not model retries or missed runs.</p></div></div>
      <div id="cron-runs"></div>
    </section>`;

  const monthNames = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
  const weekdayNames = { SUN: 0, MON: 1, TUE: 2, WED: 3, THU: 4, FRI: 5, SAT: 6 };
  const weekdayLabels = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const monthLabels = ["", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  function parseValue(token, definition) {
    const upper = token.toUpperCase();
    const mapped = definition.aliases?.[upper];
    const value = mapped ?? Number(upper);
    if (!Number.isInteger(value) || value < definition.min || value > definition.max) {
      throw new Error(`${definition.label} contains invalid value "${token}".`);
    }
    return value;
  }

  function parseField(source, definition) {
    if (!source || /[?LW#]/i.test(source)) throw new Error(`${definition.label} uses unsupported syntax.`);
    const values = new Set();
    for (const segment of source.split(",")) {
      if (!segment) throw new Error(`${definition.label} contains an empty list item.`);
      const parts = segment.split("/");
      if (parts.length > 2) throw new Error(`${definition.label} contains an invalid step.`);
      const step = parts[1] === undefined ? 1 : Number(parts[1]);
      if (!Number.isInteger(step) || step < 1) throw new Error(`${definition.label} step must be a positive integer.`);
      const base = parts[0];
      let start;
      let end;
      if (base === "*") {
        start = definition.min;
        end = definition.max;
      } else if (base.includes("-")) {
        const range = base.split("-");
        if (range.length !== 2) throw new Error(`${definition.label} contains an invalid range.`);
        start = parseValue(range[0], definition);
        end = parseValue(range[1], definition);
        if (start > end) throw new Error(`${definition.label} range must run from lower to higher.`);
      } else {
        start = parseValue(base, definition);
        end = parts[1] === undefined ? start : definition.max;
      }
      for (let value = start; value <= end; value += step) {
        values.add(definition.normalize ? definition.normalize(value) : value);
      }
    }
    return { source, values, wildcard: source === "*" };
  }

  function listValues(field, labels) {
    const values = [...field.values].sort((left, right) => left - right);
    return values.map((value) => labels?.[value] ?? String(value)).join(", ");
  }

  function parseExpression() {
    const parts = byId("cron-input").value.trim().replace(/\s+/g, " ").split(" ");
    if (parts.length !== 5) throw new Error(`Expected 5 fields, found ${parts.length}. Seconds and year fields are not supported.`);
    const definitions = [
      { label: "Minute", min: 0, max: 59 },
      { label: "Hour", min: 0, max: 23 },
      { label: "Day of month", min: 1, max: 31 },
      { label: "Month", min: 1, max: 12, aliases: monthNames },
      { label: "Day of week", min: 0, max: 7, aliases: weekdayNames, normalize: (value) => value === 7 ? 0 : value },
    ];
    return definitions.map((definition, index) => ({ ...definition, ...parseField(parts[index], definition) }));
  }

  function dateMatches(date, fields) {
    const [, , dayOfMonth, month, dayOfWeek] = fields;
    if (!month.values.has(date.getMonth() + 1)) return false;
    const monthDayMatches = dayOfMonth.values.has(date.getDate());
    const weekDayMatches = dayOfWeek.values.has(date.getDay());
    const dayMatches = dayOfMonth.wildcard && dayOfWeek.wildcard
      ? true
      : dayOfMonth.wildcard
        ? weekDayMatches
        : dayOfWeek.wildcard
          ? monthDayMatches
          : monthDayMatches || weekDayMatches;
    return dayMatches;
  }

  function upcomingRuns(fields, start, end) {
    const runs = [];
    const candidate = new Date(start);
    candidate.setHours(0,0,0,0);
    const sorted = field => [...field.values].sort((a,b) => a-b);
    const hours = sorted(fields[1]), minutes = sorted(fields[0]);
    while (candidate < end && runs.length < 5) {
      if (!fields[3].values.has(candidate.getMonth()+1)) { candidate.setMonth(candidate.getMonth()+1,1); continue; }
      if (dateMatches(candidate,fields)) {
        const tomorrow = new Date(candidate);
        tomorrow.setDate(candidate.getDate() + 1);
        const repeatedMinutes = tomorrow.getTimezoneOffset() - candidate.getTimezoneOffset();
        const today = [];
        for (const hour of hours) for (const minute of minutes) {
          const instant = new Date(candidate);
          instant.setHours(hour,minute,0,0);
          if (instant.getHours() !== hour || instant.getMinutes() !== minute) continue;
          if (instant > start && instant < end) today.push(instant);
          if (repeatedMinutes > 0) {
            const second = new Date(instant.getTime() + repeatedMinutes * 60000);
            if (second.getHours() === hour && second.getMinutes() === minute && second > start && second < end) today.push(second);
          }
        }
        runs.push(...today.sort((a,b) => a-b).slice(0,5-runs.length));
      }
      candidate.setDate(candidate.getDate()+1);
    }
    return runs;
  }

  function inspect() {
    try {
      const fields = parseExpression();
      const rows = [
        ["Minute", fields[0].wildcard ? "Every minute" : listValues(fields[0])],
        ["Hour", fields[1].wildcard ? "Every hour" : listValues(fields[1])],
        ["Day of month", fields[2].wildcard ? "Every day of month" : listValues(fields[2])],
        ["Month", fields[3].wildcard ? "Every month" : listValues(fields[3], monthLabels)],
        ["Day of week", fields[4].wildcard ? "Every day of week" : listValues(fields[4], weekdayLabels)],
        ["Day-field rule", !fields[2].wildcard && !fields[4].wildcard ? "Day of month OR day of week" : "The restricted day field must match"],
      ];
      const fieldList = document.createElement("dl");
      fieldList.className = "definition-grid";
      rows.forEach(([label, value]) => {
        const wrapper = document.createElement("div");
        const term = document.createElement("dt");
        const detail = document.createElement("dd");
        term.textContent = label;
        detail.textContent = value;
        wrapper.append(term, detail);
        fieldList.append(wrapper);
      });
      byId("cron-fields").replaceChildren(fieldList);

      const start = byId("cron-start").value ? new Date(byId("cron-start").value) : new Date();
      const end = new Date(start); end.setFullYear(start.getFullYear()+32);
      const runs = upcomingRuns(fields,start,end);
      const runList = document.createElement("ol");
      runList.className = "result-list";
      const formatter = new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeStyle: "long" });
      runs.forEach((date) => {
        const item = document.createElement("li");
        const local = document.createElement("strong");
        const iso = document.createElement("code");
        local.textContent = formatter.format(date);
        iso.textContent = date.toISOString();
        item.append(local, iso);
        runList.append(item);
      });
      byId("cron-runs").replaceChildren(runs.length ? runList : renderEmpty("No matching minute was found within the search window."));
      const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || "device local timezone";
      byId("cron-timezone").textContent = `Search from ${start.toLocaleString()} to ${end.toLocaleString()} in ${timezone}. Confirm the production scheduler's timezone and cron dialect.`;
      setStatus(`Valid five-field expression. ${runs.length} upcoming run${runs.length === 1 ? "" : "s"} found.`, "success");
    } catch (error) {
      byId("cron-fields").replaceChildren();
      byId("cron-runs").replaceChildren();
      setStatus(`Cron error: ${error.message}`, "error");
    }
  }

  byId("inspect-cron").addEventListener("click", inspect);
  byId("cron-weekdays").addEventListener("click", () => {
    byId("cron-input").value = "15 9 * * MON-FRI";
    inspect();
  });
  byId("cron-monthly").addEventListener("click", () => {
    byId("cron-input").value = "0 8 1 * *";
    inspect();
  });
  inspect();
}

function renderPasswordGenerator() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Generate independent random passwords</h2><p>Use a password manager's built-in generator when available.</p></div></div>
      <div class="control-grid">
        <label class="field"><span>Length (8–128)</span><input id="password-length" type="number" min="8" max="128" value="20"></label>
        <label class="field"><span>Quantity (1–20)</span><input id="password-count" type="number" min="1" max="20" value="5"></label>
        <label class="check-row"><input id="password-lower" type="checkbox" checked> Lowercase</label>
        <label class="check-row"><input id="password-upper" type="checkbox" checked> Uppercase</label>
        <label class="check-row"><input id="password-numbers" type="checkbox" checked> Numbers</label>
        <label class="check-row"><input id="password-symbols" type="checkbox" checked> Symbols</label>
        <label class="check-row"><input id="password-required" type="checkbox" checked> Require every selected group</label>
        <label class="check-row"><input id="password-ambiguous" type="checkbox" checked> Exclude ambiguous characters</label>
      </div>
      <div class="toolbar">
        <button class="button button-primary" id="generate-passwords" type="button">Generate passwords</button>
        <button class="button" id="copy-passwords" type="button">Copy all</button>
        <button class="button" id="clear-passwords" type="button">Clear</button>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <label class="field"><span>Generated passwords</span><textarea id="password-output" style="min-height: 230px" readonly spellcheck="false" autocomplete="off"></textarea></label>
      <p class="status-message">Generated values are not saved by 77 Toolkit. Clipboard managers and browser extensions may still retain copied text.</p>
    </section>`;

  const groups = [
    ["password-lower", "abcdefghijklmnopqrstuvwxyz"],
    ["password-upper", "ABCDEFGHIJKLMNOPQRSTUVWXYZ"],
    ["password-numbers", "0123456789"],
    ["password-symbols", "!@#$%^&*()-_=+[]{};:,.?/"],
  ];
  const ambiguous = new Set("Il1O0o|`'\"()[]{}".split(""));

  function secureIndex(length) {
    if (length < 1 || length > 256) throw new Error("Character set size is unsupported.");
    const ceiling = 256 - (256 % length);
    const bytes = new Uint8Array(1);
    do crypto.getRandomValues(bytes); while (bytes[0] >= ceiling);
    return bytes[0] % length;
  }

  function pick(characters) {
    return characters[secureIndex(characters.length)];
  }

  function shuffle(characters) {
    for (let index = characters.length - 1; index > 0; index -= 1) {
      const replacement = secureIndex(index + 1);
      [characters[index], characters[replacement]] = [characters[replacement], characters[index]];
    }
    return characters;
  }

  function generate() {
    try {
      const length = byId("password-length").valueAsNumber;
      if (!Number.isInteger(length) || length < 8 || length > 128) throw new Error("Length must be a whole number from 8 to 128.");
      const count = byId("password-count").valueAsNumber;
      if (!Number.isInteger(count) || count < 1 || count > 20) throw new Error("Quantity must be a whole number from 1 to 20.");
      byId("password-length").value = length;
      byId("password-count").value = count;
      const selected = groups
        .filter(([id]) => byId(id).checked)
        .map(([, characters]) => byId("password-ambiguous").checked ? [...characters].filter((character) => !ambiguous.has(character)).join("") : characters);
      if (!selected.length) throw new Error("Select at least one character group.");
      if (byId("password-required").checked && length < selected.length) throw new Error("Length must be at least the number of required groups.");
      const alphabet = [...new Set(selected.join(""))].join("");
      const passwords = Array.from({ length: count }, () => {
        const characters = byId("password-required").checked ? selected.map((characterSet) => pick(characterSet)) : [];
        while (characters.length < length) characters.push(pick(alphabet));
        return shuffle(characters).join("");
      });
      byId("password-output").value = passwords.join("\n");
      const estimate = Math.floor(length * Math.log2(alphabet.length));
      setStatus(`Generated ${count} password${count === 1 ? "" : "s"} with approximately ${estimate} bits of selection-space entropy before composition constraints.`, "success");
    } catch (error) {
      byId("password-output").value = "";
      setStatus(`Password error: ${error.message}`, "error");
    }
  }

  for (const id of ["password-length","password-count"]) byId(id).oninput = () => { byId("password-output").value = ""; setStatus(""); };
  byId("generate-passwords").addEventListener("click", generate);
  byId("copy-passwords").addEventListener("click", () => copyText(byId("password-output").value, "Passwords copied. Store them securely and clear clipboard history where appropriate."));
  byId("clear-passwords").addEventListener("click", () => {
    byId("password-output").value = "";
    setStatus("Generated values cleared from this page.", "success");
  });
  generate();
}

function renderDateCalculator() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Difference between two dates</h2><p>Date-only arithmetic avoids daylight-saving clock shifts.</p></div></div>
      <div class="input-grid">
        <label class="field"><span>Start date</span><input id="date-start" type="date" min="0100-01-01" max="9999-12-31"></label>
        <label class="field"><span>End date</span><input id="date-end" type="date" min="0100-01-01" max="9999-12-31"></label>
      </div>
      <div class="toolbar"><button class="button button-primary" id="calculate-date-difference" type="button">Calculate difference</button><button class="button" id="date-difference-sample" type="button">Load example</button></div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
      <div class="stat-grid" style="margin-top: 18px">
        <div class="metric"><strong id="date-total-days">—</strong><span>Elapsed days</span></div>
        <div class="metric"><strong id="date-inclusive-days">—</strong><span>Inclusive dates</span></div>
        <div class="metric"><strong id="date-weekdays">—</strong><span>Weekdays after start</span></div>
        <div class="metric"><strong id="date-weeks-days">—</strong><span>Weeks + days</span></div>
      </div>
    </section>
    <section class="tool-panel panel-divider">
      <div class="panel-heading"><div><h2>Add or subtract calendar units</h2><p>Month and year results clamp to the last valid day when needed.</p></div></div>
      <div class="control-grid">
        <label class="field"><span>Starting date</span><input id="date-base" type="date" min="0100-01-01" max="9999-12-31"></label>
        <label class="field"><span>Operation</span><select id="date-operation"><option value="add">Add</option><option value="subtract">Subtract</option></select></label>
        <label class="field"><span>Quantity</span><input id="date-quantity" type="number" min="0" max="100000" value="1"></label>
        <label class="field"><span>Unit</span><select id="date-unit"><option value="days">Days</option><option value="workdays">Workdays (Mon–Fri, after start)</option><option value="weeks">Weeks</option><option value="months">Months</option><option value="years">Years</option></select></label>
      </div>
      <div class="toolbar"><button class="button button-primary" id="calculate-date-result" type="button">Calculate date</button></div>
      <div class="metric" style="margin-top: 18px"><strong id="date-result">—</strong><span id="date-result-detail">Result date</span></div>
    </section>`;

  const dayMilliseconds = 86_400_000;

  function parseDate(id) {
    const value = byId(id).value;
    const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!match) throw new Error("Choose complete dates.");
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const date = new Date(0);
    date.setUTCHours(0, 0, 0, 0);
    date.setUTCFullYear(year, month, day);
    if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month || date.getUTCDate() !== day) throw new Error(`Invalid date: ${value}.`);
    return date;
  }

  function isoDate(date) {
    return date.toISOString().slice(0, 10);
  }

  function longDate(date) {
    return new Intl.DateTimeFormat(undefined, { dateStyle: "full", timeZone: "UTC" }).format(date);
  }

  function countWeekdays(start, end) {
    const direction = Math.sign(end.getTime() - start.getTime());
    if (!direction) return 0;
    const rangeStart = direction > 0 ? start.getTime() + dayMilliseconds : end.getTime();
    const rangeEnd = direction > 0 ? end.getTime() : start.getTime() - dayMilliseconds;
    const totalDays = Math.floor((rangeEnd - rangeStart) / dayMilliseconds) + 1;
    const fullWeeks = Math.floor(totalDays / 7);
    let weekdays = fullWeeks * 5;
    const remainder = totalDays % 7;
    const firstDay = new Date(rangeStart).getUTCDay();
    for (let offset = 0; offset < remainder; offset += 1) {
      const weekDay = (firstDay + offset) % 7;
      if (weekDay !== 0 && weekDay !== 6) weekdays += 1;
    }
    return weekdays * direction;
  }

  function calculateDifference() {
    try {
      const start = parseDate("date-start");
      const end = parseDate("date-end");
      const difference = Math.round((end - start) / dayMilliseconds);
      const absolute = Math.abs(difference);
      byId("date-total-days").textContent = difference.toLocaleString();
      byId("date-inclusive-days").textContent = (difference === 0 ? 1 : Math.sign(difference) * (absolute + 1)).toLocaleString();
      byId("date-weekdays").textContent = countWeekdays(start, end).toLocaleString();
      byId("date-weeks-days").textContent = `${difference < 0 ? "−" : ""}${Math.floor(absolute / 7)}w ${absolute % 7}d`;
      setStatus(`${longDate(start)} to ${longDate(end)}. Weekdays exclude Saturday and Sunday but not holidays.`, "success");
    } catch (error) {
      setStatus(`Date error: ${error.message}`, "error");
    }
  }

  function calculateResult() {
    try {
      const base = parseDate("date-base");
      const quantity = Number(byId("date-quantity").value);
      if (!Number.isInteger(quantity) || quantity < 0 || quantity > 100000) throw new Error("Quantity must be a whole number from 0 to 100,000.");
      const direction = byId("date-operation").value === "subtract" ? -1 : 1;
      const amount = quantity * direction;
      const unit = byId("date-unit").value;
      let result;
      let clamped = false;
      if (unit === "workdays") {
        result = new Date(base);
        for (let remaining = quantity; remaining > 0;) {
          result.setUTCDate(result.getUTCDate() + direction);
          if (![0,6].includes(result.getUTCDay())) remaining--;
        }
      } else if (unit === "days" || unit === "weeks") {
        result = new Date(base.getTime() + amount * (unit === "weeks" ? 7 : 1) * dayMilliseconds);
      } else {
        const originalDay = base.getUTCDate();
        const monthOffset = unit === "months" ? amount : amount * 12;
        const targetIndex = base.getUTCFullYear() * 12 + base.getUTCMonth() + monthOffset;
        const year = Math.floor(targetIndex / 12);
        const month = ((targetIndex % 12) + 12) % 12;
        const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
        const day = Math.min(originalDay, lastDay);
        clamped = day !== originalDay;
        result = new Date(0);
        result.setUTCHours(0, 0, 0, 0);
        result.setUTCFullYear(year, month, day);
      }
      if (!Number.isFinite(result.getTime()) || result.getUTCFullYear() < 100 || result.getUTCFullYear() > 9999) throw new Error("Result must stay between years 0100 and 9999.");
      byId("date-result").textContent = isoDate(result);
      byId("date-result-detail").textContent = `${longDate(result)}${clamped ? " · clamped to target month end" : ""}`;
    } catch (error) {
      byId("date-result").textContent = "—";
      byId("date-result-detail").textContent = error.message;
    }
  }

  const today = new Date();
  const todayUtc = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  byId("date-start").value = isoDate(todayUtc);
  byId("date-end").value = isoDate(new Date(todayUtc.getTime() + 30 * dayMilliseconds));
  byId("date-base").value = isoDate(todayUtc);
  byId("calculate-date-difference").addEventListener("click", calculateDifference);
  byId("date-difference-sample").addEventListener("click", () => {
    byId("date-start").value = "2026-01-31";
    byId("date-end").value = "2026-03-02";
    byId("date-base").value = "2026-01-31";
    byId("date-quantity").value = "1";
    byId("date-unit").value = "months";
    calculateDifference();
    calculateResult();
  });
  byId("calculate-date-result").addEventListener("click", calculateResult);
  calculateDifference();
  calculateResult();
}

function renderMarkdownPreview() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Preview a safe Markdown subset</h2><p>Raw HTML remains text. Tables, nested lists, and plugins are not supported.</p></div></div>
      <label class="field"><span>Markdown</span><textarea id="markdown-input" style="min-height: 300px" spellcheck="true" placeholder="# Heading&#10;&#10;Write **strong text** and a [safe link](https://example.com)."></textarea></label>
      <div class="toolbar">
        <button class="button button-primary" id="render-markdown" type="button">Render preview</button>
        <button class="button" id="markdown-sample" type="button">Load example</button>
        <button class="button" id="markdown-clear" type="button">Clear</button>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <div class="output-grid">
        <div class="field"><span>Preview</span><div class="markdown-preview" id="markdown-preview"></div></div>
        <label class="field"><span>Generated HTML</span><textarea id="markdown-html" style="min-height: 300px" readonly spellcheck="false"></textarea></label>
      </div>
      <div class="toolbar"><button class="button" id="copy-markdown-html" type="button">Copy HTML</button></div>
    </section>`;

  function safeHref(value) {
    const trimmed = value.trim();
    if (/^(?:\/(?!\/)|\.{1,2}\/|#)/.test(trimmed)) return trimmed;
    try {
      const url = new URL(trimmed);
      return ["http:", "https:", "mailto:"].includes(url.protocol) ? trimmed : null;
    } catch {
      return null;
    }
  }

  function appendInline(parent, source) {
    const pattern = /(`[^`\n]+`|\*\*[^*\n]+\*\*|__[^_\n]+__|\[[^\]\n]+\]\([^\s)\n]+\)|\*[^*\n]+\*|_[^_\n]+_)/g;
    let cursor = 0;
    for (const match of source.matchAll(pattern)) {
      parent.append(document.createTextNode(source.slice(cursor, match.index)));
      const token = match[0];
      if (token.startsWith("`")) {
        const code = document.createElement("code");
        code.textContent = token.slice(1, -1);
        parent.append(code);
      } else if (token.startsWith("**") || token.startsWith("__")) {
        const strong = document.createElement("strong");
        strong.textContent = token.slice(2, -2);
        parent.append(strong);
      } else if (token.startsWith("[")) {
        const parts = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        const href = safeHref(parts[2]);
        if (href) {
          const link = document.createElement("a");
          link.textContent = parts[1];
          link.href = href;
          link.rel = "noreferrer";
          parent.append(link);
        } else {
          parent.append(document.createTextNode(parts[1]));
        }
      } else {
        const emphasis = document.createElement("em");
        emphasis.textContent = token.slice(1, -1);
        parent.append(emphasis);
      }
      cursor = match.index + token.length;
    }
    parent.append(document.createTextNode(source.slice(cursor)));
  }

  function isBlockStart(line) {
    return /^(?:#{1,6}\s+|```|>\s?| {0,3}(?:[-+*]\s+|\d+\.\s+)| {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$)/.test(line);
  }

  function parseMarkdown(source) {
    const lines = source.replace(/\r\n?/g, "\n").split("\n");
    const fragment = document.createDocumentFragment();
    let index = 0;
    while (index < lines.length) {
      const line = lines[index];
      if (!line.trim()) {
        index += 1;
        continue;
      }
      const cells = row => row.trim().replace(/^\||\|$/g,"").split(/(?<!\\)\|/).map(cell => cell.trim().replace(/\\\|/g,"|"));
      if (line.includes("|") && lines[index+1]?.includes("|") && cells(lines[index+1]).every(cell => /^:?-{3,}:?$/.test(cell))) {
        const table = document.createElement("table");
        const headers = cells(line);
        const header = table.createTHead().insertRow();
        for (const value of headers) { const th = document.createElement("th"); th.textContent=value; header.append(th); }
        index += 2;
        const body = table.createTBody();
        while (index < lines.length && lines[index].includes("|")) {
          const row = body.insertRow();
          const values = cells(lines[index++]);
          headers.forEach((_,column) => { row.insertCell().textContent = values[column] || ""; });
        }
        fragment.append(table);
        continue;
      }
      const fence = line.match(/^```([\w-]*)\s*$/);
      if (fence) {
        index += 1;
        const codeLines = [];
        while (index < lines.length && !/^```\s*$/.test(lines[index])) {
          codeLines.push(lines[index]);
          index += 1;
        }
        if (index < lines.length) index += 1;
        const pre = document.createElement("pre");
        const code = document.createElement("code");
        code.textContent = codeLines.join("\n");
        if (fence[1]) code.dataset.language = fence[1];
        pre.append(code);
        fragment.append(pre);
        continue;
      }
      const heading = line.match(/^(#{1,6})\s+(.+)$/);
      if (heading) {
        const element = document.createElement(`h${heading[1].length}`);
        appendInline(element, heading[2]);
        fragment.append(element);
        index += 1;
        continue;
      }
      if (/^ {0,3}(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
        fragment.append(document.createElement("hr"));
        index += 1;
        continue;
      }
      if (/^>\s?/.test(line)) {
        const quoteLines = [];
        while (index < lines.length && /^>\s?/.test(lines[index])) {
          quoteLines.push(lines[index].replace(/^>\s?/, ""));
          index += 1;
        }
        const quote = document.createElement("blockquote");
        appendInline(quote, quoteLines.join(" "));
        fragment.append(quote);
        continue;
      }
      const listMatch = line.match(/^ {0,3}([-+*]|\d+\.)\s+(.+)$/);
      if (listMatch) {
        const ordered = /\d+\./.test(listMatch[1]);
        const list = document.createElement(ordered ? "ol" : "ul");
        while (index < lines.length) {
          const itemMatch = lines[index].match(/^ {0,3}([-+*]|\d+\.)\s+(.+)$/);
          if (!itemMatch || /\d+\./.test(itemMatch[1]) !== ordered) break;
          const item = document.createElement("li");
          appendInline(item, itemMatch[2]);
          list.append(item);
          index += 1;
        }
        fragment.append(list);
        continue;
      }
      const paragraphLines = [line.trim()];
      index += 1;
      while (index < lines.length && lines[index].trim() && !isBlockStart(lines[index])) {
        paragraphLines.push(lines[index].trim());
        index += 1;
      }
      const paragraph = document.createElement("p");
      appendInline(paragraph, paragraphLines.join(" "));
      fragment.append(paragraph);
    }
    return fragment;
  }

  function render() {
    const source = byId("markdown-input").value;
    if (source.length > 500_000) {
      setStatus("Keep Markdown below 500 KB for responsive previewing.", "error");
      return;
    }
    const preview = byId("markdown-preview");
    preview.replaceChildren(parseMarkdown(source));
    byId("markdown-html").value = preview.innerHTML;
    setStatus("Preview rendered without executing raw HTML. Check the result in the destination Markdown engine before publishing.", "success");
  }

  byId("render-markdown").addEventListener("click", render);
  byId("markdown-sample").addEventListener("click", () => {
    byId("markdown-input").value = "# Local-first publishing\n\n77 Toolkit keeps **source text visible** and renders a bounded subset.\n\n## Review checklist\n\n- Confirm the destination dialect\n- Inspect [every link](https://example.com/review)\n- Keep `<script>` tags as text\n\n> A preview is not a production sanitization policy.\n\n```js\nconst local = true;\n```\n";
    render();
  });
  byId("markdown-clear").addEventListener("click", () => {
    byId("markdown-input").value = "";
    byId("markdown-preview").replaceChildren();
    byId("markdown-html").value = "";
    setStatus("");
  });
  byId("copy-markdown-html").addEventListener("click", () => copyText(byId("markdown-html").value));
  byId("markdown-sample").click();
}

function renderUrlParser() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Inspect an absolute URL</h2><p>The address is parsed locally. This tool never visits the destination.</p></div></div>
      <label class="field"><span>URL</span><textarea id="url-parser-input" spellcheck="false" placeholder="https://example.com:8443/search?q=local+tools&q=privacy#results"></textarea></label>
      <div class="toolbar">
        <button class="button button-primary" id="parse-url" type="button">Parse URL</button>
        <button class="button" id="url-parser-sample" type="button">Load example</button>
        <label><input type="checkbox" id="show-credentials"> Reveal credentials</label><button class="button" id="url-parser-clear" type="button">Clear</button>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <div class="panel-heading"><div><h2>URL components</h2><p>Decoded values should still be treated as untrusted input.</p></div></div>
      <div id="url-components"></div>
      <div class="panel-heading" style="margin-top: 24px"><div><h2>Query parameters</h2><p>Repeated keys are listed as separate entries in source order.</p></div></div>
      <div id="url-query"></div>
    </section>`;

  function createTable(headers, rows) {
    const wrapper = document.createElement("div");
    wrapper.className = "result-table-wrap";
    const table = document.createElement("table");
    table.className = "result-table";
    const head = document.createElement("thead");
    const headRow = document.createElement("tr");
    headers.forEach((label) => {
      const cell = document.createElement("th");
      cell.textContent = label;
      headRow.append(cell);
    });
    head.append(headRow);
    const body = document.createElement("tbody");
    rows.forEach((values) => {
      const row = document.createElement("tr");
      values.forEach((value) => {
        const cell = document.createElement("td");
        const code = document.createElement("code");
        code.textContent = value || "—";
        cell.append(code);
        row.append(cell);
      });
      body.append(row);
    });
    table.append(head, body);
    wrapper.append(table);
    return wrapper;
  }

  function parse() {
    try {
      const value = byId("url-parser-input").value.trim();
      if (!value) throw new Error("Enter a complete URL including http:// or https://.");
      const url = new URL(value);
      const visible = new URL(url);
      if (!byId("show-credentials").checked) { visible.username = ""; visible.password = ""; }
      const componentRows = [
        ["Normalized URL", visible.href],
        ["Scheme", url.protocol],
        ["Origin", url.origin],
        ["Username", visible.username || (url.username ? "(hidden)" : "")],
        ["Password present", url.password ? "Yes — treat this URL as sensitive" : "No"],
        ["Hostname", url.hostname],
        ["Port", url.port || "Default for scheme"],
        ["Path", url.pathname],
        ["Fragment", url.hash ? url.hash.slice(1) : ""],
      ];
      byId("url-components").replaceChildren(createTable(["Component", "Value"], componentRows));
      const queryRows = [...url.searchParams.entries()].map(([key, parameterValue], index) => [String(index + 1), key, parameterValue]);
      byId("url-query").replaceChildren(queryRows.length ? createTable(["#", "Key", "Decoded value"], queryRows) : renderEmpty("This URL has no query parameters."));
      setStatus(`Parsed ${url.hostname} with ${queryRows.length} query ${queryRows.length === 1 ? "entry" : "entries"}.`, "success");
    } catch (error) {
      byId("url-components").replaceChildren();
      byId("url-query").replaceChildren();
      setStatus(`URL error: ${error.message}`, "error");
    }
  }

  byId("show-credentials").onchange = parse;
  byId("url-parser-input").oninput = () => { byId("show-credentials").checked = false; byId("url-components").replaceChildren(); byId("url-query").replaceChildren(); };
  byId("parse-url").addEventListener("click", parse);
  byId("url-parser-sample").addEventListener("click", () => {
    byId("show-credentials").checked = false;
    byId("url-parser-input").value = "https://example.com:8443/search?q=local+tools&q=privacy&return_to=https%3A%2F%2F77toolkit.com%2Fguides%2F#results";
    parse();
  });
  byId("url-parser-clear").addEventListener("click", () => {
    byId("show-credentials").checked = false;
    byId("url-parser-input").value = "";
    byId("url-components").replaceChildren();
    byId("url-query").replaceChildren();
    setStatus("");
  });
}

function renderUrlEncoder() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Encode or decode URL text</h2><p>Use component mode for one parameter value and full-URI mode for an already structured address.</p></div></div>
      <div class="control-grid">
        <label class="field"><span>Mode</span><select id="url-encoding-mode"><option value="component">Single component</option><option value="uri">Complete URI</option><option value="form">Form value (space → +, plus → %2B)</option></select></label>
      </div>
      <label class="field"><span>Input</span><textarea id="url-encoding-input" spellcheck="false" placeholder="reports/July & August"></textarea></label>
      <div class="toolbar">
        <button class="button button-primary" id="encode-url" type="button">Encode</button>
        <button class="button" id="decode-url" type="button">Decode</button>
        <button class="button" id="url-encoding-sample" type="button">Load example</button>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <label class="field"><span>Result</span><textarea id="url-encoding-output" readonly spellcheck="false" placeholder="Encoded or decoded result"></textarea></label>
      <div class="toolbar">
        <button class="button" id="copy-url-result" type="button">Copy result</button>
        <button class="button" id="reuse-url-result" type="button">Use as input</button>
      </div>
    </section>`;

  function convert(direction) {
    try {
      const input = byId("url-encoding-input").value;
      const componentMode = byId("url-encoding-mode").value === "component";
      const form = byId("url-encoding-mode").value === "form";
      const result = form ? (direction === "encode" ? new URLSearchParams([["v",input]]).toString().slice(2) : decodeURIComponent(input.replace(/\+/g," "))) : direction === "encode"
        ? (componentMode ? encodeURIComponent(input) : encodeURI(input))
        : (componentMode ? decodeURIComponent(input) : decodeURI(input));
      byId("url-encoding-output").value = result;
      setStatus(`${direction === "encode" ? "Encoded" : "Decoded"} in ${form ? "form value" : componentMode ? "component" : "full-URI"} mode. Review separators before reuse.`, "success");
    } catch (error) {
      byId("url-encoding-output").value = "";
      setStatus(`Encoding error: ${error.message}`, "error");
    }
  }

  byId("url-encoding-mode").onchange = () => {
    byId("url-encoding-output").value = "";
    setStatus(byId("url-encoding-mode").value === "form" ? "Form values: A B+C → A+B%2BC." : "Spaces encode as %20. A literal + stays a plus when decoding.");
  };
  byId("encode-url").addEventListener("click", () => convert("encode"));
  byId("decode-url").addEventListener("click", () => convert("decode"));
  byId("url-encoding-sample").addEventListener("click", () => {
    byId("url-encoding-mode").value = "component";
    byId("url-encoding-input").value = "reports/July & August + review";
    convert("encode");
  });
  byId("copy-url-result").addEventListener("click", () => copyText(byId("url-encoding-output").value));
  byId("reuse-url-result").addEventListener("click", () => {
    byId("url-encoding-input").value = byId("url-encoding-output").value;
    setStatus("Result moved to input.", "success");
  });
}

function parseCsv(text, separator, blankRecords) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  let touched = false;
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    touched = true;
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        field += character;
      }
    } else if (character === '"' && field === "") {
      quoted = true;
    } else if (character === separator) {
      row.push(field);
      field = "";
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      row.push(field);
      if (blankRecords && /^[\r\n]+$/.test(text.slice(start,index+1))) blankRecords.add(rows.length);
      start = index+1;
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += character;
    }
  }
  if (quoted) throw new Error("A quoted CSV field is not closed.");
  if (touched && (field !== "" || row.length || !/[\r\n]$/.test(text))) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function renderCsvJsonConverter() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Convert CSV and JSON</h2><p>CSV imports use the first row as unique column names. Values remain strings.</p></div></div>
      <div class="control-grid">
        <label class="field"><span>CSV delimiter</span><select id="csv-delimiter"><option value=",">Comma</option><option value=";">Semicolon</option><option value="tab">Tab</option></select></label>
      </div>
      <label class="field"><span>Source data</span><textarea id="csv-json-input" style="min-height: 260px" spellcheck="false" placeholder='name,note&#10;Ada,"local, private"'></textarea></label>
      <div class="toolbar">
        <button class="button button-primary" id="csv-to-json" type="button">CSV → JSON</button>
        <button class="button" id="json-to-csv" type="button">JSON → CSV</button>
        <button class="button" id="csv-json-sample" type="button">Load CSV example</button>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <label class="field"><span>Result</span><textarea id="csv-json-output" style="min-height: 260px" readonly spellcheck="false"></textarea></label>
      <div class="toolbar">
        <button class="button" id="copy-csv-json" type="button">Copy result</button>
        <button class="button" id="reuse-csv-json" type="button">Use as input</button>
      </div>
    </section>`;

  const delimiter = () => byId("csv-delimiter").value === "tab" ? "\t" : byId("csv-delimiter").value;


  function csvToJson() {
    try {
      const blanks = new Set();
      const rows = parseCsv(byId("csv-json-input").value, delimiter(), blanks);
      if (rows.length < 2) throw new Error("CSV needs a header row and at least one data row.");
      const headers = rows[0].map((header) => header.trim());
      if (headers.some((header) => !header)) throw new Error("Every CSV column needs a non-empty header.");
      if (new Set(headers).size !== headers.length) throw new Error("CSV headers must be unique.");
      const records = rows.slice(1).flatMap((row, index) => {
        if (blanks.has(index+1)) return [];
        if (row.length !== headers.length) throw new Error(`Record ${index + 2} (quoted newlines stay in one record) has ${row.length} fields; expected ${headers.length}.`);
        return Object.fromEntries(headers.map((header, column) => [header, row[column]]));
      });
      byId("csv-json-output").value = JSON.stringify(records, null, 2);
      setStatus(`Converted ${records.length} records and ${headers.length} columns. CSV values remain strings.`, "success");
    } catch (error) {
      byId("csv-json-output").value = "";
      setStatus(`CSV error: ${error.message}`, "error");
    }
  }

  function csvCell(value, separator) {
    let text = value == null ? "" : typeof value === "object" ? JSON.stringify(value) : String(value);
    if (text.includes('"')) text = text.replaceAll('"', '""');
    return text.includes(separator) || /["\r\n]/.test(text) ? `"${text}"` : text;
  }

  function jsonToCsv() {
    try {
      const records = JSON.parse(byId("csv-json-input").value);
      if (!Array.isArray(records) || !records.length) throw new Error("JSON must be a non-empty array of objects.");
      if (records.some((record) => !record || Array.isArray(record) || typeof record !== "object")) throw new Error("Every array item must be an object.");
      const headers = [...new Set(records.flatMap((record) => Object.keys(record)))];
      if (!headers.length) throw new Error("The objects do not contain any properties.");
      const separator = delimiter();
      const rows = [
        headers.map((header) => csvCell(header, separator)).join(separator),
        ...records.map((record) => headers.map((header) => csvCell(record[header], separator)).join(separator)),
      ];
      const formulaLike = records.some((record) => Object.values(record).some((value) => typeof value === "string" && /^[=+\-@]/.test(value)));
      byId("csv-json-output").value = rows.join("\n");
      setStatus(`Converted ${records.length} records and ${headers.length} columns.${formulaLike ? " Review formula-like cells before opening this file in a spreadsheet." : ""}`, formulaLike ? "info" : "success");
    } catch (error) {
      byId("csv-json-output").value = "";
      setStatus(`JSON error: ${error.message}`, "error");
    }
  }

  byId("csv-to-json").addEventListener("click", csvToJson);
  byId("json-to-csv").addEventListener("click", jsonToCsv);
  byId("csv-json-sample").addEventListener("click", () => {
    byId("csv-delimiter").value = ",";
    byId("csv-json-input").value = 'name,note,code\nAda,"local, private",007\nLin,"line one\nline two",042';
    csvToJson();
  });
  byId("copy-csv-json").addEventListener("click", () => copyText(byId("csv-json-output").value));
  byId("reuse-csv-json").addEventListener("click", () => {
    byId("csv-json-input").value = byId("csv-json-output").value;
    setStatus("Result moved to input. Choose the opposite conversion to test a round trip.", "success");
  });
}

function renderHtmlEntities() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Encode or decode HTML character references</h2><p>The result is always displayed as text and is never executed as markup.</p></div></div>
      <label class="field"><span>Input</span><textarea id="html-entity-input" spellcheck="false" placeholder="<strong>Tools & privacy</strong>"></textarea></label>
      <div class="toolbar">
        <label><input type="checkbox" id="ascii-entities"> ASCII output (hex entities)</label><button class="button button-primary" id="encode-html-entities" type="button">Encode entities</button>
        <button class="button" id="decode-html-entities" type="button">Decode entities</button>
        <button class="button" id="html-entity-sample" type="button">Load example</button>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <label class="field"><span>Result</span><textarea id="html-entity-output" readonly spellcheck="false"></textarea></label>
      <div class="toolbar"><button class="button" id="copy-html-entities" type="button">Copy result</button><button class="button" id="reuse-html-entities" type="button">Use as input</button></div>
    </section>`;

  function encode() {
    const replacements = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    byId("html-entity-output").value = byId("html-entity-input").value.replace(/[&<>"']/g, (character) => replacements[character]);
    if (byId("ascii-entities").checked) byId("html-entity-output").value = byId("html-entity-output").value.replace(/[^\x00-\x7f]/gu, c => "&#x"+c.codePointAt(0).toString(16)+";");
    setStatus("Encoded HTML-sensitive characters. Confirm the destination context before interpolation.", "success");
  }

  function decode() {
    const textarea = document.createElement("textarea");
    textarea.innerHTML = byId("html-entity-input").value.replaceAll("<", "&lt;");
    byId("html-entity-output").value = textarea.value;
    setStatus("Decoded browser-recognized named and numeric references as plain text.", "success");
  }

  byId("encode-html-entities").addEventListener("click", encode);
  byId("decode-html-entities").addEventListener("click", decode);
  byId("html-entity-sample").addEventListener("click", () => {
    byId("html-entity-input").value = '<strong title="local">Tools & privacy</strong>';
    encode();
  });
  byId("copy-html-entities").addEventListener("click", () => copyText(byId("html-entity-output").value));
  byId("reuse-html-entities").addEventListener("click", () => {
    byId("html-entity-input").value = byId("html-entity-output").value;
    setStatus("Result moved to input.", "success");
  });
}

function renderCssUnitConverter() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>CSS measurement assumptions</h2><p>Set the values that apply to the component before comparing units.</p></div></div>
      <div class="control-grid">
        <label class="field"><span>Value</span><input id="css-unit-value" type="number" value="24" step="any"></label>
        <label class="field"><span>Source unit</span><select id="css-source-unit"><option value="px">px</option><option value="rem">rem</option><option value="em">em</option><option value="vw">vw</option><option value="vh">vh</option></select></label>
        <label class="field"><span>Root font size (px)</span><input id="css-root-size" type="number" value="16" min="0.1" step="any"></label>
        <label class="field"><span>Element font size (px)</span><input id="css-element-size" type="number" value="16" min="0.1" step="any"></label>
        <label class="field"><span>Viewport width (px)</span><input id="css-viewport-width" type="number" value="1440" min="1" step="1"></label>
        <label class="field"><span>Viewport height (px)</span><input id="css-viewport-height" type="number" value="900" min="1" step="1"></label>
      </div>
      <div class="toolbar"><button class="button button-primary" id="convert-css-unit" type="button">Convert units</button><button class="button" id="css-unit-sample" type="button">Reset example</button></div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <div class="stat-grid">
        <div class="metric"><strong id="css-result-px">—</strong><span>px</span></div>
        <div class="metric"><strong id="css-result-rem">—</strong><span>rem</span></div>
        <div class="metric"><strong id="css-result-em">—</strong><span>em</span></div>
        <div class="metric"><strong id="css-result-vw">—</strong><span>vw</span></div>
        <div class="metric"><strong id="css-result-vh">—</strong><span>vh</span></div>
      </div>
    </section>`;

  function cleanNumber(value) {
    return Number(value.toFixed(6)).toLocaleString(undefined, { maximumFractionDigits: 6 });
  }

  function convert() {
    const value = byId("css-unit-value").valueAsNumber;
    const rootSize = byId("css-root-size").valueAsNumber;
    const elementSize = byId("css-element-size").valueAsNumber;
    const viewportWidth = byId("css-viewport-width").valueAsNumber;
    const viewportHeight = byId("css-viewport-height").valueAsNumber;
    if (![value, rootSize, elementSize, viewportWidth, viewportHeight].every(Number.isFinite) || rootSize <= 0 || elementSize <= 0 || viewportWidth <= 0 || viewportHeight <= 0) {
      for (const unit of ["px","rem","em","vw","vh"]) byId("css-result-"+unit).textContent = "—";
      setStatus("Enter a finite value and positive font and viewport sizes.", "error");
      return;
    }
    const source = byId("css-source-unit").value;
    const pixelValue = {
      px: value,
      rem: value * rootSize,
      em: value * elementSize,
      vw: value * viewportWidth / 100,
      vh: value * viewportHeight / 100,
    }[source];
    const results = {
      px: pixelValue,
      rem: pixelValue / rootSize,
      em: pixelValue / elementSize,
      vw: pixelValue / viewportWidth * 100,
      vh: pixelValue / viewportHeight * 100,
    };
    Object.entries(results).forEach(([unit, result]) => {
      byId(`css-result-${unit}`).textContent = cleanNumber(result);
    });
    setStatus(`Converted ${value} ${source} using the stated layout assumptions. Verify computed styles in the real page.`, "success");
  }

  ["css-unit-value", "css-source-unit", "css-root-size", "css-element-size", "css-viewport-width", "css-viewport-height"].forEach((id) => byId(id).addEventListener("input", convert));
  byId("convert-css-unit").addEventListener("click", convert);
  byId("css-unit-sample").addEventListener("click", () => {
    byId("css-unit-value").value = "24";
    byId("css-source-unit").value = "px";
    byId("css-root-size").value = "16";
    byId("css-element-size").value = "16";
    byId("css-viewport-width").value = "1440";
    byId("css-viewport-height").value = "900";
    convert();
  });
  convert();
}

async function decodeImage(file) {
  if (!file || !file.type.startsWith("image/")) throw new Error("Choose a supported image file.");
  if (file.size > 50 * 1024 * 1024) throw new Error("Keep images below 50 MB for reliable browser processing.");
  let image;
  if ("createImageBitmap" in window) {
    image = await createImageBitmap(file, { imageOrientation: "from-image" });
  } else {
    image = await new Promise((resolve, reject) => {
      const element = new Image();
      const url = URL.createObjectURL(file);
      element.onload = () => {
        URL.revokeObjectURL(url);
        resolve(element);
      };
      element.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("The browser could not decode this image."));
      };
      element.src = url;
    });
  }
  const width = image.width || image.naturalWidth;
  const height = image.height || image.naturalHeight;
  if (!width || !height || width * height > 60_000_000) {
    if (typeof image.close === "function") image.close();
    throw new Error("Image dimensions are too large. Keep images below 60 megapixels.");
  }
  return { image, width, height };
}

function renderCanvas(image, width, height, mimeType, layout = "stretch", background = "#ffffff") {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { alpha: mimeType !== "image/jpeg" });
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  if (mimeType === "image/jpeg") {
    context.fillStyle = background;
    context.fillRect(0, 0, width, height);
  }
  if (layout === "contain" || layout === "cover") {
    if (layout === "contain") { context.fillStyle = background; context.fillRect(0,0,width,height); }
    const ratio = (layout === "cover" ? Math.max : Math.min)(width/image.width,height/image.height);
    const w = image.width*ratio, h = image.height*ratio;
    context.drawImage(image,(width-w)/2,(height-h)/2,w,h);
  } else context.drawImage(image, 0, 0, width, height);
  return canvas;
}

function canvasBlob(canvas, mimeType, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("This browser could not encode the requested format.")), mimeType, quality);
  });
}

function mimeDetails(value) {
  const details = {
    jpeg: { mime: "image/jpeg", extension: "jpg" },
    png: { mime: "image/png", extension: "png" },
    webp: { mime: "image/webp", extension: "webp" },
  };
  return details[value] || details.png;
}

function baseFilename(filename) {
  return filename.replace(/\.[^.]+$/, "") || "77toolkit-image";
}

// Keep only measured candidates within the byte ceiling. Try smaller dimensions
// after exhausting the quality range at the original dimensions.
async function fitImage(decoded, mime, ceiling, current, minWidth) {
  let width = decoded.width;
  let height = decoded.height;
  if (minWidth > width) throw new Error("Source width is below the required minimum.");
  for (let attempt = 0; attempt < 32 && current(); attempt++) {
    const canvas = renderCanvas(decoded.image, width, height, mime);
    const encode = async quality => {
      const blob = await canvasBlob(canvas, mime, quality);
      if (!current()) throw new Error("Image settings changed.");
      if (blob.type !== mime) throw new Error("This browser cannot export that format.");
      return blob;
    };
    let candidate = await encode(0.94);
    if (candidate.size <= ceiling) return { blob: candidate, width, height };
    const floor = await encode(0.10);
    if (floor.size <= ceiling) {
      candidate = floor;
      let low = 0.10;
      let high = 0.94;
      for (let step = 0; step < 7; step++) {
        const quality = (low + high) / 2;
        const blob = await encode(quality);
        if (blob.size <= ceiling) { low = quality; candidate = blob; }
        else high = quality;
      }
      return { blob: candidate, width, height };
    }
    if (width === minWidth && (minWidth > 1 || height === 1)) break;
    const scale = Math.min(0.8, Math.sqrt(ceiling / floor.size) * 0.95);
    const nextScale = scale * Math.min(width / decoded.width, height / decoded.height);
    width = Math.max(minWidth, Math.floor(decoded.width * nextScale));
    height = Math.max(1, Math.floor(decoded.height * Math.max(nextScale, minWidth > 1 ? minWidth/decoded.width : 0)));
  }
  throw new Error("No export met this limit at the required dimensions. Try a larger target or smaller minimum width.");
}

function renderImageTransform(mode) {
  const settings = {
    compressor: {
      heading: "Compress an image",
      help: "Choose a quality setting or fit your image under a measured file size. Review the result before downloading.",
      action: "Compress image",
      controls: `
        <label class="field"><span>Output format</span><select id="image-format"><option value="webp">WebP</option><option value="jpeg">JPEG</option></select></label>
        <label class="field"><span>Compression mode</span><select id="image-target"><option value="manual">Manual quality</option><option value="200">200 KB</option><option value="500">500 KB</option><option value="custom">Custom limit</option></select></label>
        <label class="field" id="min-width-field" hidden>Minimum width (optional, px)<input type="number" min="1" id="min-width"></label>
        <label class="field" id="custom-limit" hidden><span>Limit in KB (1 KB = 1,000 bytes)</span><input id="limit-kb" type="number" min="0.001" step="any" value="200"></label>
        <label class="field" id="quality-field" style="grid-column: span 2"><span>Quality</span><div class="range-row"><input id="image-quality" type="range" min="10" max="100" value="78"><span class="range-value" id="quality-value">78%</span></div></label>`,
    },
    resizer: {
      heading: "Resize an image",
      help: "Set exact pixel dimensions and preserve the original aspect ratio when needed.",
      action: "Resize image",
      controls: `
        <label class="field"><span>Width (px)</span><input id="image-width" type="number" min="1" max="16384"></label>
        <label class="field"><span>Height (px)</span><input id="image-height" type="number" min="1" max="16384"></label>
        <label class="field"><span>Output format</span><select id="image-format"><option value="png">PNG</option><option value="jpeg">JPEG</option><option value="webp">WebP</option></select></label>
        <label class="field">Canvas layout<select id="image-layout"><option value="stretch">Resize to dimensions</option><option value="contain">Fit with background</option><option value="cover">Fill with center crop</option></select></label><label class="field">Padding color<input id="padding-color" type="color" value="#ffffff"></label>
        <label class="check-row"><input id="keep-ratio" type="checkbox" checked> Keep aspect ratio</label>`,
    },
    converter: {
      heading: "Convert image format",
      help: "Re-encode a local image as PNG, JPEG, or WebP.",
      action: "Convert image",
      controls: `
        <label class="field"><span>Output format</span><select id="image-format"><option value="png">PNG</option><option value="jpeg">JPEG</option><option value="webp">WebP</option></select></label>
        <label class="field" id="matte-field" hidden>JPEG background<input id="jpeg-matte" type="color" value="#ffffff"></label>
        <label class="field" style="grid-column: span 2"><span>JPEG / WebP quality</span><div class="range-row"><input id="image-quality" type="range" min="10" max="100" value="92"><span class="range-value" id="quality-value">92%</span></div></label>`,
    },
    metadata: {
      heading: "Remove image metadata",
      help: "The image is decoded and rebuilt without EXIF, GPS, camera, or comment fields.",
      action: "Remove metadata",
      controls: `
        <label class="field"><span>Output format</span><select id="image-format"><option value="same">Keep JPEG, PNG, or WebP</option><option value="jpeg">JPEG</option><option value="png">PNG</option><option value="webp">WebP</option></select></label>
        <label class="field" style="grid-column: span 2"><span>JPEG / WebP quality</span><div class="range-row"><input id="image-quality" type="range" min="10" max="100" value="94"><span class="range-value" id="quality-value">94%</span></div></label>`,
    },
  }[mode];

  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>${settings.heading}</h2><p>${settings.help}</p></div></div>
      <label class="drop-zone">
        <div><strong>Choose an image</strong><input class="visually-hidden" id="image-file" type="file" accept="image/*"><p>Click here to select a JPEG, PNG, WebP, or other browser-supported image.</p></div>
      </label>
      <div class="control-grid" style="margin-top: 16px">${settings.controls}</div>
      <div class="toolbar">
        <button class="button button-primary" id="process-image" type="button" disabled>${settings.action}</button>
        <button class="button" id="download-image" type="button" disabled>Download result</button>
      </div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <div class="preview-grid">
        <div class="field"><span>Original</span><div class="image-preview" id="original-preview"><span class="status-message">No image selected</span></div><div class="preview-meta"><span id="original-dimensions">—</span><span id="original-size">—</span></div></div>
        <div class="field"><span>Result</span><div class="image-preview" id="result-preview"><span class="status-message">Process an image to preview the result</span></div><div class="preview-meta"><span id="result-dimensions">—</span><span id="result-size">—</span></div></div>
      </div>
    </section>`;

  const state = { file: null, decoded: null, originalUrl: null, resultUrl: null, blob: null, extension: "png" };
  const quality = byId("image-quality");
  if (quality) {
    quality.addEventListener("input", () => {
      byId("quality-value").textContent = `${quality.value}%`;
    });
  }

  let revision = 0;
  let selection = 0;
  function clearResult() {
    revision++;
    state.blob = null;
    byId("download-image").disabled = true;
    byId("result-preview").replaceChildren();
    byId("result-size").textContent = byId("result-dimensions").textContent = "—";
    if (state.resultUrl) URL.revokeObjectURL(state.resultUrl);
    state.resultUrl = null;
    setStatus("");
  }
  root.querySelector(".control-grid").addEventListener("input", () => {
    clearResult();
    if (mode === "converter") {
      const jpeg = byId("image-format").value === "jpeg";
      byId("matte-field").hidden = !jpeg;
      byId("original-preview").style.background = jpeg ? byId("jpeg-matte").value : "";
    }
    if (mode === "resizer") {
      const layout = byId("image-layout").value;
      byId("keep-ratio").disabled = layout !== "stretch";
      const width = byId("image-width").valueAsNumber, height = byId("image-height").valueAsNumber;
      if (state.decoded && layout !== "stretch" && width > 0 && height > 0) {
        const scale = Math.min(1, 480 / Math.max(width,height));
        const preview = renderCanvas(state.decoded.image, Math.max(1,Math.round(width*scale)), Math.max(1,Math.round(height*scale)), outputDetails().mime, layout, byId("padding-color").value);
        preview.setAttribute("aria-label","Layout preview");
        byId("result-preview").replaceChildren(preview);
      }
    }
    if (mode === "compressor") {
      const target = byId("image-target").value;
      byId("min-width-field").hidden = target === "manual";
      byId("custom-limit").hidden = target !== "custom";
      byId("quality-field").hidden = target !== "manual";
    }
  });

  function outputDetails() {
    const selected = byId("image-format").value;
    if (selected !== "same") return mimeDetails(selected);
    const sourceType = state.file?.type;
    if (sourceType === "image/jpeg") return mimeDetails("jpeg");
    if (sourceType === "image/webp") return mimeDetails("webp");
    return mimeDetails("png");
  }

  function updateResultPreview(blob, width, height) {
    if (state.resultUrl) URL.revokeObjectURL(state.resultUrl);
    state.resultUrl = URL.createObjectURL(blob);
    const image = new Image();
    image.alt = "Processed image preview";
    image.src = state.resultUrl;
    byId("result-preview").replaceChildren(image);
    byId("result-dimensions").textContent = `${width.toLocaleString()} × ${height.toLocaleString()} px`;
    byId("result-size").textContent = formatBytes(blob.size);
    byId("download-image").disabled = false;
  }

  async function chooseFile(file) {
    const request = ++selection;
    clearResult();
    state.decoded?.image.close?.();
    state.decoded = null;
    byId("process-image").disabled = true;
    byId("original-preview").replaceChildren();
    byId("original-dimensions").textContent = byId("original-size").textContent = "—";
    try {
      const decoded = await decodeImage(file);
      if (request !== selection) { decoded.image.close?.(); return; }
      state.decoded = decoded;
      state.file = file;
      state.blob = null;
      if (state.originalUrl) URL.revokeObjectURL(state.originalUrl);
      state.originalUrl = URL.createObjectURL(file);
      const preview = new Image();
      preview.alt = `Preview of ${file.name}`;
      preview.src = state.originalUrl;
      byId("original-preview").replaceChildren(preview);
      byId("original-dimensions").textContent = `${state.decoded.width.toLocaleString()} × ${state.decoded.height.toLocaleString()} px`;
      byId("original-size").textContent = formatBytes(file.size);
      byId("process-image").disabled = false;
      byId("download-image").disabled = true;
      if (mode === "resizer") {
        byId("image-width").value = state.decoded.width;
        byId("image-height").value = state.decoded.height;
      }
      setStatus(`${file.name} is ready.`, "success");
      if (mode === "metadata") { const report = await jpegReport(file); if (request === selection) byId("original-size").textContent = formatBytes(file.size)+" · "+report; }
    } catch (error) {
      if (request === selection) setStatus(error.message, "error");
    }
  }

  byId("image-file").addEventListener("change", (event) => chooseFile(event.target.files[0]));
  const dropZone = document.querySelector(".drop-zone");
  dropZone.addEventListener("dragover", (event) => event.preventDefault());
  dropZone.addEventListener("drop", (event) => {
    event.preventDefault();
    if (event.dataTransfer.files[0]) chooseFile(event.dataTransfer.files[0]);
  });

  if (mode === "resizer") {
    byId("image-width").addEventListener("input", () => {
      if (state.decoded && !byId("keep-ratio").disabled && byId("keep-ratio").checked) byId("image-height").value = Math.max(1, Math.round(Number(byId("image-width").value) * state.decoded.height / state.decoded.width));
    });
    byId("image-height").addEventListener("input", () => {
      if (state.decoded && !byId("keep-ratio").disabled && byId("keep-ratio").checked) byId("image-width").value = Math.max(1, Math.round(Number(byId("image-height").value) * state.decoded.width / state.decoded.height));
    });
  }

  byId("process-image").addEventListener("click", async () => {
    clearResult();
    const request = revision;
    try {
      if (!state.decoded) throw new Error("Choose an image first.");
      const width = mode === "resizer" ? Math.round(Number(byId("image-width").value)) : state.decoded.width;
      const height = mode === "resizer" ? Math.round(Number(byId("image-height").value)) : state.decoded.height;
      if (width < 1 || height < 1 || !Number.isFinite(width + height) || width > 16384 || height > 16384 || width * height > 60_000_000) throw new Error("Output dimensions must be between 1 px and 16,384 px and below 60 megapixels.");
      const details = outputDetails();
      const target = byId("image-target")?.value || "manual";
      if (target !== "manual") {
        const kb = Number(target === "custom" ? byId("limit-kb").value : target);
        const ceiling = Math.floor(kb * 1000);
        if (!Number.isSafeInteger(ceiling) || ceiling < 1) throw new Error("Enter a positive file size in KB (at least one byte).");
        setStatus("Checking encoded sizes…");
        const minWidth = byId("min-width").value === "" ? 1 : byId("min-width").valueAsNumber;
        if (!Number.isSafeInteger(minWidth) || minWidth < 1) throw new Error("Enter a positive whole minimum width.");
        const fit = await fitImage(state.decoded, details.mime, ceiling, () => request === revision, minWidth);
        if (request !== revision) return;
        state.blob = fit.blob;
        state.extension = details.extension;
        updateResultPreview(fit.blob, fit.width, fit.height);
        byId("result-size").textContent = fit.blob.size.toLocaleString() + " bytes";
        setStatus(`Meets ${kb} KB. ${fit.width !== width || fit.height !== height ? "Dimensions reduced. Review the smaller preview before download." : "Original dimensions preserved."}`, "success");
        return;
      }
      const canvas = renderCanvas(state.decoded.image, width, height, details.mime, byId("image-layout")?.value, byId("jpeg-matte")?.value || byId("padding-color")?.value);
      const result = await canvasBlob(canvas, details.mime, quality ? Number(quality.value) / 100 : 0.92);
      if (request !== revision) return;
      state.blob = result;
      state.extension = details.extension;
      updateResultPreview(result, width, height);
      if (mode === "compressor") {
        const saving = (1 - result.size / state.file.size) * 100;
        setStatus(`${formatBytes(state.file.size)} → ${formatBytes(result.size)} (${saving >= 0 ? `${saving.toFixed(1)}% smaller` : `${Math.abs(saving).toFixed(1)}% larger`}).`, saving >= 0 ? "success" : "info");
      } else if (mode === "metadata") {
        const report = await jpegReport(result);
        if (request === revision) setStatus("Export checked. "+report, "success");
      } else {
        setStatus(`Created ${width.toLocaleString()} × ${height.toLocaleString()} ${details.extension.toUpperCase()} image.`, "success");
      }
    } catch (error) {
      if (request === revision) setStatus(error.message, "error");
    }
  });

  byId("download-image").addEventListener("click", () => {
    if (state.blob) downloadBlob(state.blob, `${baseFilename(state.file.name)}-${mode === "metadata" ? "clean" : mode}.${state.extension}`);
  });
  window.addEventListener("pagehide", () => {
    if (state.originalUrl) URL.revokeObjectURL(state.originalUrl);
    if (state.resultUrl) URL.revokeObjectURL(state.resultUrl);
    if (state.decoded && typeof state.decoded.image.close === "function") state.decoded.image.close();
  }, { once: true });
}

function renderContrast() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Choose two colors</h2><p>Contrast is calculated from WCAG relative luminance.</p></div></div>
      <div class="input-grid">
        <label class="field"><span>Foreground / text</span><span class="color-control"><input id="foreground-picker" type="color" value="#17212b"><input id="foreground-value" type="text" value="#17212b" spellcheck="false"></span></label>
        <label class="field"><span>Background</span><span class="color-control"><input id="background-picker" type="color" value="#ffffff"><input id="background-value" type="text" value="#ffffff" spellcheck="false"></span></label>
      </div>
      <label class="field">Text opacity (%)<input id="text-opacity" type="number" min="0" max="100" value="100"></label><output id="mixed-color"></output><div class="toolbar"><button class="button" id="swap-colors" type="button">Swap colors</button></div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>
    <section class="tool-panel panel-divider">
      <div class="output-grid">
        <div class="contrast-sample" id="contrast-sample"><div><strong>Readable text</strong><span>77 Toolkit contrast preview</span></div></div>
        <div>
          <div class="metric"><strong id="contrast-ratio">—</strong><span>Contrast ratio</span></div>
          <div class="badge-list" id="contrast-results"></div>
          <p class="status-message">AA normal text requires 4.5:1; AA large text requires 3:1; AAA normal text requires 7:1.</p>
        </div>
      </div>
    </section>`;

  function normalizeHex(value) {
    let hex = value.trim();
    if (!hex.startsWith("#")) hex = `#${hex}`;
    if (/^#[0-9a-f]{3}$/i.test(hex)) hex = `#${hex.slice(1).split("").map((character) => character.repeat(2)).join("")}`;
    return /^#[0-9a-f]{6}$/i.test(hex) ? hex.toLowerCase() : null;
  }

  function luminance(hex) {
    const channels = [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255).map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  }

  function update() {
    const foreground = normalizeHex(byId("foreground-value").value);
    const background = normalizeHex(byId("background-value").value);
    if (!foreground || !background) {
      setStatus("Enter colors as three- or six-digit hex values.", "error");
      return;
    }
    byId("foreground-picker").value = foreground;
    byId("background-picker").value = background;
    const alpha = byId("text-opacity").valueAsNumber / 100;
    if (!(alpha >= 0 && alpha <= 1)) { byId("contrast-ratio").textContent = "—"; byId("contrast-results").replaceChildren(); byId("mixed-color").textContent = ""; setStatus("Enter opacity from 0 to 100.", "error"); return; }
    const mixed = "#" + [1,3,5].map(i => {
      const fg = parseInt(foreground.slice(i,i+2),16), bg = parseInt(background.slice(i,i+2),16);
      return Math.round(fg*alpha + bg*(1-alpha)).toString(16).padStart(2,"0");
    }).join("");
    byId("mixed-color").textContent = "Composited text: " + mixed;
    const light = Math.max(luminance(mixed), luminance(background));
    const dark = Math.min(luminance(mixed), luminance(background));
    const ratio = (light + 0.05) / (dark + 0.05);
    byId("contrast-ratio").textContent = `${ratio.toFixed(2)} : 1`;
    const sample = byId("contrast-sample");
    sample.style.color = mixed;
    sample.style.backgroundColor = background;
    const tests = [
      ["AA normal", ratio >= 4.5],
      ["AA large", ratio >= 3],
      ["AAA normal", ratio >= 7],
      ["AAA large", ratio >= 4.5],
    ];
    const results = byId("contrast-results");
    results.replaceChildren(...tests.map(([label, pass]) => {
      const badge = document.createElement("span");
      badge.className = `result-badge${pass ? " pass" : ""}`;
      badge.textContent = `${label}: ${pass ? "Pass" : "Fail"}`;
      return badge;
    }));
    setStatus(ratio >= 4.5 ? "This pair passes AA for normal text." : ratio >= 3 ? "This pair passes AA only for large text." : "This pair does not pass AA text contrast.", ratio >= 4.5 ? "success" : "error");
  }

  byId("text-opacity").oninput = update;
  [["foreground-picker", "foreground-value"], ["background-picker", "background-value"]].forEach(([pickerId, valueId]) => {
    byId(pickerId).addEventListener("input", () => {
      byId(valueId).value = byId(pickerId).value;
      update();
    });
    byId(valueId).addEventListener("input", update);
  });
  byId("swap-colors").addEventListener("click", () => {
    const foreground = byId("foreground-value").value;
    byId("foreground-value").value = byId("background-value").value;
    byId("background-value").value = foreground;
    update();
  });
  update();
}

function renderNumberBase() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Convert an integer</h2><p>Exact conversion with BigInt, including values larger than JavaScript's safe integer range.</p></div></div>
      <label class="field"><span>Input integer</span><textarea class="compact-output" id="base-input" spellcheck="false" placeholder="9007199254740993"></textarea></label>
      <div class="control-grid">
        <label class="field"><span>From base (2–36)</span><input id="base-from" type="number" min="2" max="36" step="1" value="10"></label>
        <label class="field"><span>To base (2–36)</span><input id="base-to" type="number" min="2" max="36" step="1" value="16"></label>
      </div>
      <div class="toolbar"><button class="button button-primary" id="base-convert" type="button">Convert</button><button class="button" id="base-swap" type="button">Swap bases</button><button class="button" id="base-example" type="button">Load example</button><button class="button" id="base-clear" type="button">Clear</button></div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
      <label class="field"><span>Converted integer</span><textarea class="compact-output" id="base-output" readonly></textarea></label>
      <div class="toolbar"><button class="button" id="base-copy" type="button" disabled>Copy result</button></div>
      <p class="help-text">Integers only; negative values use a minus sign, not two’s complement. Matching 0b, 0o, and 0x prefixes are accepted.</p>
    </section>`;
  const invalidate = () => { byId("base-output").value = ""; byId("base-copy").disabled = true; setStatus(""); };
  const run = () => {
    invalidate();
    try {
      byId("base-output").value = convertInteger(byId("base-input").value, Number(byId("base-from").value), Number(byId("base-to").value));
      byId("base-copy").disabled = false;
      setStatus("Converted exactly. Leading zeroes are removed.", "success");
    } catch (error) {
      setStatus(error.message, "error");
      if (typeof error.position === "number") {
        const input = byId("base-input"); input.focus(); input.setSelectionRange(error.position,error.position + 1);
      }
    }
  };
  ["base-input", "base-from", "base-to"].forEach((id) => byId(id).addEventListener("input", invalidate));
  byId("base-convert").addEventListener("click", run);
  byId("base-swap").addEventListener("click", () => {
    const output = byId("base-output").value;
    [byId("base-from").value, byId("base-to").value] = [byId("base-to").value, byId("base-from").value];
    if (output) byId("base-input").value = output;
    invalidate();
    if (output) run();
  });
  byId("base-example").addEventListener("click", () => {
    byId("base-input").value = "9007199254740993";
    byId("base-from").value = "10"; byId("base-to").value = "16"; run();
  });
  byId("base-clear").addEventListener("click", () => { byId("base-input").value = ""; invalidate(); byId("base-input").focus(); });
  byId("base-copy").addEventListener("click", () => copyText(byId("base-output").value));
}

function renderJsonString() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Escape or restore a JSON string</h2><p>Escape includes the surrounding double quotes. Unescape requires one complete JSON string literal.</p></div></div>
      <label class="field"><span>Operation</span><select id="string-mode"><option value="escape">Text → JSON string</option><option value="unescape">JSON string → Text</option></select></label>
      <div class="input-grid"><label class="field"><span>Input</span><textarea id="string-input" spellcheck="false"></textarea></label><label class="field"><span>Result</span><textarea id="string-output" readonly></textarea></label></div>
      <div class="toolbar"><button class="button button-primary" id="string-convert" type="button">Convert</button><button class="button" id="string-example" type="button">Load example</button><button class="button" id="string-reverse" disabled>Reverse result</button><button class="button" id="string-clear" type="button">Clear</button><button class="button" id="string-copy" type="button" disabled>Copy result</button></div>
      <details id="previous-string" hidden><summary>Input before reversing</summary><pre></pre></details>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
    </section>`;
  const invalidate = () => { byId("previous-string").hidden = true; byId("string-reverse").disabled = true; byId("string-output").value = ""; byId("string-copy").disabled = true; setStatus(""); };
  const run = () => {
    invalidate();
    try {
      byId("string-output").value = convertJsonString(byId("string-input").value, byId("string-mode").value);
      byId("string-reverse").disabled = false;
      byId("string-copy").disabled = false;
      setStatus("Converted. JSON escaping is not HTML escaping or encryption.", "success");
    } catch (error) { setStatus(error.message, "error"); }
  };
  byId("string-reverse").onclick = () => {
    const previous = byId("string-input").value;
    byId("string-input").value = byId("string-output").value;
    byId("string-mode").value = byId("string-mode").value === "escape" ? "unescape" : "escape";
    run();
    byId("previous-string").querySelector("pre").textContent = previous;
    byId("previous-string").hidden = false;
  };
  byId("string-input").addEventListener("input", invalidate);
  byId("string-mode").addEventListener("change", invalidate);
  byId("string-convert").addEventListener("click", run);
  byId("string-example").addEventListener("click", () => {
    const example = 'Hello "77 Toolkit"!\n你好 👋';
    byId("string-input").value = byId("string-mode").value === "escape" ? example : JSON.stringify(example); run();
  });
  byId("string-clear").addEventListener("click", () => { byId("string-input").value = ""; invalidate(); byId("string-input").focus(); });
  byId("string-copy").addEventListener("click", () => copyText(byId("string-output").value));
}

function renderUtmBuilder() {
  root.innerHTML = `
    <section class="tool-panel">
      <div class="panel-heading"><div><h2>Build a campaign link</h2><p>Existing non-UTM query parameters and the fragment are preserved. No link is fetched or opened.</p></div></div>
      <label class="field"><span>Destination URL</span><input id="utm-url" type="url" placeholder="https://example.com/pricing?plan=team#faq"></label>
      <div class="control-grid">${["source", "medium", "campaign", "term", "content"].map((key) => `<label class="field"><span>${key[0].toUpperCase() + key.slice(1)} ${["term", "content"].includes(key) ? "(optional)" : "(required)"}</span><input id="utm-${key}" type="text" ${["term", "content"].includes(key) ? "" : "required"}></label>`).join("")}</div>
      <div class="toolbar"><button class="button button-primary" id="utm-build" type="button">Build URL</button><button class="button" id="utm-example" type="button">Load example</button><button class="button" id="utm-clear" type="button">Clear</button></div>
      <p class="status-message" id="tool-status" aria-live="polite"></p>
      <label class="field"><span>Campaign URL</span><textarea class="compact-output" id="utm-output" readonly></textarea></label>
      <div class="toolbar"><button class="button" id="utm-copy" type="button" disabled>Copy URL</button></div>
      <p class="help-text">The five standard UTM fields are replaced; blank optional fields are removed. URLs are public: never add passwords or personal information.</p>
    </section>`;
  const keys = ["source", "medium", "campaign", "term", "content"];
  const invalidate = () => { byId("utm-output").value = ""; byId("utm-copy").disabled = true; setStatus(""); };
  const run = () => {
    invalidate();
    try {
      const fields = Object.fromEntries(keys.map((key) => [key, byId(`utm-${key}`).value]));
      byId("utm-output").value = buildCampaignUrl(byId("utm-url").value, fields);
      byId("utm-copy").disabled = false;
      const before = new URL(byId("utm-url").value).searchParams;
      const after = new URL(byId("utm-output").value).searchParams;
      const changes = [];
      for (const key of keys.map(k => "utm_"+k)) {
        const old = before.getAll(key), next = after.getAll(key);
        if (JSON.stringify(old) !== JSON.stringify(next)) changes.push(`${!old.length ? "Added" : !next.length ? "Removed" : "Replaced"} ${key}: ${old.join(", ")} → ${next.join(", ")}`);
      }
      setStatus(changes.join(" · ") || "Campaign parameters unchanged.", "success");
    } catch (error) { setStatus(error.message, "error"); }
  };
  ["url", ...keys].forEach((key) => byId(`utm-${key}`).addEventListener("input", invalidate));
  byId("utm-build").addEventListener("click", run);
  byId("utm-example").addEventListener("click", () => {
    const values = { url: "https://example.com/pricing?plan=team#faq", source: "newsletter", medium: "email", campaign: "autumn launch", term: "", content: "header" };
    Object.entries(values).forEach(([key, value]) => { byId(`utm-${key}`).value = value; }); run();
  });
  byId("utm-clear").addEventListener("click", () => { ["url", ...keys].forEach((key) => { byId(`utm-${key}`).value = ""; }); invalidate(); byId("utm-url").focus(); });
  byId("utm-copy").addEventListener("click", () => copyText(byId("utm-output").value));
}

const renderers = {
  "screenshot-redactor": () => renderRedactor({ root, decodeImage, canvasBlob, downloadBlob, setStatus }),
  "table-diff": () => renderTableDiff({ root, parseCsv, setStatus, downloadBlob }),
  "scientific-palette": () => {
    renderResearch("scientific-palette", { root, setStatus, copyText, downloadBlob, parseCsv });
    addFigurePreview(root, decodeImage);
  },
  "figure-dpi": () => renderResearch("figure-dpi", { root, setStatus, copyText, downloadBlob, parseCsv }),
  "figure-panels": () => renderResearch("figure-panels", { root, setStatus, copyText, downloadBlob, parseCsv }),
  "research-csv": () => renderResearch("research-csv", { root, setStatus, copyText, downloadBlob, parseCsv }),
  "sample-randomizer": () => renderResearch("sample-randomizer", { root, setStatus, copyText, downloadBlob, parseCsv }),
  "reference-cleaner": () => renderResearch("reference-cleaner", { root, setStatus, copyText, downloadBlob, parseCsv }),

  "number-base": renderNumberBase,
  "json-string": renderJsonString,
  "utm-builder": renderUtmBuilder,
  "json-diff": renderJsonDiff,
  timestamp: renderTimestamp,
  "jwt-decoder": renderJwt,
  base64: renderBase64,
  "regex-tester": renderRegex,
  "uuid-generator": renderUuid,
  "hash-generator": renderHash,
  "xml-formatter": renderXmlFormatter,
  "cron-inspector": renderCronInspector,
  "password-generator": renderPasswordGenerator,
  "date-calculator": renderDateCalculator,
  "text-diff": renderTextDiff,
  "case-converter": renderCaseConverter,
  "line-processor": renderLineProcessor,
  "word-counter": renderWordCounter,
  "markdown-preview": renderMarkdownPreview,
  "image-compressor": () => renderImageTransform("compressor"),
  "image-resizer": () => renderImageTransform("resizer"),
  "image-converter": () => renderImageTransform("converter"),
  "contrast-checker": renderContrast,
  "metadata-remover": () => renderImageTransform("metadata"),
  "url-parser": renderUrlParser,
  "url-encoder": renderUrlEncoder,
  "csv-json-converter": renderCsvJsonConverter,
  "html-entities": renderHtmlEntities,
  "css-unit-converter": renderCssUnitConverter,
};

if (!root || !config || !renderers[config.slug]) {
  if (root) root.innerHTML = '<section class="tool-panel"><p>This tool could not be loaded. Return to the toolkit and try again.</p></section>';
} else {
  renderers[config.slug]();
}
