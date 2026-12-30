# Printing calendars with Adaptive

Load Adaptive with the other plugins when creating the calendar. The Scheduler global bundle includes it. Each calendar uses its own plugin configuration. A calendar without Adaptive keeps its screen layout when the browser prints.

Open print preview after the calendar has rendered. Adaptive uses the measured screen geometry, including the visible time range and horizontal scroll position. Printing very early can give imperfect alignment.

## What appears on paper

- DayGrid and MultiMonth use native tables. The printed DayGrid table receives the table class once. The browser can repeat its header on later pages.
- Resource Timeline expands collapsed resources for print, subject to `printMaxRows`. A group label may appear only on the first page of the group. The browser tries to keep each room together. A room taller than one page can split between booking rows. The time header repeats where supported. Vertical slot lines below the header appear only on screen. Bookings, business hours and background events remain. The stock themes outline background events in the event color. Business-hour shading can depend on the print dialog’s background graphics setting.
- TimeGrid and Resource TimeGrid keep their day headers on the first page. In grid mode the hour marks remain on the axis and the days have no horizontal hour lines. Grid mode retains all-day and timed background events and business-hour shading. The screen keeps its grid lines.
- With `eventPrintLayout: 'auto'`, Firefox stacks events and other browsers use the time grid. Explicit `'stack'` and `'grid'` settings override that choice. Stacks have no vertical time scale, so only the stacked timed section omits background events and business-hour shading. The all-day row retains both in either layout. Firefox can omit absolutely positioned events starting on a later page. If you choose `'grid'` in Firefox, verify that the calendar fits one page with the intended paper size, margins and scale. Adaptive does not detect page counts or retry the print.

Returning to the calendar restores the screen scroll position. If the focused booking is still available, focus returns to that occurrence without scrolling it into view. Native Tab navigation reaches mounted controls. Scroll to reveal actions in virtualized rows before tabbing to them.

## Repeating the automated print check

After the [production build](./BASELINE.md), run `node planning/fullgrid/print.mjs /tmp/fullgrid-print`. The check uses the installed Playwright Chromium, the standard and Scheduler global scripts, Classic, Breezy and Poppler's `pdftotext`. It writes four A4 PDFs, including a stacked week with background events and business hours. It checks for visible background-event borders in positioned TimeGrid, the evening booking beside the 9pm label on page two, all 100 distinct booking labels across pages of one room, repeated time headers and restored screen slots.

The [manual release checks](../release-prep/fullgrid-follow-ups.md#verification-that-needs-a-person) cover print dialogs and other browsers.
