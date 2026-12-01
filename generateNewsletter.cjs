const fs = require("fs");
const path = require("path");
const os = require("os");

const eventsPath = path.join(__dirname, "events.json");

if (!fs.existsSync(eventsPath)) {
  console.error("I can't find events.json next to this script.");
  process.exit(1);
}

let data;

try {
  data = JSON.parse(fs.readFileSync(eventsPath, "utf8"));
} catch (error) {
  console.error("events.json could not be read. Check it for a JSON error.");
  console.error(error.message);
  process.exit(1);
}

// Accept either { "events": [...] } or a plain array of events.
const events = Array.isArray(data) ? data : data.events;

if (!Array.isArray(events)) {
  console.error('I could not find an "events" list in events.json.');
  process.exit(1);
}

function dateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || "")) return null;

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);

  // Reject impossible dates such as February 31.
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }

  return date;
}

function getMondayForThisOrNextWeek() {
  const today = new Date();
  const monday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  );

  // If run on Monday, use today. On other days, use the next Monday.
  const daysUntilMonday = monday.getDay() === 1
    ? 0
    : (8 - monday.getDay()) % 7;

  monday.setDate(monday.getDate() + daysUntilMonday);
  return monday;
}

let monday;

if (process.argv[2]) {
  monday = parseDate(process.argv[2]);

  if (!monday) {
    console.error("Enter the date as YYYY-MM-DD, for example 2026-11-30.");
    process.exit(1);
  }

  if (monday.getDay() !== 1) {
    console.error("The date you enter must be a Monday.");
    process.exit(1);
  }
} else {
  monday = getMondayForThisOrNextWeek();
}

const sunday = new Date(monday);
sunday.setDate(sunday.getDate() + 6);

const mondayKey = dateKey(monday);
const sundayKey = dateKey(sunday);

function timeInMinutes(value) {
  if (!value) return 9999;

  const text = String(value).trim().toLowerCase();

  // 24-hour time, such as 19:30
  let match = text.match(/^(\d{1,2}):(\d{2})$/);
  if (match) return Number(match[1]) * 60 + Number(match[2]);

  // 12-hour time, such as 7:30 p.m. or 11 a.m.
  match = text.match(/^(\d{1,2})(?::(\d{2}))?\s*(a\.?m\.?|p\.?m\.?)$/);
  if (!match) return 9999;

  let hour = Number(match[1]);
  const minute = Number(match[2] || 0);
  const isPM = match[3].startsWith("p");

  if (hour === 12) hour = 0;
  if (isPM) hour += 12;

  return hour * 60 + minute;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function displayDate(dateString) {
  const date = parseDate(dateString);
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric"
  }).format(date);
}

function displayRange(start, end) {
  const startDate = parseDate(start);
  const endDate = parseDate(end);

  const startText = new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric"
  }).format(startDate);

  const endText = new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric"
  }).format(endDate);

  return `${startText}–${endText}`;
}

const weekEvents = events
  .filter(event =>
    event &&
    typeof event.date === "string" &&
    event.date >= mondayKey &&
    event.date <= sundayKey
  )
  .sort((a, b) =>
    a.date.localeCompare(b.date) ||
    timeInMinutes(a.startTime) - timeInMinutes(b.startTime)
  );

const grouped = new Map();

for (const event of weekEvents) {
  if (!grouped.has(event.date)) grouped.set(event.date, []);
  grouped.get(event.date).push(event);
}

const range = displayRange(mondayKey, sundayKey);
const htmlParts = [];
const textParts = [];

htmlParts.push(`
  <h1>Five-College Footlights: This Week’s Events</h1>
  <p><strong>${escapeHtml(range)}</strong></p>
`);

textParts.push(`FIVE-COLLEGE FOOTLIGHTS: THIS WEEK’S EVENTS`);
textParts.push(range);
textParts.push("");

if (weekEvents.length === 0) {
  htmlParts.push("<p>No events are currently listed for this week.</p>");
  textParts.push("No events are currently listed for this week.");
} else {
  for (const [date, dayEvents] of grouped) {
    const heading = displayDate(date);
    htmlParts.push(`<h2>${escapeHtml(heading)}</h2>`);
    textParts.push(heading.toUpperCase());
    textParts.push("");

    for (const event of dayEvents) {
      const time = [event.startTime, event.endTime]
        .filter(Boolean)
        .join("–");

      const details = [
        time,
        event.location,
        event.college,
        event.tickets
      ].filter(Boolean);

      htmlParts.push(`<h3>${escapeHtml(event.title || "Untitled event")}</h3>`);

      if (event.titleExplain) {
        htmlParts.push(`<p>${escapeHtml(event.titleExplain)}</p>`);
      }

      if (details.length) {
        htmlParts.push(`<p>${details.map(escapeHtml).join(" · ")}</p>`);
      }

      if (event.url) {
        const safeUrl = escapeHtml(event.url);
        htmlParts.push(
          `<p><a href="${safeUrl}">More information</a></p>`
        );
      }

      textParts.push(event.title || "Untitled event");

      if (event.titleExplain) textParts.push(event.titleExplain);
      if (details.length) textParts.push(details.join(" · "));
      if (event.url) textParts.push(`More information: ${event.url}`);

      textParts.push("");
    }
  }
}

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Footlights newsletter draft</title>
  <style>
    body {
      max-width: 680px;
      margin: 30px auto;
      padding: 0 20px;
      color: #30281f;
      font: 16px/1.5 Arial, sans-serif;
    }
    h1 { font-size: 25px; }
    h2 {
      margin-top: 28px;
      padding-bottom: 5px;
      border-bottom: 1px solid #b9a58d;
    }
    h3 { margin-bottom: 5px; }
    p { margin-top: 5px; }
    a { color: #694b2d; }
  </style>
</head>
<body>
  ${htmlParts.join("\n")}
</body>
</html>`;

const downloads = path.join(os.homedir(), "Downloads");
const fileBase = `footlights-newsletter-${mondayKey}`;

fs.writeFileSync(path.join(downloads, `${fileBase}.html`), html, "utf8");
fs.writeFileSync(
  path.join(downloads, `${fileBase}.txt`),
  textParts.join("\n"),
  "utf8"
);

console.log(`Newsletter dates: ${mondayKey} through ${sundayKey}`);
console.log(`Created in Downloads: ${fileBase}.html`);
console.log(`Created in Downloads: ${fileBase}.txt`);
console.log(`Events included: ${weekEvents.length}`);