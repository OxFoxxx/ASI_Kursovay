from sqlalchemy import create_engine, URL
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker

connection_url = URL.create(
    drivername="postgresql",
    username="postgres",
    password="1234",
    host="localhost",
    port=5432,
    database="kr_repair"
)

print(f"Connection URL: {connection_url}")

engine = create_engine(connection_url)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()