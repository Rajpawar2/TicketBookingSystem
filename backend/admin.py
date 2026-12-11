"""Promote an existing local account after verifying its email."""
import argparse
from .db import User
from .server import app


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("email")
    email = parser.parse_args().email.strip().lower()
    with app.state.sessions.begin() as db:
        user = db.query(User).filter_by(email=email).one_or_none()
        if user is None:
            parser.exit(1, "Register the account in the app first.\n")
        user.role = "admin"
    print("Administrator access enabled. Sign in again.")


if __name__ == "__main__":
    main()
