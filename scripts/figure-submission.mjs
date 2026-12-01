import { figureResolution } from "../apps/browser-tools/shared/research-data.mjs";

export function createFigureSubmissionPage(script) {
  const example = figureResolution(1800, 150, "mm", 300);
  return `
    <article class="figure-submission">
      <header class="static-hero">
        <h1>Journal Figure Submission Checklist</h1>
        <p>Check that readers can distinguish your groups, calculate the pixel width required at print size, and review the exported file against your journal’s instructions.</p>
      </header>
      <section class="tool-panel">
        <h2>1. Check how groups are distinguished</h2>
        <p>Preview your palette in grayscale and under simulated color vision differences. Pair color with a pattern, marker, or direct label so readers can distinguish the groups.</p>
        <figure class="figure-example">
          <div aria-hidden="true">
            <strong>Color</strong>
            <span class="figure-example-bar">Group A · 60</span>
            <span class="figure-example-bar figure-example-bar--striped">Group B · 80</span>
          </div>
          <div class="figure-example-gray" aria-hidden="true">
            <strong>Grayscale</strong>
            <span class="figure-example-bar">Group A · 60</span>
            <span class="figure-example-bar figure-example-bar--striped">Group B · 80</span>
          </div>
          <figcaption>In this example, direct labels and a striped fill distinguish Group B (80) from Group A (60) in both color and grayscale.</figcaption>
        </figure>
        <p><a href="/tools/scientific-palette/">Open Scientific Palette Studio to preview your own PNG in grayscale and simulated color vision</a></p>
      </section>
      <section class="tool-panel">
        <h2>2. Check effective resolution at print size</h2>
        <p>Enter the width of the exported raster image and the width it will occupy in the journal. Use the DPI target for the figure type specified by your journal.</p>
        <form id="figure-resolution">
          <fieldset disabled>
            <legend>Figure dimensions and journal requirements</legend>
            <div class="control-grid">
              <label class="field"><span>Image width (pixels)</span><input name="pixels" type="number" min="1" step="1" value="1800" required></label>
              <label class="field"><span>Placed width</span><input name="width" type="number" min="0" step="any" value="150" required></label>
              <div class="field"><span><label for="figure-width-unit">Unit</label></span><select id="figure-width-unit" name="unit"><option value="mm">Millimeters</option><option value="in">Inches</option></select></div>
              <label class="field"><span>Target DPI</span><input name="dpi" type="number" min="1" step="1" value="300" required></label>
            </div>
            <button class="button button-primary">Check resolution</button>
          </fieldset>
        </form>
        <output id="figure-resolution-result" form="figure-resolution" aria-live="polite">Effective resolution: ${example.effective.toFixed(2)} DPI. Required width: ${example.required} px. This example meets the target.</output>
        <noscript><p>Enable JavaScript to calculate your own values.</p></noscript>
        <p><a href="/tools/figure-dpi/">Open Figure Resolution Checker to read the width from an image</a></p>
      </section>
      <section class="tool-panel">
        <h2>3. Review the final export</h2>
        <p>Check the exported figure at its placed size. If you combine panels, check resolution again after export. <a href="/tools/figure-panels/">Open Multi-panel Figure Builder</a> if the journal accepts raster panels.</p>
        <ul id="figure-checklist">
          <li><label><input type="checkbox"> Check the journal’s placed width, file format, and resolution requirements for this figure type.</label></li>
          <li><label><input type="checkbox"> Distinguish groups with labels, patterns, markers, or line styles as well as color.</label></li>
          <li><label><input type="checkbox"> Preview the figure in grayscale and under simulated color vision differences.</label></li>
          <li><label><input type="checkbox" id="resolution-reviewed"> Check effective resolution at placed size. If it is too low, re-export from the source.</label></li>
          <li><label><input type="checkbox"> Confirm that axis labels, units, legends, and panel letters are readable and match the caption.</label></li>
          <li><label><input type="checkbox"> Open the final export and check for clipping or missing elements.</label></li>
        </ul>
        <label><input type="checkbox" id="include-measurements"> Include calculated resolution and placed width</label>
        <textarea id="checklist-copy-text" readonly hidden aria-label="Checklist text for copying"></textarea>
        <button class="button" type="button" id="copy-figure-checklist" hidden>Copy checklist</button>
        <p id="figure-copy-status" role="status"></p>
      </section>
      <script type="module" src="${script}"></script>
    </article>`;
}
