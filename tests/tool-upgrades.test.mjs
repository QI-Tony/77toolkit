import test from "node:test";
import assert from "node:assert/strict";
import { compareTables } from "../apps/browser-tools/shared/table-diff.mjs";
import { simulateColor, simulatePixels } from "../apps/browser-tools/shared/research-data.mjs";

test("table diff matches exact IDs and column names after independent reordering", () => {
  const before = [["id","note"],["001","sent"],["1","a\nb"],["old",""]];
  const after = [["note","id"],["a\nb","1"],['"sent", today',"001"],["","new"]];
  assert.deepEqual(compareTables(before, after, "id"), [
    ["Changed","001","note","sent",'"sent", today'], ["Removed","old","","",""], ["Added","new","","",""],
  ]);
  assert.throws(() => compareTables(before, [...after, ["","001"]], "id"), /duplicate key/);
  assert.throws(() => compareTables(before, [["id","x"]], "id"), /same column names/);
  assert.throws(() => compareTables(before, [["note","id"],["",""]], "id"), /missing key/);
});
test("figure pixel previews agree with palette simulation and preserve alpha", () => {
  for (const mode of ["Protanopia","Deuteranopia","Tritanopia","Grayscale"]) {
    for (const color of ["0072b2","ffffff","000000","e69f00","009e73"]) {
      const bytes = Uint8ClampedArray.from([...Buffer.from(color,"hex"), 0]);
      simulatePixels(bytes, mode);
      const expected = Buffer.from(simulateColor("#"+color,mode).slice(1), "hex");
      expected.forEach((channel,i) => assert.ok(Math.abs(channel-bytes[i]) <= 1));
      assert.equal(bytes[3], 0);
    }
  }
});
