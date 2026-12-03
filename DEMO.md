# Showing the website to a client

A walkthrough of about fifteen minutes, on this computer, with sample data that is kept apart from everything else.

## Before the meeting

1. Open **Docker Desktop** and wait until it says it is running.
2. In the project folder: `npm run db:up`
3. The first time only: `npm run demo:setup`
4. `npm run demo`, then wait for "Demonstration site: http://localhost:5300"
5. Open http://localhost:5300 in a private browser window, so the bag starts empty.

It runs beside `npm run dev` without conflict. Nothing shown here can send an email.

## What to say first

- The studio's name, "Working Title", is a placeholder. Projects are **concept studies**, and their photographs are licensed reference photography.
- Every piece in the shop is a **demonstration**. The pictures are computer-generated and nothing is for sale.

## 1. The studio and a consultation (5 minutes)

| Open                       | Show                                                                                                        |
| -------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `/`                        | The opening photograph and the quiet pace of the page                                                       |
| Explore projects           | The portfolio; open one study                                                                               |
| Explore expertise          | What the studio does; at the foot, "Request a consultation"                                                 |
| `/contact`                 | Choose Residential and Renovation; open "Add a budget, size or preferred date"                              |
| **Request a Consultation** | First with a field left empty, to show the messages; then complete. The confirmation gives a real reference |

Point out that the confirmation says _no appointment has been made yet_: the website never promises a time the studio has not agreed.

To show what the studio receives: `npm run demo:enquiries --workspace Backend -- list`, then `-- show <reference>`.

## 2. Two other ways in (2 minutes)

- **Studio** → "Request a studio appointment": the form opens with Studio consultation already chosen.
- **Expertise** → "Request a property visit": Property / site visit already chosen.

Use a different example address for each request (`name1@example.com`, `name2@example.com`). Each address may send three requests an hour.

## 3. The shop (5 minutes)

| Open                   | Show                                                                             |
| ---------------------- | -------------------------------------------------------------------------------- |
| `/shop`                | 48 pieces; choose Lighting; filter by availability; sort by price; search "sofa" |
| `/collections`         | Four collections; open The Quiet Room                                            |
| **Ovale Lounge Chair** | Change colour: the pictures follow. Moss is "only a few left"                    |
| **Channel Armchair**   | Ivory is sold out, and cannot be added                                           |
| **Moon Pendant**       | Three sizes at three prices                                                      |
| **Bolster**            | Forest is not available at present                                               |
| Further down a page    | Other pieces from the same collection                                            |

## 4. The bag (3 minutes)

1. Add two or three pieces, then choose "View bag": the drawer shows each line and the subtotal.
2. On `/cart`, raise the Ovale Lounge Chair in Moss to 2: it stops there, because there are only two.
3. Close the browser tab and return: the bag is still there.
4. Optional: create an account (the confirmation message is in `npm run demo:mail --workspace Backend`) and sign in. The bag joins the account.

Say plainly that **purchasing is not enabled**: the bag shows what choosing feels like, and checkout is a later piece of work. There is no tax, delivery charge or discount in any figure.

## On a phone

In the browser's developer tools, choose a phone size and open `/`, `/contact`, `/shop` and a product. The demonstration runs on this computer only, so it cannot be opened from a separate phone.

## If something is wrong

| You see                       | Do                                                            |
| ----------------------------- | ------------------------------------------------------------- |
| "Temporarily unavailable"     | Docker Desktop or the API has stopped: steps 1, 2 and 4 again |
| "Please try again in an hour" | Use another example address                                   |
| Port 5300 or 3101 is in use   | Another copy of the demonstration is running: stop it         |

Afterwards, press Ctrl-C. The sample data stays for next time.
