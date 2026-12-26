# Merge Attendance

Combine several Microsoft Teams, Zoom or Google Meet attendance reports into one table: one row per person, one column per session, total hours, and an Excel export.

**Use it: https://mergeattendance.pages.dev** (free, no account, English and French)

Teams, Zoom and Meet produce one report per meeting. For a ten-session course, finding out how many hours each person attended means merging ten files by hand. This tool does that step.

## How to use it

1. Download the attendance report of each session (CSV or XLSX).
2. Drop all the files on the page together.
3. Check the table, merge people who joined under two names, and export to Excel.

The files are read in your browser. They are not uploaded.

## Good to know

- Someone who leaves and comes back is counted once per session, with the time added up.
- Reports in other languages are read by their content, but only one real report (Teams, in English) has been tested so far; the other tests use files built from published descriptions. Compare the first result with one of your own reports.
- An attendance report shows that an account was connected, not that someone was paying attention.

## What is in this repository

- `src/parse.js` reads the reports, `src/model.js` groups people and sessions, `src/xlsx.js` reads and writes Excel files, `src/app.js` runs the page.
- `functions/api/use.js` counts the tables and exports completed on the website, and the optional answer to one question. It stores no IP address, no identifier and nothing from the reports.
- `npm test` runs the tests with Node.js. All names in the test files are invented.

## Who makes this

Non-commercial project. The code and texts are written by an AI agent (Claude), under the responsibility of Killian. If a report is read incorrectly, please open an issue, but **do not attach a real report**: it contains people's names. The column headings and one invented row are enough.

MIT license. `src/fflate.js` comes from [fflate](https://github.com/101arrowz/fflate), also MIT.
