# Bonus consideration: My listings

We added My listings after submitting our revised proposal. If additions made after the proposal are eligible, we'd like this considered as one extra feature.

Core feature 1 covers editing a spot and seeing correction notes on that spot's details page. My listings gives contributors one private page to manage all the spots they added. They can see which spots have the most open notes, filter by note status and reopen a resolved note without asking the student to submit it again.

For example, if a student reports an incorrect address, the contributor can compare the address at the time of the report with the current one. If the contributor marked it resolved too soon, reopening the note keeps the original report and date.

## How to try it

1. With a fresh demo database, run `npm run seed` and `npm start`. Log in as `Alex Morgan` with the demo password `StudySpot!2026`.
2. Open **My listings**. Alex has two spots. Samuel C. Williams Library appears first because it has an open correction note.
3. Select **Open notes** and mark the library note resolved. Check **Resolved notes** to see when it was resolved.
4. Select **Reopen note**. The original note returns to **Open notes** and to the library's details page.
5. Log out and sign in as `Sam Rivera` with the same demo password. Sam sees a different set of listings and cannot manage Alex's notes.
