function tableHeaders(rows, name) {
  const headers = rows[0] || [];
  if (!headers.length || headers.some(h => !h.trim()) || new Set(headers).size !== headers.length) {
    throw new Error(name + " needs a header row with unique, nonempty column names.");
  }
  return headers;
}

function keyedRows(rows, index, name) {
  const map = new Map();
  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    if (row.length !== rows[0].length) throw new Error(`${name}, row ${i + 1}: expected ${rows[0].length} cells.`);
    const key = row[index];
    if (!key.trim()) throw new Error(`${name}, row ${i + 1}: missing key.`);
    if (map.has(key)) throw new Error(`${name}, row ${i + 1}: duplicate key "${key}". Choose a unique column or correct this row.`);
    map.set(key, row);
  }
  return map;
}

export function compareTables(before, after, key) {
  const oldNames = tableHeaders(before, "Earlier table");
  const newNames = tableHeaders(after, "Later table");
  if (!oldNames.includes(key) || !newNames.includes(key)) throw new Error("Choose a key column present in both tables.");
  const columnIndex = new Map(newNames.map((name,index) => [name,index]));
  if (oldNames.length !== newNames.length || !oldNames.every(name => columnIndex.has(name))) {
    throw new Error("Use the same column names in both tables. Column order can differ.");
  }
  const oldRows = keyedRows(before, oldNames.indexOf(key), "Earlier table");
  const newRows = keyedRows(after, newNames.indexOf(key), "Later table");
  const changes = [];
  const newIndices = oldNames.map(name => columnIndex.get(name));
  for (const [id, row] of oldRows) {
    const next = newRows.get(id);
    if (!next) { changes.push(["Removed", id, "", "", ""]); continue; }
    oldNames.forEach((name, i) => {
      if (row[i] !== next[newIndices[i]]) changes.push(["Changed", id, name, row[i], next[newIndices[i]]]);
    });
  }
  for (const id of newRows.keys()) if (!oldRows.has(id)) changes.push(["Added", id, "", "", ""]);
  return changes;
}

export function renderTableDiff({ root, parseCsv, setStatus, downloadBlob }) {
  root.innerHTML = `<section class="tool-panel"><h2>Compare rows by a shared ID</h2><p>Paste both tables with their column headers. Row and column order can differ.</p>
    <div class="input-grid"><label class="field"><span>Earlier table</span><textarea id="earlier" rows="7"></textarea></label>
    <label class="field"><span>Later table</span><textarea id="later" rows="7"></textarea></label></div>
    <div class="toolbar"><label>Format <select id="delimiter"><option value="tab">Excel paste (tabs)</option><option value="csv">CSV (commas)</option></select></label>
    <label>Match rows by <select id="key"></select></label><button class="button button-primary" id="compare">Compare tables</button>
    <button class="button" id="export-diff" disabled>Download all differences (JSON)</button><button class="button" id="example">Try example</button></div><p id="tool-status" role="status"></p>
    <div class="table-diff-result" id="differences"></div></section>`;
  const el = id => root.querySelector("#" + id);
  let report;
  const clearReport = () => { report = null; el("export-diff").disabled = true; };
  el("export-diff").onclick = () => { if (report) downloadBlob(new Blob([JSON.stringify(report,null,2)],{type:"application/json"}),"table-changes.json"); };
  function rows(id) {
    const value = el(id).value;
    if (value.length > 1_000_000) throw new Error("Keep each pasted table under one million characters.");
    return parseCsv(value, el("delimiter").value === "tab" ? "\t" : ",");
  }
  function refresh() {
    clearReport();
    const previous = el("key").value;
    el("differences").replaceChildren();
    el("key").replaceChildren();
    setStatus("");
    try {
      const after = new Set(rows("later")[0]);
      for (const key of rows("earlier")[0] || []) if (key && after.has(key)) el("key").add(new Option(key, key));
      if ([...el("key").options].some(o => o.value === previous)) el("key").value = previous;
    } catch (error) { setStatus(error.message, "error"); }
  }
  function compare() {
    clearReport();
    const output = el("differences");
    output.replaceChildren();
    try {
      const changes = compareTables(rows("earlier"), rows("later"), el("key").value);
      report = changes.map(([change,id,column,earlier,later]) => ({change,id,column,earlier,later}));
      el("export-diff").disabled = false;
      if (changes.length) {
        const table = document.createElement("table");
        const tr = table.createTHead().insertRow();
        for (const label of ["Change", el("key").value, "Column", "Earlier", "Later"]) {
          const th = document.createElement("th"); th.textContent = label; tr.append(th);
        }
        const body = table.createTBody();
        for (const record of changes.slice(0, 500)) {
          const row = body.insertRow();
          for (const value of record) row.insertCell().textContent = value;
        }
        output.append(table);
      }
      setStatus(changes.length ? `${changes.length} differences.${changes.length > 500 ? " Showing the first 500." : ""}` : "The tables match.", "success");
    } catch (error) { setStatus(error.message, "error"); }
  }
  for (const id of ["earlier","later","delimiter"]) el(id).oninput = refresh;
  el("key").onchange = () => { clearReport(); el("differences").replaceChildren(); setStatus(""); };
  el("compare").onclick = compare;
  el("example").onclick = () => {
    el("delimiter").value = "tab";
    el("earlier").value = "Order ID\tStatus\n001\tPacked\n002\tPending\n003\tPaid";
    el("later").value = "Status\tOrder ID\nPaid\t003\nSent\t001\nPaid\t004";
    refresh(); compare();
  };
}
