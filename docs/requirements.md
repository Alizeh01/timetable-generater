# Requirements analysis

## Actors

- **Timetable coordinator:** manages records, generates, edits, approves and exports the timetable.
- **AI service (optional):** suggests changes. It cannot change the timetable itself.

## Functional requirements

| ID | Requirement |
|---|---|
| FR-01 | Add, view, update and remove courses: code, title, weekly classes, instructor, section, laboratory needed |
| FR-02 | Register instructors: ID, name, assigned courses, available days and slots |
| FR-03 | Register classrooms: number, capacity, type |
| FR-04 | Configure working days and time slots |
| FR-05 | Generate a weekly timetable |
| FR-06 | Show course, instructor, classroom, section, day and time |
| FR-07 | Edit day, time, classroom or instructor, with validation first |
| FR-08 | Detect and report conflicts; never approve an invalid timetable |
| FR-09 | Save the data and export CSV or PDF |
| AI-01 | Turn a natural-language request into a proposal that the user confirms |

## Constraints

Two classes clash when they are on the same day and their times overlap, even partly.

| Constraint | Type in code |
|---|---|
| An instructor teaches one class at a time | `instructor` |
| A classroom hosts one class at a time | `room` |
| A section attends one class at a time | `section` |
| The instructor is available | `availability` |
| Room capacity is at least the section size | `capacity` |
| A laboratory course is in a laboratory | `roomType` |

## Assumptions

- The timetable repeats every week, and each session fills one time slot.
- A course record belongs to one section. The same code can be registered again for another section.
- A lecture may use a laboratory room if needed; the generator avoids it.
- An instructor is available unless a slot is marked unavailable.
- One person uses the app in one browser. There are no accounts and no shared data.

## Possible conflicts in the sample data

- Dr. Ayesha Khan teaches SCD to both sections.
- There is only one laboratory, and both sections need it.
- R-102 (40 seats) is too small for BSCS-5A (45 students).
- Dr. Sana Malik is unavailable on Wednesday, and Bilal Ahmed on Monday morning.
