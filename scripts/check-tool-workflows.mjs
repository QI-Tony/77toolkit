// Run after building, with a locally installed Chrome browser.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { createServer } from "node:http";
import { checkReviewedTools } from "./check-reviewed-tools.mjs";
import { chromium } from "playwright-core";

const dist = path.resolve("dist");
const types = {".html":"text/html",".js":"text/javascript",".mjs":"text/javascript",".css":"text/css",".png":"image/png"};
const server = createServer(async (req,res) => {
  try {
    const pathname = new URL(req.url,"http://localhost").pathname;
    const file = path.join(dist,pathname,pathname.endsWith("/") ? "index.html" : "");
    if (!file.startsWith(dist+path.sep)) throw new Error("Outside build directory");
    const bytes = await readFile(file);
    res.writeHead(200,{"Content-Type": types[path.extname(file)] || "application/octet-stream"});
    res.end(bytes);
  } catch { res.writeHead(404).end(); }
});
const browser = await chromium.launch({ channel: "chrome" });
try {
  const page = await browser.newPage({ viewport: { width:390, height:844 }, hasTouch:true });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  const origin = "http://127.0.0.1:" + server.address().port;
  async function download(selector) {
    const pending = page.waitForEvent("download");
    await page.locator(selector).click();
    return readFile(await (await pending).path());
  }
  await page.goto(origin);
  await page.getByRole("link",{name:/Hide names and order numbers/}).click();
  const canvas = page.locator("#shot-canvas");
  await canvas.waitFor();
  await canvas.scrollIntoViewIfNeeded();
  const bounds = await canvas.boundingBox();
  await page.mouse.move(bounds.x+bounds.width*.8,bounds.y+bounds.height*.8);
  await page.mouse.down();
  await page.mouse.move(bounds.x+bounds.width*.2,bounds.y+bounds.height*.2);
  await page.mouse.up();
  const png = await download("#shot-save");
  async function samplePixels(bytes, points) {
    return page.evaluate(async ({base64,points}) => {
      const blob = await (await fetch("data:image/png;base64,"+base64)).blob();
      const bitmap = await createImageBitmap(blob);
      const copy = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = copy.getContext("2d");
      ctx.drawImage(bitmap, 0, 0);
      return points.map(([x,y]) => [...ctx.getImageData(x,y,1,1).data]);
    }, {base64:bytes.toString("base64"),points});
  }
  const black = [23,23,23,255];
  assert.deepEqual(await samplePixels(png,[[360,185],[147,185],[573,185],[360,77],[360,293],[0,0]]),
    [black,black,black,black,black,[241,244,245,255]]);
  await page.locator("#shot-undo").click();
  assert.ok(await page.locator("#shot-save").isDisabled());
  await page.locator("#shot-coordinates summary").click();
  for (const [id,value] of Object.entries({Left:30,Top:50,Width:60,Height:40})) await page.locator("#shot-"+id).fill(String(value));
  const unchanged = await canvas.evaluate(c => [[90,89],[89,90]].map(([x,y]) => [...c.getContext("2d").getImageData(x,y,1,1).data]));
  await page.locator("#shot-add").press("Enter");
  const mask = await download("#shot-save");
  const edge = await samplePixels(mask,[[30,50],[89,50],[30,89],[89,89],[90,89],[89,90]]);
  assert.deepEqual(edge.slice(0,4),Array(4).fill(black));
  assert.deepEqual(edge.slice(4),unchanged);
  await page.evaluate(() => Object.defineProperty(navigator,"clipboard",{configurable:true,value:{write:async()=>{throw Error("blocked");}}}));
  await page.locator("#shot-copy").click();
  await page.getByText("Image copy is unavailable here. Use Download PNG.").waitFor();
  const fixture = {name:"receipt.png",mimeType:"image/png",buffer:png};
  await page.locator("#shot-file").setInputFiles(fixture);
  await page.waitForFunction(() => document.querySelector("#shot-save").disabled);
  await page.getByText(/Image ready · 720 × 370/).waitFor();
  const touch = await page.context().newCDPSession(page);
  await canvas.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
  const box = await canvas.boundingBox();
  assert.equal(await page.evaluate(({x,y,width,height})=>document.elementFromPoint(x+width*.1,y+height*.1)?.id,box),"shot-canvas");
  for (const [type,fraction] of [["touchStart",.1],["touchMove",.6],["touchEnd",0]]) {
    await touch.send("Input.dispatchTouchEvent",{type,touchPoints:fraction ? [{x:box.x+box.width*fraction,y:box.y+box.height*fraction}] : []});
  }
  await page.locator("#shot-save:enabled").waitFor();

  await page.goto(origin+"/tools/image-compressor/");
  await page.locator("#image-file").setInputFiles(fixture);
  for (const limit of ["200","500","manual"]) {
    await page.locator("#image-target").selectOption(limit);
    await page.locator("#process-image").click();
    const bytes = await download("#download-image");
    if(limit !== "manual") assert.ok(bytes.length <= Number(limit)*1000);
  }
  await page.locator("#image-target").selectOption("custom");
  await page.locator("#limit-kb").fill("0.001");
  await page.locator("#process-image").click();
  await page.getByText(/No export met this limit/).waitFor();
  assert.ok(await page.locator("#download-image").isDisabled());

  const largePng = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 2800; canvas.height = 1400;
    const ctx = canvas.getContext("2d");
    const image = ctx.createImageData(canvas.width,canvas.height);
    let seed = 17;
    for (let i=0; i<image.data.length; i+=4) {
      seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
      image.data[i] = seed >>> 24;
      image.data[i+1] = (seed >>> 16) & 255;
      image.data[i+2] = (seed >>> 8) & 255;
      image.data[i+3] = i % 40 ? 255 : 0;
    }
    ctx.putImageData(image,0,0);
    return canvas.toDataURL().split(",")[1];
  });
  const noisy = {name:"large.png",mimeType:"image/png",buffer:Buffer.from(largePng,"base64")};
  await page.locator("#image-file").setInputFiles(noisy);
  await page.locator("#image-target").selectOption("200");
  await page.locator("#process-image").click();
  const compressed = await download("#download-image");
  assert.ok(compressed.length <= 200000);
  await page.getByText(/Dimensions reduced/).waitFor();
  await page.locator("#process-image").click();
  await page.locator("#image-target").selectOption("500");
  await page.locator("#image-file").setInputFiles(fixture);
  await page.getByText("receipt.png is ready.").waitFor();
  assert.ok(await page.locator("#download-image").isDisabled());

  await page.goto(origin+"/tools/table-diff/");
  await page.locator("#example").click();
  assert.equal(await page.locator("tbody tr").count(),3);
  await page.locator("#delimiter").selectOption("csv");
  await page.locator("#earlier").fill('id,note\n001,"one, two"\n1,"line\nbreak"');
  await page.locator("#later").fill('note,id\n"line\nbreak",1\n"one, three",001');
  await page.locator("#compare").click();
  assert.equal(await page.locator("tbody tr").count(),1);
  assert.equal(await page.locator("tbody td").last().textContent(),"one, three");

  await page.goto(origin+"/figure-submission-checklist/");
  await page.locator('[name="pixels"]').fill("1200");
  await page.locator('[name="width"]').fill("4");
  await page.locator('[name="unit"]').selectOption("in");
  await page.getByRole("button",{name:"Check resolution"}).click();
  assert.match(await page.locator("output").textContent(),/300.00 DPI/);
  await page.context().grantPermissions(["clipboard-read","clipboard-write"]);
  await page.locator("#copy-figure-checklist").click();
  assert.match(await page.evaluate(()=>navigator.clipboard.readText()),/^- \[ \]/);
  await page.locator('a[href="/tools/scientific-palette/"]').first().click();
  await page.locator('input[type=file]').setInputFiles(fixture);
  await page.locator(".figure-pair").waitFor();
  await page.locator('[name="zoom"]').selectOption("4");
  await page.locator('[name="simulation"]').selectOption("Deuteranopia");
  await page.locator(".figure-viewport").first().evaluate(el=>el.scrollLeft=90);
  await page.waitForFunction(()=>document.querySelectorAll(".figure-viewport")[1].scrollLeft===90);
  assert.equal(await page.locator(".figure-pair canvas").last().evaluate(c=>c.width),720);
  await page.locator('input[type=file]').setInputFiles(noisy);
  await page.getByText(/Preview: 2400 × 1200/).waitFor();
  await page.locator('[name="simulation"]').selectOption("Tritanopia");
  await page.locator('input[type=file]').setInputFiles(fixture);
  await page.getByText(/Preview: 720 × 370/).waitFor();
  await checkReviewedTools(page,origin,download,samplePixels,fixture);
  assert.deepEqual(errors,[]);
  console.log("Passed browser regressions for all 40 tools and the figure submission checklist at a 390px viewport.");
} finally {
  await browser.close();
  server.close();
}
