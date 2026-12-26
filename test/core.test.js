import test from 'node:test';
import assert from 'node:assert/strict';
import { decode, parseCsv, parseReport, parseDuration, parseDate, isoDay } from '../src/parse.js';
import { build, hm } from '../src/model.js';
import { writeXlsx, readXlsx } from '../src/xlsx.js';
import { teams } from './fixtures.js';
const rd = (x, n, o) => parseReport(parseCsv(typeof x === 'string' ? x : decode(x)), n, o);
const eq = assert.equal;

test('durations', () => {
  for (const [s, v] of [['1h 30m 12s', 5412], ['1 h 30 min', 5400], ['1 Std. 5 Min. 3 Sek.', 3903], ['1小时5分3秒', 3903], ['1 時間 30 分', 5400], ['90', 5400], ['1:30:00', 5400], ['1 hr 5 min', 3900], ['2h', 7200], ['45s', 45], ['1 u 5 min', 3900], ['Ann', null], ['', null], ['12/1/26, 9:00:00 AM', null]]) eq(parseDuration(s), v, s);
});
test('dates', () => {
  const at = (s, o) => new Date(parseDate(s, o)).toISOString().slice(0, 16);
  eq(at('12/1/26, 9:05:00 PM', 'md'), '2026-12-01T21:05');
  eq(at('01/12/2026 09:05:00', 'dm'), '2026-12-01T09:05');
  eq(at('1.12.26, 09:05:00', 'dm'), '2026-12-01T09:05');
  eq(at('Dec 1, 2026 12:05 AM'), '2026-12-01T00:05');
  eq(at('2026-12-01 09:05'), '2026-12-01T09:05');
  eq(at('2026/12/1 9:05:00'), '2026-12-01T09:05');
  eq(parseDate('participants_81234567890.csv'), null);
});
for (const lang of ['en', 'fr', 'de', 'ja']) test('Teams ' + lang, () => {
  const [s] = rd(teams(lang, 'Course', 12, 1, [['Ann Test', 'ann@example.com', [[9, 11]]], ['Bob', 'bob@example.com', [[9, 11], [10, 12]]], ['Guest', '', [[9, 10], [11, 12]]]]));
  eq(s.source, 'Teams'); eq(s.title, 'Course'); eq(isoDay(s.start), '2026-12-01');
  assert.deepEqual(s.entries.map(e => [e.name, e.email, e.secs / 3600, e.overlap]), [['Ann Test', 'ann@example.com', 2, false], ['Bob', 'bob@example.com', 3, true], ['Guest', '', 2, false]]);
});
test('Teams, date order can be forced', () => {
  const f = teams('fr', 'C', 5, 4, [['A', 'a@example.com', [[9, 10]]]]);
  eq(isoDay(rd(f)[0].start), '2026-05-04'); eq(rd(f)[0].guess, true);
  eq(isoDay(rd(f, '', 'md')[0].start), '2026-04-05');
});
test('Zoom meeting, rejoin and waiting room', () => {
  const [s] = rd('Meeting ID,Topic,Start Time,End Time,User Email,Duration (Minutes),Participants\n81 23,"Course, part 1",12/15/2026 09:00:00 AM,12/15/2026 11:00:00 AM,host@example.com,120,3\n\nName (Original Name),User Email,Join Time,Leave Time,Duration (Minutes),Guest,In Waiting Room\nJo (Jo Smith),,12/15/2026 08:55:00 AM,12/15/2026 09:00:00 AM,5,Yes,Yes\nJo (Jo Smith),,12/15/2026 09:00:00 AM,12/15/2026 10:00:00 AM,60,Yes,No\nJo (Jo Smith),,12/15/2026 10:10:00 AM,12/15/2026 11:00:00 AM,50,Yes,No\n');
  eq(s.title, 'Course, part 1'); eq(isoDay(s.start), '2026-12-15'); eq(s.entries.length, 1); eq(s.entries[0].secs, 110 * 60);
});
test('Zoom unique users has no date', () => {
  const [s] = rd('Name (Original Name),User Email,Total Duration (Minutes),Guest\nJo,jo@example.com,75,Yes\n', 'participants_812.csv');
  eq(s.start, null); eq(s.entries[0].secs, 4500);
});
test('Zoom webinar: panelists kept, absent registrants dropped', () => {
  const [s] = rd('Attendee Report\nReport Generated:,12/03/2026 12:00\nTopic,Webinar ID,Actual Start Time,Actual Duration (minutes)\nWeb,1 2,12/01/2026 09:00:00 AM,120\nPanelist Details\nAttended,User Name (Original Name),Email,Join Time,Leave Time,Time in Session (minutes),Is Guest,Country/Region Name\nYes,Pam,pam@example.com,12/01/2026 09:00:00 AM,12/01/2026 11:00:00 AM,120,No,France\nAttendee Details\nAttended,User Name (Original Name),First Name,Last Name,Email,Registration Time,Approval Status,Join Time,Leave Time,Time in Session (minutes),Is Guest,Country/Region Name\nYes,Ann T,Ann,T,ann@example.com,11/20/2026 08:00:00 AM,approved,12/01/2026 09:00:00 AM,12/01/2026 10:00:00 AM,60,Yes,France\nNo,Abs,Abs,X,abs@example.com,11/20/2026 08:00:00 AM,approved,--,--,--,--,\n');
  assert.deepEqual(s.entries.map(e => [e.name, e.secs / 60]), [['Pam', 120], ['Ann T', 60]]);
  eq(isoDay(s.start), '2026-12-01');
});
test('one file with several meetings', () => {
  const s = rd('Topic,Meeting ID,Start Time,Name (Original Name),User Email,Join Time,Leave Time,Duration (Minutes)\nC,1,12/14/2026 09:00:00 AM,Jo,jo@example.com,12/14/2026 09:00:00 AM,12/14/2026 10:00:00 AM,60\nC,1,12/21/2026 09:00:00 AM,Jo,jo@example.com,12/21/2026 09:00:00 AM,12/21/2026 09:30:00 AM,30\n');
  assert.deepEqual(s.map(x => [isoDay(x.start), x.entries[0].secs]), [['2026-12-14', 3600], ['2026-12-21', 1800]]);
});
test('Meet, date from the file name', () => {
  const [s] = rd('First name,Last name,Email,Duration,Time joined,Time exited\nAnn,Test,ann@example.com,1 hr 5 min,9:00 AM,10:05 AM\nBob,,bob@example.com,35 min,9:30 AM,10:05 AM\n', 'Course 2026-12-01 09-00 - Attendance.csv');
  eq(s.source, 'Meet'); eq(isoDay(s.start), '2026-12-01'); assert.deepEqual(s.entries.map(e => [e.name, e.secs]), [['Ann Test', 3900], ['Bob', 2100]]);
});
test('files that cannot be used are refused', () => {
  assert.throws(() => rd('Full Name\tUser Action\tTimestamp\nAnn\tJoined\t12/1/2026, 9:00:00 AM\nBob\tJoined\t12/1/2026, 9:00:00 AM\nCy\tJoined\t12/1/2026, 9:00:00 AM'), /during/);
  assert.throws(() => rd('a,b\n1,2'), /unknown/); assert.throws(() => rd(''), /unknown/);
});
const S = (order, start, entries) => ({ order, start, title: '', entries: entries.map(([name, email, h]) => ({ name, email, secs: h * 3600 })) });
test('people are matched across sessions', () => {
  const ss = [S(0, 1e12, [['Ann Test', 'ann@example.com', 2], ['Dupont Zoé', '', 1], ['Cy Young', '', 1]]), S(1, 1e12 + 7 * 864e5, [['Ann  TEST (Guest)', '', 1], ['Zoe Dupont', '', 2], ['Cy Young', '', 1]])];
  let r = build(ss);
  eq(r.people.length, 4); eq(r.people.find(p => p.email).total, 3 * 3600); eq(r.suggestions.length, 1);
  const [a, b] = r.suggestions[0];
  r = build(ss, { links: new Map([[b.key, a.key]]) });
  eq(r.people.length, 3); eq(r.people.find(p => p.key === a.key).total, 3 * 3600); eq(r.suggestions.length, 0);
});
test('same day grouping and threshold', () => {
  const ss = [S(0, 1e12, [['A', '', 1]]), S(1, 1e12 + 36e5, [['A', '', 1]]), S(2, 1e12 + 9e8, [['A', '', 0.1]])];
  eq(build(ss).cols.length, 3); const r = build(ss, { sameDay: true, minMinutes: 10 }); eq(r.cols.length, 2); eq(r.people[0].attended, 1); eq(hm(r.people[0].total), '2:06');
});
test('xlsx round trip', () => {
  const r = readXlsx(writeXlsx([{ name: 'A & B', rows: [['Zoé <x>', { v: 0.0625, s: 2 }, '', { v: 3 }]] }]));
  assert.deepEqual(r, { 'A & B': [['Zoé <x>', '01:30:00', '', '3']] });
});

test('Google Meet columns listed in its help page, times without a date', () => {
  const [s] = parseReport(parseCsv('First name,Last name,Email,Duration,Time joined,Time exited\nAnn,Test,ann@example.com,1 hr 5 min,9:00 AM,10:05 AM\n'), 'Course 2026-12-03.csv');
  assert.equal(s.source, 'Meet'); assert.equal(isoDay(s.start), '2026-12-03');
  assert.deepEqual(s.entries.map(e => [e.name, e.secs]), [['Ann Test', 3900]]);
});
test('Zoom columns with lower-case names, waiting room rows ignored', () => {
  const [s] = parseReport(parseCsv('Name (original name),Email,Join time,Leave time,Duration (minutes),Guest,In waiting room\nAnn (Annie),ann@example.com,12/22/2026 08:55:00 AM,12/22/2026 09:00:00 AM,5,Yes,Yes\nAnn (Annie),ann@example.com,12/22/2026 09:00:00 AM,12/22/2026 10:30:00 AM,90,Yes,No\n'), 'x.csv');
  assert.deepEqual(s.entries.map(e => e.secs), [5400]);
});

// Layout of a real Teams webinar report found in a public repository (25/12/2026), with invented people.
test('Teams webinar with registration columns and broken activity rows', () => {
  const t = '\t', pad = (...c) => [...c, ...Array(12 - c.length).fill('')].join(t);
  const [s] = rd([pad('1. Summary'), pad('Meeting title', 'Demo'), pad('Registered participants', '2'), pad('Start time', '4/17/26, 7:29:57 PM'), pad(''), pad('2. Participants'),
    pad('Name', 'First Join', 'Last Leave', 'In-Meeting Duration', 'Email', 'Participant ID (UPN)', 'Role', 'Registration First Name', 'Registration Last Name', 'Registration Email', 'Registration Time', 'Registration Status'),
    pad('One, Ann', '4/17/26, 7:31:47 PM', '4/17/26, 7:37:02 PM', '3m 30s', 'ann@example.com', 'ann@example.com', 'Attendee', 'ann', 'one', 'ann@example.com', '4/17/26, 7:21:17 PM', 'Registered'),
    pad('Bo (Guest)', '4/17/26, 7:35:36 PM', '4/17/26, 7:36:36 PM', '59s', '', '', 'Attendee', 'bo', 'two', 'bo@example.com', '4/17/26, 7:27:05 PM', 'Registered'),
    pad(''), pad('3. In-Meeting Activities'), pad('Name', 'Join Time', 'Leave Time', 'Duration', 'Email', 'Role'),
    pad('One, Ann', '4/17/26, 7:31:47 PM', '4/17/26, 7:35:04 PM', '3m 16s', 'ann@example.com', 'Attendee'),
    pad('One, Ann', '', '4/17/26, 7:36:48 PM', '', 'ann@example.com', 'Attendee'),
    pad('One, Ann', '4/17/26, 7:36:48 PM', '4/17/26, 7:37:02 PM', '14s', 'ann@example.com', 'Attendee'),
    pad('Bo (Guest)', '4/17/26, 7:35:36 PM', '4/17/26, 7:36:36 PM', '59s', '', 'Attendee')].join('\n'));
  assert.deepEqual(s.entries.map(e => [e.name, e.secs]), [['One, Ann', 210], ['Bo', 59]]);
});
