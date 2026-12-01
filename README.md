# Splitwiser

A phone app for group trips: log what everyone spends in any currency, keep flights and hotels in one place, and see who owes whom in SGD at the end.

- Works on iPhone and Android from a link. Add it to the home screen to use it like an app.
- No sign-up for your friends: they open the invite link and start logging.
- Receipt reading happens on the phone itself (free, no AI service). Always check the amount it finds.
- Entries saved without signal sync when the phone is back online.

## How it works
- **Start page**: pick one of your trips, create a new one, or join one.
- **Create a trip** in 6 steps (the last one is a check-and-confirm screen): name and dates; countries (sets the currencies, with today's rates you can edit); number of people, your name and a trip password; flights; hotels. Flights and hotels can be read from a booking screenshot or typed in.
- **Joining**: friends need the invite link (or trip code) **and** the trip password. The creator then approves each person. The trip can't have more people than the number the creator set. The creator can remove people and add people who don't use the app.
- **Tabs inside a trip**: Overview (flights, trains, activities and tickets, hotels, total spent, check-in and seat reminders), Statement (every entry by day with a running total), Log (add spending; read a receipt photo), Owes (who pays whom in SGD), People (invite, approve, remove, trip settings, PDF and Excel export for the creator).
- Tap a flight for terminals, gate, booking number and airline code, check-in and seat checkboxes, a live-status link, and an "Add to calendar" file with reminders 24 hours and 3 hours before.
- Bookings and receipts can be read from PDFs (exact text; scanned PDFs are read like photos) or photos/screenshots (cleaned up first: enlarged, grey, contrast stretched, read as one block so prices stay on their line). Several files can be picked at once.
- Hotels: hotel name, room type, check-in/out dates and times, booking number and total cost are filled in for you to check. Each room type is its own entry under one hotel card. Per hotel, choose “Split by room” (each room’s cost shared by the people in it) or “Share hotel total” (all rooms added up and shared equally by everyone staying there).
- Receipts: total (with cents), currency, the receipt's own date and time (or now), shop name, and the items bought (in Notes).
- Tap any flight, hotel or train to see its details and open its tickets: photos, screenshots and PDFs (up to 5 MB each, up to 8 per entry).
- Receipts, screenshots and PDF tickets are stored inside their trip and only that trip's members can see them. Everyone in the trip can open them until 1 year after the trip's end date; after that the database rules hide them and the app deletes them the next time the creator opens it. Only the person who added a file, or the trip creator, can delete it. The creator can download all of a trip's files as a .zip, delete a trip's files, or delete files across all their trips. PDF and Excel exports are saved on the phone, never uploaded.

## Security
- Only people the creator approves can open a trip. Joining needs the invite link, the trip password (chosen by the creator, at least 6 characters) and the creator's approval. The head count can't be exceeded.
- Only the creator can set or change the flights, the trip dates and the head count (with a confirm step). Everyone in the trip can add hotels, trains, spending and transfers; each entry can then only be changed or deleted by the person who logged it, or by the creator (enforced by the database rules too).
- Seat and check-in ticks are personal and stay on each phone.
- No web links can be saved anywhere: they're removed from text as it's typed, again before saving, and the database rules reject them.
- Only real JPG photos and PDFs can be stored (checked on the phone and by the database rules); anything else is refused and never opened.
- The page only loads code from itself, Firebase (Google) and jsDelivr (with fingerprint checks on the add-on libraries), and refuses to run inside another website.
- It's a web app, so it can't reach anything else on the phone: no contacts, passwords, messages or location. Photos and files are only read when someone picks, pastes or drops them in.

## Setup
1. Create a Firebase project. Turn on Firestore (production mode) and **Anonymous** sign-in.
2. Paste the project's web config into `config.js`.
3. Paste `firestore.rules` into Firestore → Rules and publish. The rules enforce the password, approval and head-count limits.
4. In Firestore → Data, create collection `config`, document `app`, with a string field `creatorCode`. Only phones that enter this code can create trips.
5. Host the folder anywhere that serves static files over HTTPS (this repo uses GitHub Pages).

Exchange rates come from ExchangeRate-API (open access) with the European Central Bank as a fallback. Receipt and screenshot reading uses Tesseract.js on the phone.
