from fastapi import Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select

from .db import Booking, Event
from .events import Quantity, describe, get_event, money, now, write_lock


class Order(BaseModel):
    tickets: Quantity


def receipt(row, event):
    return {"id": row.id, "event": describe(event), "user_id": row.user_id,
            "tickets": row.tickets, "total": money(row.total_cents),
            "booked_at": row.booked_at, "status": row.status}


def require_upcoming(event, timestamp):
    if event.starts_at <= timestamp:
        raise HTTPException(409, "This event has started")


def install(app, database, current_user):
    @app.post("/api/events/{event_id}/book", status_code=201)
    def book(event_id: int, body: Order, user=Depends(current_user), db=Depends(database)):
        write_lock(db)
        event = get_event(db, event_id)
        timestamp = now()
        require_upcoming(event, timestamp)
        if event.seats_available < body.tickets:
            raise HTTPException(409, "Insufficient seats available")
        event.seats_available -= body.tickets
        row = Booking(user_id=user.id, event_id=event.id, tickets=body.tickets,
                      total_cents=body.tickets * event.price_cents, booked_at=timestamp,
                      status="confirmed")
        db.add(row)
        db.commit()
        return receipt(row, event)

    @app.get("/api/bookings/me")
    def history(user=Depends(current_user), db=Depends(database)):
        query = select(Booking, Event).join(Event).where(Booking.user_id == user.id)
        return [receipt(row, event) for row, event in db.execute(query.order_by(Booking.id.desc()))]

    @app.post("/api/bookings/{booking_id}/cancel")
    def cancel(booking_id: int, user=Depends(current_user), db=Depends(database)):
        write_lock(db)
        row = db.get(Booking, booking_id)
        if row is None:
            raise HTTPException(404, "Booking not found")
        if row.user_id != user.id:
            raise HTTPException(403, "Only the booking owner can cancel")
        event = get_event(db, row.event_id)
        if row.status != "confirmed":
            raise HTTPException(409, "Booking already cancelled")
        require_upcoming(event, now())
        row.status = "cancelled"
        event.seats_available += row.tickets
        db.commit()
        return receipt(row, event)
