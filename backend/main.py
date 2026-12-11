from argon2 import PasswordHasher
from fastapi import Depends, FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy.exc import IntegrityError

from .db import User, connect

hasher = PasswordHasher()


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)


def create_app(database_url, secret):
    app = FastAPI(title="House Ticket Office")
    sessions = connect(database_url)
    app.state.sessions = sessions

    def database():
        with sessions() as session:
            yield session

    @app.post("/api/auth/register", status_code=201)
    def register(body: Credentials, db=Depends(database)):
        user = User(email=body.email.lower(), password_hash=hasher.hash(body.password))
        db.add(user)
        try:
            db.commit()
        except IntegrityError:
            raise HTTPException(409, "Email already registered")
        return {"id": user.id, "role": user.role}

    return app
