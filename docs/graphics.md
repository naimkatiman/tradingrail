How the pictures are drawn
==========================

Every chart is SVG or HTML written by the plain JavaScript in app/. There is no graphics library, no WebGL, no model file and no network request. The same code draws the hosted page, the local server and the offline file.

## Flat charts

- The first screen (app/signals-cost.js) replays one history at every spread and draws the result before costs, the layer each cost takes and what is left. Its break-even comes from the same cells as the cost panel (app/signals-even.js).
- Over time and Drawdown (app/signals-flat.js) share one R scale between the result, the costs paid and each trade.
- The other views have one file each: reference-chart.js, review-chart.js, week.js, paths.js, risk-flat.js, replay-flat.js, landscape.js and periods.js.
- Every main chart ends in the same navy rail (app/rail.js): it carries the axis, and its blue block names the reading in use. The Lab map writes the same rail in HTML (app/lab.css).
- The Lab map draws break-even along the borders between cells that make money and cells that do not (app/lab-relief.js), so no printed result is crossed. A test between two cells is an exact replay and says so.
- Axis steps come from app/scale.js. Every axis that crosses zero draws its zero line.

## 3D views

3D is a choice beside the flat chart and is absent in Lite. A view has one only where depth is a third measured quantity: spread (Signals), delay (Lab), holding period (FX), time of day (Trades), path (Lab stress) and decline (Risk).

app/space.js projects them. The camera is orthographic, so equal values keep equal heights at any depth and any turn. The turn is limited to 45 degrees either way. Drag, a slider with arrow keys and Face front all set it. test/space.test.js checks these properties.

## Type and icons

Text is set in Barlow, embedded from app/ under the SIL Open Font License (app/OFL.txt). Icons are the line set in app/ui.js.

## Practice data

Replay draws the candles after the current one as a hidden area. No hidden price enters the page's drawing.
