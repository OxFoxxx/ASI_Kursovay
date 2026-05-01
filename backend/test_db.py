from backend.app.database import engine
from backend.app.database_models import Base

try:
    Base.metadata.create_all(bind=engine)
    print("✅ Database connection successful!")
except Exception as e:
    print(f"❌ Database error: {e}")