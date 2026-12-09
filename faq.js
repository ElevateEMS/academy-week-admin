/* Settings → FAQ - How it works: short answers to "how does this work?" questions, grouped by page, with a search.
   Keep these in step with the app: when how something works changes, change its answer here in the same update.
   Answers are HTML (b, i only). */
const FAQ = [
  ['Staff & Pay', [
    ['How do I pay someone by the hour for extra work (like Academy Week prep)?',
      'Click their row in the Staff Directory → <b>Set up hourly work</b> (bottom left; it opens their pay window for the next Academy Week), or Staff → <b>Academy Week Pay</b> → their name → <b>+ Set up hourly work</b>. Fill in what it’s for, your hourly rate, and the days they can log. They get an <b>Hourly work</b> card on their Staff Portal: they log each shift (date, start, end, what they did) and, when they’re done, tap <b>Finalize &amp; sign</b> once, which locks their shifts. Once set up, they stay in the Academy Week Pay list (“Hourly · 3.5 hrs logged”). You see every shift in their pay window (you can add, change or delete one), and it’s paid with the rest of their pay, on their timesheet PDF and the Payroll tab, and counted toward the yearly limits. <b>Reopen</b> unlocks their shifts so they can fix them and sign again.'],
    ['How do I change someone’s hours for a day (like a late start on exam day, or longer hours for an EC in training)?',
      'Staff → <b>Scheduling</b> (or <b>View full schedule</b> on the Prep tab). <b>Everyone that day:</b> under the day’s heading, click <b>Staff hours 0800–1700 ✎</b>, type the new times (like 1030 to 1700) and Save. It goes straight onto the Staffing tab’s Staff Hours row. <b>One person:</b> click their slot → <b>Set different hours</b> → their start and end → Save; their slot shows a small tag with their hours. Either way they see it on their Staff Portal, and their pay window uses those times. Someone with their own hours keeps them when you change the day’s; <b>Same as the day</b> undoes it.'],
    ['How do I pay someone differently from their Staffing slot for one day ("Pay as")?',
      'Staff → <b>Academy Week Pay</b> → tap their name. On a day without times yet, change that day’s role (for example an EC working an Assistant slot, set to <b>EC &amp; Equivalent</b>). It saves right away, a small tag shows their real slot, and their Staff Portal shows the new pay. They stay in their slot on Scheduling, so station counts don’t change. A day that already has times: change the role, then <b>Save</b>.'],
    ['When can I open someone’s pay window?',
      'Any time from the <b>Academy Week Pay</b> card on the Staff page (tap their name): every day of the week shows, including future ones. It also opens from the <b>💵 Pay</b> item on their last day on the Academy Week page, and from <b>Also owed</b> for anyone still unpaid from an earlier cohort.'],
    ['What does "about $" mean on Academy Week Pay?',
      'It’s an estimate: days without times count as about 8 hours at that day’s pay rate, plus any extra pay and flat-rate jobs. It becomes the exact amount once every day has times.'],
    ['What do the statuses on Academy Week Pay mean?',
      '<b>Scheduled</b> before the week, <b>Working today</b> / <b>Worked</b> during it, <b>Last day today · payment due</b> on their last day, <b>Payment due · since …</b> after it until they’re paid (both in red), and <b>Paid ✓</b>. Volunteers aren’t listed (they’re never paid). The card always shows the next Academy Week.'],
    ['How do I add patients or assistants to a day other than the exam?',
      'On the cohort’s <b>Staffing tab</b>, type <b>OPEN</b> in a Patient (or Assistant) slot on that day. After ↻ on Scheduling it shows on that day as an OPEN slot to fill, and sending to the Staffing tab keeps it. To remove it, change it back to “—”. The exam day always has one per station.'],
    ['How do flat-rate jobs (admin help, photographer) get paid?',
      'Put them in an <b>Other</b> slot on Scheduling, with what it’s for and the amount. It counts in their “+” estimate and on Academy Week Pay right away, and goes on the Payroll tab on the day itself.'],
    ['Where do I mark a paper W-9?',
      'Click their row in the Staff Directory → tick <b>W-9 received on paper</b> → Save. Their W-9 column shows ✓ and the Staff Portal stops reminding them. Someone who sent their W-9 from the Staff Portal doesn’t get the box (it’s already on file).'],
    ['Who gets a 1099?',
      'Anyone paid $2,000 or more in a calendar year (the federal threshold as of 2026). The Staff Portal’s W-9 pop-up tells staff they won’t be issued a 1099 under that. Reimbursements don’t count toward it.'],
    ['What do the yearly pay limit alerts do?',
      'You and Nick get one email when someone’s pay for the year reaches $1,500, and one at $2,000 (the 1099 line on the Staff Directory’s bar). Reimbursements don’t count toward it.'],
    ['When does availability lock?',
      'Two weeks before that Academy Week starts. After that staff can’t change it in the Staff Portal; they reach out to you. If someone marks <b>Unavailable</b> on a day they’re already on the Staffing tab, you both get an email.'],
    ['Why doesn’t a change typed straight into the Staffing sheet show in the Staff Portal right away?',
      'The portal keeps a copy of each Staffing tab for up to 10 minutes so it opens faster. Changes made from the app’s Scheduling page show right away; changes typed into the sheet by hand show within 10 minutes.'],
    ['How do I reset someone’s Staff Portal password?',
      'Click their row in the Staff Directory → <b>Reset their Staff Portal password</b> at the bottom. They set up their account again with their name and phone number.'],
    ['Where are staff shirt sizes and the shirt links?',
      'Sizes (and the <b>Quarter zip</b> box for the regulars) are in each person’s edit window. The <b>shirt icon</b> on the left of the Staff Directory title lists who needs which shirt, the count by size for ordering, a Made ✓ for each person, the Amazon links (tap the pencil to paste one), and a printer icon for Ninja Transfers.'],
    ['What’s the Additional Role box for?',
      'Just a label after their role in the Staff Directory, like “Patient · Admin assist”. It doesn’t change pay: flat-rate pay is set on Scheduling.'],
  ]],
  ['Feedback & Forms', [
    ['When do the feedback PDFs save, and where do they go?',
      'On their own at 7 PM on any day new answers came in (and later that night if more arrive), into the cohort’s <b>Admin - &lt;cohort&gt;</b> Drive folder: “Peer Evaluations” and “Instructor &amp; Course Feedback”. The old copies go to the Drive trash. To save them sooner, use <b>Save PDFs</b> under the feedback on the Students page.'],
    ['How do I keep test answers out of the real numbers?',
      'Use a cohort whose name starts with “Test”. Its answers never count on the Bulletin or in Staff totals; an instructor with only test feedback shows “test only”. Ask Claude to delete test answers when you’re done.'],
    ['Who’s listed on the Instructor & Course Feedback form?',
      'Nick and Bella first, then everyone who has worked an <b>Instructor or EC slot</b> on Staffing from Day 1 through that day (volunteers in those slots too). Assistant and Patient slots aren’t listed.'],
    ['How do I change an instructor’s name on the feedback form?',
      'Click their row in the Staff Directory → <b>Name on the Instructor &amp; Course Feedback forms</b> (like “Captain Lugo”). Blank uses their first name.'],
    ['How do I get the QR codes onto the projector?',
      'Open the form’s QR (the QR button on its to-do) → <b>Download QR</b>. It saves a projector-sized picture to put in Drive or your slides. The link never changes for a cohort, so one download lasts the week.'],
  ]],
  ['Emails', [
    ['How do I change the order of my email templates?',
      'Settings → <b>Email Templates</b>: drag a template up or down the list and let go (on a phone or iPad, press and hold first). The order saves right away and is used everywhere, including emails due on the same day in a cohort’s Emails box. Inquiry replies stay at the bottom.'],
    ['When does the "book codes left" warning show?',
      'When you’d have 1 or 0 unused codes left once every student who’s waiting gets one (bought the book, no code yet, Book code email not sent). The Emails box and the Morning Email use the same rule. Add codes in <b>Settings → Book Codes</b>.'],
    ['What does the "Emails start" date mean?',
      'Each cohort’s Emails box started on a certain day. Emails that were due before then were handled by hand, so they don’t show up as due.'],
    ['What does the × on an email row do?',
      'Marks that email <b>not needed for this cohort</b>, so it stops showing. Only some emails have it.'],
    ['When does the Morning Email come, and what’s in it?',
      'Between 8 and 9 AM, only on days something’s due: emails to draft (grouped by cohort), to-dos that are due, Bulletin reminders, info-request follow-ups, book codes running low, and who to pay. Nick gets his own copy without the email drafts. Quiet days: no email.'],
  ]],
  ['Bulletin & Admin', [
    ['How does Time Worked (the Time button) count our hours?',
      'Tap <b>Time</b> (next to Test Bank and Staff; on a phone, the Time tile on the Admin page). Each week (Sunday–Saturday) shows Bella and Nick: hours, what that comes to at the pay rate (Settings → Preferences → <b>Pay Rate</b>), and where the time came from. <b>App</b>: counted by itself while you’re using the Admin app (clicks, typing, scrolling, taps); after 5 minutes with none it stops, so walking away doesn’t count. <b>Claude</b>: Bella’s Claude Code business time, added every night by the Time Sync script on her Mac (Claude chat isn’t included: use + Add time). <b>Timer</b>: tap <b>Start timer</b> for physical work like packing; it shows on the Time button (rose, on every page and device) until you tap it and <b>Stop</b>. Forgot to stop it? Type the real stop time before you tap Stop. <b>Added</b>: + Add time, for either of you (Claude chat, calls, meetings). A minute counted two ways (say, the app while a timer runs) counts once. Tap a name for each day; × deletes a timer or added entry. <b>Paying yourselves</b> (together, from the joint account): <b>Not paid yet</b> at the top is both of you together since the last payment. <b>Record payment</b>: type what you actually paid (it starts at what the app says; pay less or more if you like), the day it covers through, and a note. Whatever the amount, everything through that day is settled, and only time after it counts toward the next one. <b>All weeks</b> lists every payment (what you paid and what the app said then; × removes one) and every week since Oct 1 with ✓ Covered or Not paid yet; tap a week to open it.'],
    ['How does the Test Bank work?',
      '<b>Test Bank</b> (Admin header, next to Staff) has every chapter’s questions, grouped by module: <b>Quiz</b> (the chapter quiz, in order), <b>Specialty</b> (the 5-part NREMT-style case) and <b>All questions</b> (everything in the chapter: quiz questions, then the test bank, then the specialty parts, each tagged where it’s used; the switch above the list shows <b>All</b>, <b>On quiz</b>, <b>On Module N exam</b> or <b>Not used</b>, the ones on neither). The right answer is green with a ✓. To change it, click another choice and confirm; for select-all, drag &amp; drop and dropdown questions, use <b>Change the right answers</b>. The pencil fixes the wording or page reference. Every change shows under <b>History</b> on that question, and ⌘Z undoes it. The <b>⊕ / ⊖</b> icons by a card’s pencil add it to or take it off the chapter quiz (each asks first). That builds each quiz: 18 of yours + 2 specialty = 20 (the counter turns green, and the chapter gets a ✓). <b>Specialty</b> is each chapter’s 5-part case: every quiz uses <b>Parts 1 and 2</b> (always, back to back), and each module exam uses one whole case (all 5 parts, back to back): pick it with <b>Case study</b> on the exam page, or <b>Use this case on the Module N exam</b> on the Specialty tab. Parts 2–5 show a “Continuing the scenario” box with the scene from Part 1 (fix it with the pencil on <b>Case setup</b>). The <b>test-sheet icon</b> by the pencil puts a question on that chapter’s module exam (it asks first; the icon fills in and the card says ✓ On Module N exam; click it again to take it off). Each <b>Module exam</b> in the list shows its questions by chapter with a counter: 65 of yours + 5 specialty = 70. Taking a question off a quiz that’s also on the exam asks whether to take it off the exam too. <b>+ New question</b> adds your own (multiple choice, select all or true / false), marked “Yours”; only yours can be deleted. Clinical Readiness and Pharmacology are at the bottom of the list. <b>Preview as student</b> (the ▷ icon right after the chapter or exam title) opens the real student screen with your current questions, shuffled: take it like a student, then see exactly what students see at the end (a chapter quiz shows the review of their answers; a module exam shows only the score). The <b>×</b> at the top right (preview only; students don’t have it) leaves without submitting. Nothing is saved.'],
    ['What is NREMT Practice?',
      '<b>NREMT Practice</b> (top of the Test Bank list) is the students’ practice for the NREMT, never graded. It uses every chapter question (quizzes, test banks, specialty cases and module exam questions), never Clinical Readiness or Pharmacology, so edits in the Test Bank show up there on their own. <b>Study Mode</b>: students pick categories (the six from JBL TestPrep) or modules/chapters, how many (10–120), a stopwatch, specialty-style questions on or off (cases, select all, drag and drop, dropdowns) and questions they got wrong before; <b>Check answer</b> shows right or wrong, the right answer and the page to read. <b>NREMT Simulation</b>: 70–120 questions in the category mix, 2 hours, no going back; after question 70 it stops once it’s sure they’re above or below 80% (about 90% or 70% at question 70), otherwise question 120 decides; time running out before question 70 = not passed; at most one specialty case. Both end with the score, each category and a review of what was missed. <b>Past attempts</b> shows a score chart and every session (tap one to review it). Clicking it opens the student page as a preview (nothing is saved; Past attempts starts with sample sessions); the <b>ⓘ</b> next to × shows what’s in each category and how both modes work. Chapter quizzes now show students a review after they submit (their answer, the right answer and the page); module exams still show only the score. It goes live with the Student Portal.'],
    ['How do "Remind me" sticky notes work?',
      'Tap the bell on a sticky note and pick a date. From that day it’s in the Morning Email every morning, and the note is highlighted, until you clear it or pick a new date.'],
    ['How do repeating and snoozed to-dos work?',
      'A repeating to-do never goes to the done list: checking it moves it to its next date. <b>Snooze</b> moves it just once, to the snooze date, and keeps its usual schedule after that.'],
    ['How do Inquiry reply drafts work?',
      'New inquiries are checked every hour. <b>Make reply draft</b> writes a reply into your Gmail Drafts (gbrown@), where you review and send it yourself.'],
  ]],
  ['Course & Academy Week', [
    ['How do I put an instructor on a station?',
      'Academy Week page → that day’s <b>Schedule</b> → <b>Station Content</b>: the <b>Instructor</b> box beside each station’s topic lists everyone in an Instructor or EC slot on Scheduling that day (or pick <b>Type a name…</b>). One name per station. The printout and instructor link then show an <b>Instructor</b> column between Topic and Content; a day with no instructors picked prints as before. It only puts the name on the schedule: Scheduling and pay don’t change, and the Schedule Template never keeps names.'],
    ['How do I share a cohort with a partner, or message them about it?',
      'Course Details → <b>Partners</b>. Not shared yet: tap <b>Not shared</b> to pick a partner and how much they see. Once shared, each partner has a line: the <b>speech bubbles</b> open your messages with them about this cohort, and their <b>name</b> opens what they see (change the level or Stop sharing). Tap the word <b>Partners</b> on the left to share with another partner. When they send something new, a red <b>new message</b> line shows under their name until you open it.'],
    ['What do I do when someone enrolls?',
      'Nothing, if they used the Tally enrollment form: they’re added to the cohort they picked, in its first empty roster row, as <b>Last, First (Preferred)</b> with their email, their phone (as the name’s note) and their Textbook / payment ticks. They show up in the app, their <b>Welcome email</b> shows up in the Emails box to draft, and the next Morning Email lists them under <b>New enrollments</b>. Sort the roster sheet yourself whenever you like; the app always lists students A–Z.<br><br><b>Enrolled some other way?</b> Add them to the roster yourself the same way: <b>Last, First (Nickname)</b>, their email, their phone in the name’s note.<br><br><b>Joining after the cohort’s orientation?</b> Click their name on the Students page → <b>Enrollment and payments</b> → <b>Orientation</b> and set their own date, so their payment dates and emails follow it.'],
    ['A student’s name or email changed. How do I update it?',
      'Open their student page (click their name on the Students page), then click their name at the top. Don’t change it on the roster sheet: the app and the Student Hub would lose track of them. Changing it here updates the roster and keeps all of their records together.'],
    ['How do I move a student to another cohort?',
      'Open their student page (click their name on the Students page), click their name at the top and pick the new class under <b>Cohort</b> (Active and Upcoming cohorts), then <b>Next</b>. The “Are you sure?” lists everything first. Their roster row (ticks and notes included) goes into the new cohort’s first empty row and comes off the old roster (it isn’t a drop), and their emails already sent, book code and notes go with them. Custom orientation and payment dates are cleared, since the new cohort has its own. Anything already in the Student Hub stays with the old cohort: mid-course, a student only moves with a start-over enrollment, as a new row.'],
    ['How does the Students page work?',
      'A cohort opens on it (<b>Students</b> in the middle of the header, between Course Details and Academy Week). <b>Roster</b> is the everyday view: a column for each stage of the course, from CPR to the NREMT exam. <b>Enrollment ▸</b> (top left) opens their email (with a copy button), textbook (a book once they buy it, with a check once their code is issued: point at it for the code and date), payments, orientation and first class paperwork right after their name; the rest slides to the right. A rose dot on it means something in it is overdue. The Emails box’s people icon opens the Roster with it open. The <b>Roster | In-Person</b> toggle switches views. <b>In-Person</b> has everything done at Academy Week: patient contacts, skills, psychomotor, last class paperwork, final disposition, conduct and peer evaluations. Click any name for their student page: <b>Overview</b> (contact, enrollment and payments, notes, conduct), <b>Coursework</b> (grades and assignments) and <b>Academy Week</b> (attending, patient contacts, skills, exams and dispositions).'],
    ['What do the dots next to a student’s name mean?',
      '<b>Gold</b>: a late enrollee (they joined after orientation and have their own orientation date). <b>Gray</b>: a make-up orientation (it goes away 2 days after their make-up date). <b>Rose</b>: they still need their own orientation date. Tap the dot to see or set their orientation; on a Mac, hovering shows the date.'],
    ['Can I change roster boxes from the app?',
      'Yes. On the Roster view, click a cell (Paperwork, CPR, Clinical Clearance…) and change it in the pop-up, or tick it on their student page. Notes and portal status are on their student page; a Paused student’s name is highlighted on the Roster. Dropped &amp; withdrawn students are listed under the roster. It saves straight to the cohort sheet, so the sheet stays your up-to-date backup. Changes made in the sheet show up after <b>Refresh from the Google Sheet</b> (Settings menu). With no internet, changes wait and send once you’re back online.'],
    ['How do I enter a final exam and course grade?',
      'Click their <b>Course grade</b> on the Roster view (or <b>Edit</b> under Grades on their student page’s Coursework tab). Type their <b>pre-final grade</b> from JBL, then their <b>final exam</b> score; a <b>retake</b> counts if it’s higher. The <b>final course grade</b> is worked out as pre-final 70% + final 30%, or type the total from JBL under <b>Or type the total</b>. The sheet gets the final that counts (column S) and the course grade (T). Under 80 on either shows in orange.'],
    ['Where do I see a student’s clinical clearance, clinical site and clinical paperwork?',
      'Their student page → <b>Coursework</b> → <b>Clinicals</b>. <b>Clearance</b> turns green (<b>✓ Cleared</b>) once their Clinical Agreement, Vital Signs Practice, review session assessment (cohorts from Spring 2027 on) and Clinical Readiness attestation are all done; click it to see what’s missing. CPR and the background check aren’t part of it (they aren’t needed to start clinicals) and keep their own columns. The Roster’s Clinical Clearance column and the partner site use the same rule. <b>Clinical site</b> shows Elevate EMS (a Clinical Request) or the agency they self-scheduled with, from their portal; click it to change it, for example if a student who self-scheduled needs your help. <b>Contacts</b> is their running total. <b>Paperwork</b> shows once they submit their contact sheets and Clinical Training Record. Pick a <b>Review</b>: Approved, Needs revisions or Rejected; for the last two, add a note: the student sees it, with your note, on their Patient Contacts card in the portal (from the 2027 portal update on).'],
    ['When do quizzes and exams lock? Can a class have its own deadlines?',
      'Course Details → <b>Deadlines</b>. <b>Standard</b> (every class unless you change it): all coursework (every chapter quiz, the Pharmacology Quiz, the Clinical Readiness Quiz and all 5 module exams) locks 24 hours before Academy Week starts. <b>Custom</b> is for a class that follows a strict schedule (like Hatzalah): each quiz and exam gets its own date and time. <b>Fill from Schedule</b> puts each week’s chapters (and module exams) at 11:59 PM on the Saturday that ends that week (weeks run Sunday to Saturday), and the Clinical Readiness Quiz with the Module 2 Exam; change any of them, then Save. Blank = the standard deadline. Custom also makes the schedule say <b>Course Schedule</b> instead of Suggested Schedule (the doc’s heading and the Student Portal). The Student Portal uses these from January.'],
    ['How do I give one student more time on a quiz or exam?',
      'Their student page → <b>Coursework</b> → <b>Quiz &amp; exam deadlines</b> → <b>Extend a quiz or exam</b>: pick it, the new date and time, and a note if you want. It shows there with who extended it and the old deadline; × takes it away.'],
    ['How do I check off a student’s review session assessment?',
      'Before clinical shifts, students (Spring 2027 on) attend a review session and demonstrate a patient assessment. After a session, open <b>Review sessions</b> in Course Details and tap that date: each student who signed up has <b>Completed</b> (ticks it on the roster and counts for clinical clearance) or <b>Didn’t attend</b> (they can sign up again; <b>Undo</b> takes it back). You can also tick it in their <b>Clearance</b> pop-up on their student page. Until everyone from a past date is checked off, the Morning Email lists them with an <b>Open in Admin</b> link to that date.'],
    ['What counts in the Assignments column?',
      'The Student Hub’s 10 assignments: First Class Paperwork, Orientation Roster, CPR Card, Fingerprinting, Clinical Agreement, Vital Signs Practice, Clinical Readiness, Patient Contacts (done at 10; at least 5 to attend Academy Week), Academy Week Attestation and the Test Prep Practice Quiz. Schedule Clinicals is info only, so it doesn’t count.'],
    ['How do I monitor a student?',
      'Open their student page and click <b>Monitor student</b> next to their name. Write what you’re monitoring them for and <b>Save</b>. The button turns orange and says <b>Monitoring</b>, their name turns orange in every Students view (point at it for your note). Click <b>Monitoring</b> again and <b>Stop monitoring</b> when they’re back on track.'],
    ['Why is a Roster box rose?',
      'It’s past its deadline and not done (the Student Hub’s deadlines): First Class Paperwork after the first day of class (a late enrollee: their own orientation), Background Check after 1 month before Academy Week, Academy Week Attestation after 8 AM the day before Academy Week, and the CPR card after the last day of Academy Week. Point at the box to see “Overdue”.'],
    ['What do I do with an outside psychomotor tester’s results?',
      'Open them (Additional Psychomotor Exam Candidates, or Admin → Bulletin for a private exam): the <b>What to do</b> card shows the steps for them. <b>VA-EMT Re-entry, Challenge, Legal Recognition and Reciprocity</b> go through the OEMS Portal: announce an EMT Psychomotor Competency Verification session (Course Request; your medical director verifies), issue them the PIN to enroll, then upload the <b>Export for VAOEMS</b> PDF and submit results; OEMS releases them to NREMT. <b>NREMT Re-Entry</b>: <b>Export for NREMT</b>, then email the PDF to exams@nremt.org from the email on the sender’s NREMT account (the card has To, Subject and the email to copy). Pick <b>Sending as</b> Nick or Bella: their EC # goes on the PDF and in the email. No eligibility letter is needed anymore.'],
    ['How does psychomotor exam tracking work?',
      'Click anyone’s <b>Psychomotor</b> cell (Roster, Academy Week view or their student page) for Medical, Retest, Trauma, Retest (Testing / Pass / Fail) and Notes. It reads and writes the cohort sheet’s Psychomotor Exam tab, so either one works. To set how many Medical and Trauma stations are running (1 to 3 each, separate rooms), click the <b>Psychomotor Exam</b> header on the Students → <b>In-Person</b> tab; you can do it any time before exam day, and the Medical / Trauma headers show the count when there’s more than one, like Trauma (2). <b>Now testing</b> at the top of that tab (on psychomotor exam day only) shows who’s at each station. Only one person can be Testing per station. With 2 or more stations, their pop-up shows a row for each one (Medical, Trauma 1, Trauma 2…): pick their result in the row for the station they’re going to, and that’s their station. A station someone else is testing at shows who’s in it and can’t be picked. Once both stations (or their retests) are Pass, their roster Psychomotor Exam turns to Pass on its own; you can still change it. People who only come to test are under <b>Additional Psychomotor Exam Candidates</b>: the <b>+</b> by that title puts them on the tab, and clicking a note lets you edit it.'],
    ['What puts the bag check on a day’s To Do?',
      '<b>Settings → Templates → Every day</b>: everything on that list goes on Day 1–5’s To Do (not Prep or Finalize), and “Bag check” is one of them. Any to-do with “bag check”, “check bags”, “verify bags” or “put together bags” in it opens the bag pop-up, and checks itself off once every bag in use that day is checked. To have it only on some days, move it from Every day to those days’ lists.'],
    ['Where’s the Reset test cohort button?',
      'Open the Test cohort → Course page → <b>Course Details</b> box → the status pill (Upcoming / Active / Former) → <b>Reset test cohort</b>, at the bottom of that menu. It only shows on Test cohorts, and you type the cohort’s name to confirm.'],
    ['What does Reset do on a Test cohort?',
      'Puts it back to brand new: clears its app data, its sheet’s rows and Course Details, and sends its folder’s files to the Drive trash. There’s no undo.'],
    ['What goes in "Do before next cohort", and when does it show up?',
      'Changes for Future Classes on the Admin page. Each one shows on the next cohort’s <b>Setup Checklist</b> (and its Course To-Do once the rest of the checklist is done). With no Upcoming cohort yet, they land on the next one you add.'],
    ['How do Clinical Requests get onto the Course To-Do?',
      'Every hour, new rows from the Clinical Request form become a “Schedule clinicals: name” to-do, linked to their Clinical Tracking row. Checking off the to-do ticks <b>Confirmed</b> in the sheet, and ticking Confirmed in the sheet checks off the to-do.'],
    ['How do I name a contract or custom cohort (like Hatzalah)?',
      'Type the whole name, e.g. <b>Hatzalah Spring 2027</b>. Nothing gets added to it. New cohort: type it as the name; Season “From the name” picks Spring 2027, and Display name can stay blank. A cohort that already exists: open <b>Edit Course Details</b> (pencil) and type the whole name in <b>Display name</b>. Its original name stays as its ID behind the scenes. Display name is what shows in the app, on the partner site, on the Drive folder and (once it’s live) in the student portal. <b>Season</b> and <b>Year</b> don’t show in the name: they set the pricing, the late-enrollment wording and where it sits in the cohort order. Pick <b>Custom</b> when it shouldn’t follow regular pricing or the season order.'],
    ['What happens when a cohort becomes Former?',
      'Its students only see the Resources tab in the Student Hub, and its folder moves to Former/Test Cohorts. Roster signatures and roster lists come out of the app’s database (can’t be undone; the finished roster PDFs stay in Drive). The automatic checks stop for it (Clinical Requests, overdue payments, Tally sign-ups, 7 PM feedback PDFs), the Morning Email stops listing it, and its Academy Week comes off the Staff Portal and pay estimates (anyone unpaid shows under Also owed). A pop-up lists all of this before you confirm. You can flip it from <b>Finalize → Final Steps → Flip cohort to Former</b>, too.'],
    ['What happens when a cohort becomes Active?',
      'Students on its roster can log in to the Student Hub. Its emails, Morning Email, automatic checks and staff schedule keep running as they did while Upcoming. Making a Former cohort Active again moves its folder back and restarts the checks.'],
    ['When does orientation roster signing go live for real cohorts?',
      'In December, once the Student Hub has its card. Until then it only works on Test cohorts.'],
  ]],
  ['Records & Backups', [
    ['How do I export a cohort’s files?',
      '<b>Course Details → Export</b> (next to Cohort folder and Cohort sheet), or the <b>Export</b> button on the Final Steps line “Export cohort files from app/sheets”. It downloads one zip, “&lt;cohort&gt; Cohort Files (exported &lt;date&gt;).zip”, and saves a copy in the cohort’s Admin folder. Inside: <b>&lt;cohort&gt; Course Records.xlsx</b> (Summary, Students, Enrollment &amp; Payments, Academy Week, including warnings/conduct and notes) plus an Excel copy of every Google Sheet in the cohort’s folder. Sticky notes and monitoring notes aren’t in it. It takes up to a minute and ticks the Final Steps line. Export as often as you like; each one is a new dated file.'],
    ['How do I save one student’s record?',
      'On their student page, <b>Save record</b> (bottom of the page). It saves a PDF, “&lt;Name&gt; - Student Record (&lt;date&gt;).pdf”, in the Admin folder, with everything the app has about them, <b>including monitoring notes</b> (only here, never in the cohort export). When you drop or withdraw someone, <b>Save their record now</b> is ticked in the Drop pop-up and saves it before anything changes. Already dropped? Use <b>Save record</b> next to their name in <b>Dropped &amp; withdrawn</b> under the Roster. Their roster row is gone by then, so that one has only what the app still keeps.'],
    ['Is the app backed up?',
      'Yes, every night around 2 AM. Each Active and Upcoming cohort’s app data is saved as a JSON file in its Admin folder (the last 14 nights are kept). Everything else (templates, settings, Bulletin, staff, scenarios) goes to <b>Master Keys → Admin Templates → App Backups</b>. A Former cohort is saved only when something in it changes, and those files are never trashed. You’ll only hear about it if something’s wrong: a red line at the top of the Morning Email.'],
    ['How do I remove a finished cohort from the app?',
      '<b>Finalize → Final Steps → Remove from app</b> (the last line). It only works once the cohort has been <b>exported</b> (a real Export, not a hand tick) and <b>flipped to Former</b>. Type the cohort’s name to confirm. A final backup is saved first, then the app’s data for that cohort is cleared. Its Google Sheets, Drive folder, config row and your zip aren’t touched. If it’s your most recent finished cohort, the pop-up suggests keeping it until the next one finishes, but you can still remove it. There’s no undo.'],
  ]],
  ['General', [
    ['Can I undo something?',
      'Yes: <b>⌘Z</b> undoes your last change in the app, and keeps going back (up to 50 steps). <b>⇧⌘Z</b> (or ⌘Y) redoes it. A note at the bottom says what it undid. One click is one step: deleting, adding, ticking or editing a to-do, a shopping, packing or checklist item, a sticky note, a warning and so on. While you’re typing in a box, ⌘Z undoes your typing instead. It can’t undo anything that also went to Google (roster boxes and grades in the cohort sheet, drops, moves, exports, records, Gmail drafts); it says so, and you change those back there. If something changed again since (Nick edited it), it’s left as is. Reloading the app starts fresh.'],
    ['Why doesn’t a change show up right away after an upload?',
      'Reload the app (or close and reopen it). GitHub can take up to 10 minutes to serve the new files. A Home Screen app: swipe it away in the app switcher and open it again.'],
    ['How do I change how the app looks?',
      '<b>Settings → Preferences → Look</b>: Navy header, Warm work or Calm. It’s your own choice and follows you to every device; Nick picks his own.'],
    ['What works offline?',
      'Notes, to-dos and sticky notes save offline and sync when you’re back. Inquiry and partner saves, Course Details, Quick Log expenses, Clinical Request confirmations and roster changes from the Students page wait in an outbox and send once you’re online. Anything that needs the sheets right away (like pay) needs a connection.'],
  ]],
];

// Opens on the categories (tiles); tap one for its questions (← All categories goes back). Searching looks in every category.
function faqBody() {
  const q = String(S.faqQ || '').trim().toLowerCase();
  const plain = h => h.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const item = ([qq, a], open) => `<details class="faq-item" ${open ? 'open' : ''}><summary>${esc(qq)}</summary><p>${a}</p></details>`;
  let body;
  if (q) {
    const groups = FAQ.map(([g, items]) => [g, items.filter(([qq, a]) => (g + ' ' + qq + ' ' + plain(a)).toLowerCase().includes(q))]).filter(([, l]) => l.length);
    body = groups.length ? groups.map(([g, items]) => `<h3 class="faq-group">${esc(g)}</h3>${items.map(x => item(x, true)).join('')}`).join('')
      : '<p class="empty">Nothing matches that. Try another word.</p>';
  } else if (S.faqCat != null && FAQ[S.faqCat]) {
    const [g, items] = FAQ[S.faqCat];
    body = `<button class="link faq-back" data-act="faqBack">← All categories</button><h3 class="faq-group">${esc(g)}</h3>${items.map(x => item(x, false)).join('')}`;
  } else {
    body = `<div class="faq-cats">${FAQ.map(([g, items], i) => `<button class="faq-cat" data-act="faqCat" data-c="${i}"><b>${esc(g)}</b><span>${items.length} question${items.length === 1 ? '' : 's'}</span></button>`).join('')}</div>`;
  }
  return body;
}
function faqModal() {
  return `<div class="overlay" data-act="faqClose"><div class="modal faq-modal" data-stop>
    <div class="modal-head"><h2>FAQ - How it works</h2><button class="x big" data-act="faqClose" aria-label="Close">×</button></div>
    <div class="faq-search"><input id="faq-q" type="search" placeholder="Search" value="${esc(S.faqQ || '')}" autocomplete="off"></div>
    <div class="modal-body faq-body">${faqBody()}</div>
  </div></div>`;
}
// The search box filters as you type: only the answers below it are redrawn, never the box itself (redrawing the box
// on every letter made an iPhone keyboard drop or double letters).
document.addEventListener('input', e => {
  if (!e.target || e.target.id !== 'faq-q') return;
  S.faqQ = e.target.value;
  const b = document.querySelector('.faq-modal .faq-body');
  if (b) { b.innerHTML = faqBody(); b.scrollTop = 0; } else render();
});
