import os
from dotenv import load_dotenv
from .main import create_app

load_dotenv()
secret = os.environ.get("JWT_SECRET", "")
if len(secret) < 32:
    raise RuntimeError("Set JWT_SECRET to a random secret of at least 32 characters in .env")

app = create_app(os.getenv("DATABASE_URL", "sqlite:///./tickets.db"), secret)
