from datetime import datetime, timedelta, timezone

import jwt
from argon2.exceptions import VerifyMismatchError
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from argon2 import PasswordHasher
from fastapi import Depends, FastAPI, HTTPException
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy.exc import IntegrityError

from . import bookings, events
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

    @app.post("/api/auth/login")
    def login(body: Credentials, db=Depends(database)):
        user = db.query(User).filter_by(email=body.email.lower()).first()
        try:
            if user is None or not hasher.verify(user.password_hash, body.password):
                raise HTTPException(401, "Invalid email or password")
        except VerifyMismatchError:
            raise HTTPException(401, "Invalid email or password")
        expires = datetime.now(timezone.utc) + timedelta(hours=2)
        token = jwt.encode({"sub": str(user.id), "exp": expires}, secret, algorithm="HS256")
        return {"access_token": token, "token_type": "bearer", "role": user.role}

    def current_user(auth: HTTPAuthorizationCredentials = Depends(HTTPBearer(auto_error=False)),
                     db=Depends(database)):
        try:
            if auth is None:
                raise HTTPException(401, "Please sign in")
            claims = jwt.decode(auth.credentials, secret, algorithms=["HS256"],
                                options={"require": ["exp", "sub"]})
            user = db.get(User, int(claims["sub"]))
        except (jwt.InvalidTokenError, ValueError):
            raise HTTPException(401, "Sign in again")
        if not user:
            raise HTTPException(401, "Account unavailable")
        return user

    def admin(user=Depends(current_user)):
        if user.role != "admin":
            raise HTTPException(403, "Administrator access required")
        return user

    events.install(app, database, current_user, admin)
    bookings.install(app, database, current_user)
    return app
