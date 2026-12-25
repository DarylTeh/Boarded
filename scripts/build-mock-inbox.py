"""Writes the synthetic mock inbox. All people, bookings and references are invented."""
import json, pathlib

out = pathlib.Path("data/mock-inbox")
out.mkdir(parents=True, exist_ok=True)

SIA = "Singapore Airlines <no-reply@singaporeair.com>"
BOOKING = "Booking.com <noreply@booking.com>"
SCOOT = "Scoot <itinerary@flyscoot.com>"
SKY = "Skyscanner <bookings@skyscanner.net>"
CX = "Cathay Pacific <notification@cathaypacific.com>"
QF = "Qantas <yourbooking@qantas.com.au>"
TG = "Thai Airways <eticket@thaiairways.com>"
EK = "Emirates <do-not-reply@emirates.com>"
GA = "Garuda Indonesia <no-reply@garuda-indonesia.com>"

def block(flight, origin, dest, dep, arr):
    lines = [f"Flight: {flight}"] if flight else []
    lines += [f"From: {origin}", f"To: {dest}", f"Departure: {dep}"]
    if arr:
        lines.append(f"Arrival: {arr}")
    return "\n".join(lines)

def html(title, ref, flight, origin, dest, dep, arr):
    rows = "".join(
        f"<tr><td>{k}</td><td>{v}</td></tr>"
        for k, v in [("Flight", flight), ("From", origin), ("To", dest), ("Departure", dep), ("Arrival", arr)]
    )
    return (f"<html><body><h1>{title}</h1><p>Booking reference: {ref}</p>"
            f"<table>{rows}</table><script>alert('never executed')</script></body></html>")

def msg(mid, scenario, sender, subject, received, text=None, html_body=None, account="acc-mock-personal"):
    data = {
        "scenario": scenario, "messageId": mid, "accountId": account, "provider": "mock",
        "sender": sender, "subject": subject, "receivedAt": received, "threadId": None,
        "content": {"text": text, "html": html_body},
    }
    (out / f"{mid}.json").write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8", newline="\n")

def confirm(ref, *blocks):
    return f"Dear Alex Traveller,\n\nYour booking is confirmed.\nBooking reference: {ref}\n\n" + "\n\n".join(blocks) + "\n"

S = "Singapore (SIN)"
TYO, BKK, HKG = "Tokyo Narita (NRT)", "Bangkok Suvarnabhumi (BKK)", "Hong Kong (HKG)"
SYD, MEL, DXB = "Sydney (SYD)", "Melbourne (MEL)", "Dubai (DXB)"
LHR, DPS = "London Heathrow (LHR)", "Bali Denpasar (DPS)"

msg("m01", "booking-sia-duplicate", SIA, "Your e-ticket itinerary - ZQX7LM", "2026-01-10T03:12:00Z",
    confirm("ZQX7LM", block("SQ 638", S, TYO, "14 Mar 2026 23:55", "15 Mar 2026 08:00")))
msg("m02", "booking-sia-duplicate", BOOKING, "Your flight booking is confirmed", "2026-01-10T03:20:00Z",
    html_body=html("Booking confirmation", "BKG-55120931", "SQ-638", S, TYO, "2026-03-14 23:55", "2026-03-15 08:00"),
    account="acc-mock-work")
msg("m03", "skyscanner-scoot-duplicate", SCOOT, "Scoot itinerary K7PD2W", "2026-02-02T09:00:00Z",
    confirm("K7PD2W", block("TR 610", S, BKK, "20 Apr 2026 06:35", "20 Apr 2026 08:00")))
msg("m04", "skyscanner-scoot-duplicate", SKY, "Booking confirmation: Singapore to Bangkok", "2026-02-02T09:04:00Z",
    html_body=html("Your trip is booked", "SKY-903377", "TR610", S, BKK, "20 April 2026 06:35", "20 April 2026 08:00"))
msg("m05", "cancelled", CX, "Flight confirmation H3NV8Q", "2026-03-01T02:00:00Z",
    confirm("H3NV8Q", block("CX 734", S, HKG, "05 May 2026 09:10", "05 May 2026 13:05")))
msg("m06", "cancelled", CX, "Cancelled: CX734 on 05 May 2026", "2026-04-20T11:30:00Z",
    "Dear Alex Traveller,\n\nWe regret that your flight has been cancelled.\nBooking reference: H3NV8Q\n\n"
    + block("CX 734", S, HKG, "05 May 2026 09:10", "05 May 2026 13:05") + "\n")
msg("m07", "rebooked", QF, "Booking confirmation R9TT4C", "2026-04-02T00:15:00Z",
    confirm("R9TT4C", block("QF 405", SYD, MEL, "12 Jun 2026 07:00", "12 Jun 2026 08:35")))
msg("m08", "rebooked", QF, "You have been rebooked - R9TT4C", "2026-06-01T05:45:00Z",
    "Dear Alex Traveller,\n\nYou have been rebooked. QF 405 on 12 Jun 2026 has been replaced.\n"
    "Booking reference: R9TT4C\n\nNew flight\n"
    + block("QF 419", SYD, MEL, "12 Jun 2026 09:00", "12 Jun 2026 10:35") + "\n")
msg("m09", "delayed", TG, "E-ticket W2LK9A", "2026-05-11T07:00:00Z",
    confirm("W2LK9A", block("TG 404", BKK, S, "18 Jul 2026 13:10", "18 Jul 2026 16:30")))
msg("m10", "delayed", TG, "Delayed: TG404 new departure time", "2026-07-18T03:00:00Z",
    "Dear Alex Traveller,\n\nYour flight is delayed.\nBooking reference: W2LK9A\n\n"
    + block("TG 404", BKK, S, "18 Jul 2026 15:40", "18 Jul 2026 19:00") + "\n")
msg("m11", "partial-missing-flight-number", GA, "Your itinerary B4MZ6E", "2026-07-30T10:00:00Z",
    confirm("B4MZ6E", block(None, S, DPS, "22 Aug 2026", None)))
msg("m12", "multi-leg", EK, "Your itinerary P8QF3H", "2026-08-05T12:00:00Z",
    confirm("P8QF3H",
            block("EK 353", S, DXB, "10 Sep 2026 02:15", "10 Sep 2026 05:30"),
            block("EK 003", DXB, LHR, "10 Sep 2026 07:45", "10 Sep 2026 12:30")))
msg("m13", "booking-sia-duplicate", "Alex Traveller <alex.traveller@example.com>",
    "Fwd: Your e-ticket itinerary - ZQX7LM", "2026-01-12T01:00:00Z",
    "---------- Forwarded message ----------\nFrom: no-reply@singaporeair.com\n\n"
    + confirm("ZQX7LM", block("SQ 638", S, TYO, "14 Mar 2026 23:55", "15 Mar 2026 08:00")),
    account="acc-mock-work")
msg("m14", "not-a-flight", "Travel Deals <promo@example.com>", "Flight sale: fares to Tokyo from $199",
    "2026-08-20T00:00:00Z", "Book now! Singapore to Tokyo fares on sale. Terms apply.\n")
