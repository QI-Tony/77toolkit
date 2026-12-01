import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { randomizeSamples } from "../apps/browser-tools/shared/research-data.mjs";

export async function checkReviewedTools(page, origin, download, samplePixels, fixture) {
  page.setDefaultTimeout(7000);
  const go = slug => page.goto(origin + "/tools/" + slug + "/");
  const loc = id => page.locator("#" + id);
  const fill = (id, text) => text.length < 10000 ? loc(id).fill(text) : loc(id).evaluate((el,data) => {
    el.value = data;
    el.dispatchEvent(new Event("input",{bubbles:true}));
  }, text);
  const click = id => loc(id).click();
  const select = (id, value) => loc(id).selectOption(value);
  const value = id => loc(id).inputValue();
  const text = id => loc(id).textContent();
  const status = () => text("tool-status");

  await go("json-fix");
  for (const input of ['{"id":9007199254740993}', '{id:9007199254740993}']) {
    await page.locator("textarea").first().fill(input);
    await page.locator(".btn-primary").click();
    await page.locator(".icon-button").first().click();
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), /9007199254740993/);
    assert.match((await download(".icon-button:last-child")).toString(), /9007199254740993/);
  }

  await go("xml-formatter");
  for (const sample of ['<p><b>red</b> <i>blue</i></p>', '<p xml:space="preserve">a\n <b>b</b></p>']) {
    await fill("xml-input", sample);
    for (const action of ["minify-xml","format-xml"]) {
      await click(action);
      assert.equal(await value("xml-output"),sample);
    }
  }

  await go("regex-tester");
  await fill("regex-pattern","row");
  await fill("regex-text","row\n".repeat(100000));
  await click("run-regex");
  await loc("regex-summary").filter({hasText:"first 500"}).waitFor();
  assert.equal(await page.locator("#regex-results tbody tr").count(),500);
  assert.equal(await page.locator("#regex-results tbody tr").nth(1).locator("td").nth(2).textContent(),"4");
  await page.evaluate(()=>{
    document.querySelector("#run-regex").click();
    document.querySelector("#regex-cancel").click();
  });
  assert.ok(await loc("regex-cancel").isDisabled());
  await fill("regex-pattern","another");
  assert.equal(await page.locator("#regex-results tbody tr").count(),0);
  await fill("regex-pattern","^row");
  await click("run-regex");
  await loc("regex-summary").filter({hasText:"1 match."}).waitFor();

  await go("timestamp");
  await fill("timestamp-input","86400000");
  await select("timestamp-unit","milliseconds");
  assert.match(await value("result-iso"),/^1970-01-02/);
  await select("timestamp-unit","seconds");
  assert.match(await value("result-iso"),/^1972/);

  await go("json-diff");
  await fill("json-left",'{"a.b":1,"a":{"b":1}}');
  await fill("json-right",'{"a.b":2,"a":{"b":3}}');
  await click("compare-json");
  assert.match(await text("json-diff-results"),/\["a\.b"\]/);
  assert.match(await text("json-diff-results"),/\$\.a\.b/);

  await go("number-base");
  await fill("base-from","2");
  await fill("base-input","0b100201");
  await click("base-convert");
  assert.equal(await loc("base-input").evaluate(e=>e.value.slice(e.selectionStart,e.selectionEnd)),"2");

  await go("json-string");
  const literal = 'a\n"\\';
  await fill("string-input",literal);
  await click("string-convert");
  await click("string-reverse");
  assert.equal(await value("string-output"),literal);

  await go("jwt-decoder");
  const part = obj => Buffer.from(JSON.stringify(obj)).toString("base64url");
  await fill("jwt-input",[part({alg:"none"}),part({iat:0,nbf:4102444800,exp:"?"}),""].join("."));
  await click("decode-jwt");
  assert.match(await status(),/1970.*2100.*Not yet active.*missing or invalid/);

  await go("base64");
  await fill("base64-input","/w==");
  await click("decode-base64");
  assert.deepEqual([...await download("#binary-save")],[255]);
  await fill("base64-input","!!");
  await click("decode-base64");
  assert.match(await status(),/Invalid Base64/);

  await go("uuid-generator");
  await loc("uuid-hyphens").uncheck();
  await click("generate-uuid");
  const uuid = (await value("uuid-output")).split("\n")[0];
  await fill("uuid-validate-input",uuid);
  await click("validate-uuid");
  assert.match(await text("uuid-validation"),/compact UUID, version 4/);
  assert.ok((await text("uuid-validation")).replaceAll("-","").endsWith(uuid.toLowerCase()));

  await go("hash-generator");
  await loc("hash-file").setInputFiles(fixture);
  const hash = createHash("sha256").update(fixture.buffer).digest("hex");
  await fill("hash-expected"," " + hash.toUpperCase() + " ");
  await click("calculate-hash");
  await loc("hash-check").filter({hasText:"Digests match."}).waitFor();
  await fill("hash-expected","0".repeat(64));
  assert.match(await text("hash-check"),/differ/);
  await loc("hash-file").setInputFiles([]);
  assert.equal(await text("hash-check"),"");

  await go("cron-inspector");
  await fill("cron-input","0 0 29 2 *");
  await fill("cron-start","2028-03-01T00:00");
  await click("inspect-cron");
  assert.match(await page.locator("#cron-runs li").first().textContent(),/2032/);

  await go("password-generator");
  await fill("password-count","2.5");
  await click("generate-passwords");
  assert.equal(await value("password-output"),"");
  await fill("password-count","2");
  await click("generate-passwords");
  assert.deepEqual((await value("password-output")).split("\n").map(s=>s.length),Array(2).fill(Number(await value("password-length"))));

  await go("date-calculator");
  await fill("date-base","2026-12-04");
  await select("date-unit","workdays");
  await select("date-operation","add");
  await fill("date-quantity","1");
  await click("calculate-date-result");
  assert.equal(await text("date-result"),"2026-12-07");
  await fill("date-base","2026-12-07");
  await select("date-operation","subtract");
  await click("calculate-date-result");
  assert.equal(await text("date-result"),"2026-12-04");

  await go("text-clean");
  const fence = String.fromCharCode(96).repeat(3);
  const raw = [fence+"python","    print(1)",fence,"**note**"].join("\n");
  await page.locator("textarea").fill(raw);
  await click("clean-btn");
  assert.equal(await page.locator("textarea").inputValue(),"    print(1)\nnote");
  await click("undo-clean");
  assert.equal(await page.locator("textarea").inputValue(),raw);

  await go("text-diff");
  const lines = Array.from({length:5000},(_,i)=>String(i+1));
  await fill("text-left",lines.join("\n"));
  lines[2500] = "changed";
  await fill("text-right",lines.join("\n"));
  await click("compare-text");
  assert.equal(await page.locator(".change-added td").nth(2).textContent(),"2501");

  await go("case-converter");
  for (const [input,expected] of [["HTTPServerID","http_server_id"],["userName","user_name"]]) {
    await fill("case-input",input);
    await page.locator('[data-case="snake"]').click();
    assert.equal(await value("case-output"),expected);
  }

  await go("line-processor");
  await fill("line-input"," item\nitem \n");
  await select("line-operation","pipeline");
  await click("process-lines");
  assert.equal(await value("line-output"),"item");
  assert.match(await status(),/3 input lines.*1 blank and 1 duplicate/);

  await go("word-counter");
  await select("word-language","zh");
  await fill("word-input","我喜欢编程");
  const segments = (await text("segments")).split(" · ");
  assert.ok(segments.length > 1);
  assert.equal(Number(await text("count-words")),segments.length);
  await select("word-language","");
  await fill("word-input","don't stop");
  assert.equal(await text("count-words"),"2");

  await go("markdown-preview");
  await fill("markdown-input","| A | B |\n| --- | --- |\n| x\\|y | <b> |\n| z | ok |");
  await click("render-markdown");
  assert.deepEqual(await page.locator("#markdown-preview td").allTextContents(),["x|y","<b>","z","ok"]);

  await go("url-parser");
  await fill("url-parser-input","https://demo:sample@example.com/a");
  await click("parse-url");
  assert.doesNotMatch(await text("url-components"),/demo|sample/);
  assert.match(await text("url-components"),/example\.com\/a/);

  await go("url-encoder");
  await fill("url-encoding-input","A+B%2BC");
  for (const [mode,expected] of [["form","A B+C"],["component","A+B+C"]]) {
    await select("url-encoding-mode",mode);
    await click("decode-url");
    assert.equal(await value("url-encoding-output"),expected);
  }

  await go("csv-json-converter");
  await fill("csv-json-input","a,b\n,\n");
  await click("csv-to-json");
  assert.deepEqual(JSON.parse(await value("csv-json-output")),[{a:"",b:""}]);
  await fill("csv-json-input",'a,b\n,\n\n"line\nbreak"');
  await click("csv-to-json");
  assert.match(await status(),/Record 4/);

  await go("html-entities");
  await loc("ascii-entities").check();
  await fill("html-entity-input","🙂");
  await click("encode-html-entities");
  assert.match(await value("html-entity-output"),/^&#x1f642;$/i);
  await click("reuse-html-entities");
  await click("decode-html-entities");
  assert.equal(await value("html-entity-output"),"🙂");

  await go("css-unit-converter");
  await select("css-source-unit","rem");
  for (const [input,expected] of [["","—"],["0","0"],["1","16"]]) {
    await fill("css-unit-value",input);
    assert.equal(await text("css-result-px"),expected);
  }

  await go("utm-builder");
  await click("utm-example");
  await fill("utm-url","https://example.com/?id=4&utm_term=summer#faq");
  await click("utm-build");
  assert.match(await status(),/Removed utm_term: summer/);
  const campaign = new URL(await value("utm-output"));
  assert.equal(campaign.searchParams.get("id"),"4");
  assert.equal(campaign.hash,"#faq");

  await go("table-diff");
  const table = cell => ["id\tvalue", ...Array.from({length:501},(_,i)=>String(i+1).padStart(3,"0")+"\t"+cell)].join("\n");
  await fill("earlier",table("old"));
  await fill("later",table("new"));
  await click("compare");
  assert.equal(await page.locator("#differences tbody tr").count(),500);
  const report = JSON.parse((await download("#export-diff")).toString());
  assert.equal(report.length,501);
  assert.equal(report[0].id,"001");

  await go("figure-dpi");
  await fill("pixels","1200");
  await fill("dpi","300");
  await click("run");
  assert.match(await value("research-output"),/4 inches \(101.6 mm\)/);

  await go("research-csv");
  await fill("input","id,group\n001,NA\n002,");
  await fill("group","group");
  await fill("missing","NULL");
  await click("run");
  assert.match(await value("research-output"),/NA: 1[\s\S]*Record 3, group: missing/);

  await go("reference-cleaner");
  const bib = "@article{a,doi={x}}\n% note\n@article{b,doi={x},year={2021}}";
  await fill("input",bib);
  await click("run");
  assert.equal(await value("research-output"),bib);
  await page.locator("#duplicate-choices input").last().check();
  assert.equal(await value("research-output"),bib.slice(bib.indexOf("\n")));

  await go("sample-randomizer");
  await fill("ids","=one\ntwo\nthree\nfour");
  await fill("groups","A: 2\nB: 2");
  await fill("seed","review");
  await click("run");
  const csv = (await download("#save")).toString().trim().split(/\r?\n/);
  assert.equal(csv.length,5);
  const rows = csv.slice(1).map(line=>line.slice(1,-1).split('","').map(v=>v.replace(/^'/,"")));
  const ids = rows.toSorted((a,b)=>a[4]-b[4]).map(row=>row[0]);
  const groups = [...new Map(rows.toSorted((a,b)=>a[5]-b[5]).map(r=>[r[1],Number(r[6])]))];
  assert.deepEqual(randomizeSamples(ids,groups,rows[0][2]),rows.map(r=>r.slice(0,2)));

  await checkImages(page,go,download,samplePixels);
  await page.goto(origin+"/figure-submission-checklist/");
  await page.locator('[name="pixels"]').fill("1200");
  await page.locator('[name="width"]').fill("4");
  await page.locator('[name="unit"]').selectOption("in");
  await page.getByRole("button",{name:"Check resolution"}).click();
  await loc("resolution-reviewed").check();
  await page.locator("#figure-checklist input").first().check();
  await loc("include-measurements").check();
  await click("copy-figure-checklist");
  const checklist = await page.evaluate(()=>navigator.clipboard.readText());
  assert.equal(checklist.match(/- \[x\]/g).length,2);
  assert.equal(checklist.match(/- \[ \]/g).length,4);
  assert.match(checklist,/4 in.*300 DPI.*300\.00 DPI/);
  await page.locator('[name="width"]').fill("8");
  assert.equal(await loc("resolution-reviewed").isChecked(),false);
  assert.match(await text("figure-resolution-result"),/Recheck/);
}

async function checkImages(page, go, download, samplePixels) {
  const solid = async (color, name, stripe = false, type = "image/png") => {
    const encoded = await page.evaluate(({color,stripe,type})=>{
      const c = document.createElement("canvas");
      c.width = stripe ? 4800 : 1600;
      c.height = stripe ? 100 : 900;
      const ctx = c.getContext("2d");
      ctx.fillStyle = color;
      ctx.fillRect(0,0,c.width,c.height);
      if (stripe) {
        ctx.fillStyle = "red";
        ctx.fillRect(3510,0,1,c.height);
      } else {
        ctx.fillStyle = "#ff0000";
        ctx.beginPath(); ctx.arc(800,450,100,0,2*Math.PI); ctx.fill();
        ctx.clearRect(0,0,100,100);
      }
      return c.toDataURL(type).split(",")[1];
    },{color,stripe,type});
    return {name,mimeType:type,buffer:Buffer.from(encoded,"base64")};
  };
  const fixture = await solid("#00ff00","green.png");
  const upload = async file => {
    await page.locator("#image-file").setInputFiles(file);
    await page.locator("#process-image:enabled").waitFor();
  };
  const pixel = (bytes,x,y) => samplePixels(bytes,[[x,y]]).then(p=>p[0]);
  await go("image-compressor");
  await upload(fixture);
  await page.selectOption("#image-target","200");
  await page.fill("#min-width","1200");
  await page.click("#process-image");
  const compressed = await download("#download-image");
  assert.ok(compressed.length<=200000);
  assert.ok(await page.locator("#result-preview img").evaluate(img=>img.decode().then(()=>img.naturalWidth>=1200)));
  await page.fill("#min-width","1700");
  await page.click("#process-image");
  assert.ok(await page.locator("#download-image").isDisabled());

  await go("image-resizer");
  await upload(fixture);
  for (const layout of ["contain","cover"]) {
    await page.selectOption("#image-layout",layout);
    await page.fill("#image-width","400"); await page.fill("#image-height","400");
    await page.locator("#result-preview canvas").waitFor();
    await page.click("#process-image");
    const bytes = await download("#download-image");
    assert.deepEqual(await pixel(bytes,200,3),layout==="cover"?[0,255,0,255]:[255,255,255,255]);
    const [w,h] = await page.locator("#result-preview img").evaluate(async img => {await img.decode();return [img.naturalWidth,img.naturalHeight];});
    assert.deepEqual([w,h],[400,400]);
    // The round red marker crosses each center line at equal distances.
    assert.ok(await page.locator("#result-preview img").evaluate(img=>{
      const c=new OffscreenCanvas(400,400),ctx=c.getContext("2d");ctx.drawImage(img,0,0);
      const red=(x,y)=>ctx.getImageData(x,y,1,1).data[0]>240 && ctx.getImageData(x,y,1,1).data[1]<10;
      let dx=0,dy=0;
      while(red(200+dx,200)) dx++;
      while(red(200,200+dy)) dy++;
      return dx>20 && Math.abs(dx-dy)<=1;
    }));
  }
  await go("image-converter");
  await upload(fixture);
  await page.selectOption("#image-format","jpeg");
  await page.fill("#jpeg-matte","#0000ff");
  await page.click("#process-image");
  const blue = await pixel(await download("#download-image"),5,5);
  assert.ok(blue[2]>250 && blue[0]<5 && blue[1]<5);
  await page.selectOption("#image-format","png");
  await page.click("#process-image");
  assert.equal((await pixel(await download("#download-image"),5,5))[3],0);

  await go("contrast-checker");
  await page.fill("#foreground-value","#000000");
  await page.fill("#background-value","#ffffff");
  for (const [opacity,ratio] of [["0",1],["100",21],["50",3.95]]) {
    await page.fill("#text-opacity",opacity);
    assert.ok(Math.abs(parseFloat(await page.textContent("#contrast-ratio"))-ratio)<0.02);
  }
  await go("metadata-remover");
  const jpeg = await solid("white","metadata.jpg",false,"image/jpeg");
  const exif = Buffer.from("ffe1003445786966000049492a0008000000010025880400010000001a00000000000000010000000100040000000203000000000000","hex");
  jpeg.buffer = Buffer.concat([jpeg.buffer.subarray(0,2),exif,jpeg.buffer.subarray(2)]);
  await upload(jpeg);
  await page.locator("#original-size").filter({hasText:"GPS directory: present"}).waitFor();
  await page.click("#process-image");
  await page.locator("#tool-status").filter({hasText:"GPS directory: absent"}).waitFor();
  await upload({...jpeg,buffer:await download("#download-image")});
  await page.locator("#original-size").filter({hasText:"GPS directory: absent"}).waitFor();

  await go("scientific-palette");
  await page.locator("input[type=file]").setInputFiles(await solid("white","stripe.png",true));
  await page.locator(".figure-pair").waitFor();
  await page.check('[name="region"]');
  await page.fill('[name="left"]',"3500");
  const colors = await page.locator(".figure-pair canvas").evaluateAll(canvases=>canvases.map(c=>
    Array.from(c.getContext("2d").getImageData(10,0,1,1).data)));
  assert.deepEqual(colors[0],[255,0,0,255]);
  assert.equal(colors[1][0],colors[1][1]);
  assert.ok(colors[1][0]>0 && colors[1][0]<255);

  await go("figure-panels");
  const bluePanel = await solid("blue","blue.png");
  await page.locator("#files").setInputFiles([fixture,await solid("yellow","yellow.png"),bluePanel]);
  await page.locator("#panel-order li").nth(2).getByText("Move up").click();
  await page.locator("#panel-order li").nth(1).getByText("Move up").click();
  assert.deepEqual(await pixel(await download("#save"),180,200),[0,0,255,255]);

  await go("screenshot-redactor");
  await page.click("#shot-example");
  await page.click("#shot-coordinates summary");
  const uncovered = await page.locator("#shot-canvas").evaluate(c=>Array.from(c.getContext("2d").getImageData(5,5,1,1).data));
  for (const x of [5,25,45]) {
    await page.fill("#shot-Left",String(x));
    await page.fill("#shot-Top","5");
    await page.fill("#shot-Width","10");
    await page.fill("#shot-Height","10");
    await page.click("#shot-add");
  }
  await page.selectOption("#shot-list","0");
  await page.click("#shot-remove");
  assert.deepEqual(await samplePixels(await download("#shot-save"),[[5,5],[25,5],[45,5]]),
    [uncovered,[23,23,23,255],[23,23,23,255]]);

  let palette;
  for (let i=0;i<5;i++) {
    await go("color-spectrum");
    await page.locator('input[type=file]').first().setInputFiles(fixture);
    const values = page.locator(".card .info-row:first-child .value");
    await values.first().waitFor();
    const hex = await values.allTextContents();
    if (palette) assert.deepEqual(hex,palette);
    palette = hex;
  }
}
