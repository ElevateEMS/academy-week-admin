# Elevate EMS Admin (was Academy Week Admin)

Bella's admin organizer for each cohort. **Course** side: cohort info from the sheet,
Setup Checklist, Changes for future classes (+ Future updates), Notes, and "+ New cohort".
**Academy Week** side: daily checklist + bag check, to-dos, staff paperwork and pay days,
shopping list, schedule, and per-student skills status, patient contact notes and conduct.

- **Site:** GitHub Pages (plain HTML/CSS/JS), https://elevateems.github.io/academy-week-admin/ (the elevateems GitHub, same as the Student Hub)
- **Data:** Firebase project `academy-week-5k7tx` (Firestore + Google sign-in, free Spark plan).
  Only gbrown@ and nbrown@elevateemsacademy.com can sign in (firestore.rules).
- **Google Sheets:** the "Elevate EMS Admin" Apps Script (was "Academy Week Admin Backend") (`../Code.gs`, NOT uploaded to GitHub)
  reads the Student Cohort Config sheet, each cohort's Student Roster tab and Staffing tab,
  and writes patient contact counts to Roster column P.

If `config.js` still has `APPS_SCRIPT_URL = 'PASTE'`, the app runs in **sample mode**
(pretend students and staff, saved in this browser only).

## Files to upload to GitHub
index.html, view.html, styles.css, app.js, schedule.js, config.js, defaults.js, store.js, sheets.js, manifest.json,
logo.png, favicon-32.png, icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png
Orientation rosters: roster.js, sigpad.js, sign.html (the students' signing page), orientation-roster-1.pdf and
orientation-roster-2.pdf (your form, 1 page for up to 15 students, 2 pages for more).

Keep the CNAME file GitHub made (it's what makes admin.elevateemsacademy.com work).
After changing a .js or .css file, bump the ?v= number on it in index.html so browsers load the new one.
To swap the logo: replace logo.png and the icon PNGs (same names).

(firestore.rules, firebase.json, .firebaserc and README.md stay on the computer. The rules
are deployed with the Firebase CLI.)

## What the app reads from the sheets
| Where | What |
|---|---|
| Student Cohort Config → Cohorts | Cohort Key (A), Status (F), Code / roster sheet ID (G) → the cohort dropdown |
| Cohort sheet → Student Roster | names B5:B34, Patient Contacts P, Status AB (Blocked students are hidden), settings box AG5:AG34 (JBL code, First Day, CPR date, Academy Week Start, Meet link, review dates) |
| Cohort sheet → Staffing | the Role / Slot grid: every name that isn't OPEN or — is working that day |

The app only changes: column P, a cohort's Status (config column F), and new cohorts
(the Student Hub script adds the config row and makes the folder + sheets; see
"Student Hub - add for New Cohort button.txt").

## Schedule + instructor link (Phase 2)
- The Schedule page edits each day's class schedule, stations, instructor notes and squads
  (squads carry forward to later days). New cohorts start from `DEFAULTS.schedule` in defaults.js,
  or from "Save this week as the template".
- Print = 2 pages per day (schedule.js draws them). The instructor link is `view.html?t=<secret>`:
  the app copies the whole week to `shared/<secret>` a moment after each edit. firestore.rules lets
  anyone *get* that one document (never list or write), so the link is only as private as the code in it.
