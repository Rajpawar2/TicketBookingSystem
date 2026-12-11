from datetime import datetime, timezone
from decimal import Decimal
from typing import Annotated, Optional

from fastapi import Depends, HTTPException
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError

from .db import Event

Money = Annotated[Decimal, Field(ge=0, max_digits=10, decimal_places=2)]
Quantity = Annotated[int, Field(strict=True, gt=0, le=1_000_000)]
Inventory = Annotated[int, Field(strict=True, ge=0, le=1_000_000)]
Label = Annotated[str, Field(min_length=1, max_length=160)]


class Details(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    code: Label
    name: Label
    venue: Label
    category: Label
    starts_at: AwareDatetime
    price: Money
    seats_available: Optional[Inventory] = None


class NewEvent(Details):
    seats_available: Inventory


class AddSeats(BaseModel):
    seats: Quantity


def utc(value):
    return value.astimezone(timezone.utc).isoformat(timespec="microseconds")


def now():
    return utc(datetime.now(timezone.utc))


def money(cents):
    return format(Decimal(cents) / 100, ".2f")


def describe(row):
    return {"id": row.id, "code": row.code, "name": row.name, "venue": row.venue,
            "category": row.category, "starts_at": row.starts_at, "price": money(row.price_cents),
            "seats_available": row.seats_available}


def write_lock(db):
    # Acquire SQLite's writer slot before reading inventory or the event clock.
    db.execute(text("BEGIN IMMEDIATE"))


def get_event(db, event_id):
    row = db.get(Event, event_id)
    if row is None:
        raise HTTPException(404, "Event not found")
    return row


def save_details(db, row, body):
    for key in ("code", "name", "venue", "category"):
        setattr(row, key, getattr(body, key))
    row.starts_at = utc(body.starts_at)
    row.price_cents = int(body.price * 100)
    try:
        db.commit()
    except IntegrityError:
        raise HTTPException(409, "Event code already in use")
    return describe(row)


def install(app, database, current_user, admin):
    @app.get("/api/events")
    @app.get("/api/events/search")
    def upcoming(name: str = "", venue: str = "", category: str = "",
                 date_from: Optional[AwareDatetime] = None, date_to: Optional[AwareDatetime] = None,
                 min_price: Optional[Money] = None, max_price: Optional[Money] = None,
                 user=Depends(current_user), db=Depends(database)):
        query = select(Event).where(Event.starts_at > now())
        for column, term in [(Event.name, name), (Event.venue, venue), (Event.category, category)]:
            if term:
                query = query.where(column.icontains(term, autoescape=True))
        if date_from:
            query = query.where(Event.starts_at >= utc(date_from))
        if date_to:
            query = query.where(Event.starts_at <= utc(date_to))
        if min_price is not None:
            query = query.where(Event.price_cents >= int(min_price * 100))
        if max_price is not None:
            query = query.where(Event.price_cents <= int(max_price * 100))
        return [describe(row) for row in db.scalars(query.order_by(Event.starts_at, Event.id))]

    @app.post("/api/events", status_code=201)
    def create(body: NewEvent, user=Depends(admin), db=Depends(database)):
        row = Event(seats_available=body.seats_available)
        db.add(row)
        return save_details(db, row, body)

    @app.put("/api/events/{event_id}")
    def update(event_id: int, body: Details, user=Depends(admin), db=Depends(database)):
        write_lock(db)
        row = get_event(db, event_id)
        if body.seats_available is not None and body.seats_available != row.seats_available:
            raise HTTPException(409, "Inventory changed. Use add seats to increase capacity.")
        return save_details(db, row, body)

    @app.delete("/api/events/{event_id}", status_code=204)
    def delete(event_id: int, user=Depends(admin), db=Depends(database)):
        write_lock(db)
        db.delete(get_event(db, event_id))
        try:
            db.commit()
        except IntegrityError:
            raise HTTPException(409, "An event with booking history must be retained")

    @app.post("/api/events/{event_id}/add-seats")
    def add_seats(event_id: int, body: AddSeats, user=Depends(admin), db=Depends(database)):
        write_lock(db)
        row = get_event(db, event_id)
        row.seats_available += body.seats
        db.commit()
        return describe(row)
