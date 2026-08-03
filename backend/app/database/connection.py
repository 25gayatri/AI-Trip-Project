from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from backend.app.config import settings
from backend.app.models.models import Base

# Determine engine parameters based on database type
engine_args = {}
if settings.DATABASE_URL.startswith("sqlite"):
    # SQLite-specific arguments for multithreading compatibility
    engine_args["connect_args"] = {"check_same_thread": False}

try:
    engine = create_engine(settings.DATABASE_URL, **engine_args)
    # Test connection to see if database server is active and reachable
    with engine.connect() as conn:
        pass
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
except Exception as e:
    # If PostgreSQL connection fails (e.g. running locally without Docker), fallback to SQLite
    print(f"Warning: Database connection failed. Falling back to local SQLite. Error: {e}")
    sqlite_url = "sqlite:///trip_planner.db"
    engine = create_engine(sqlite_url, connect_args={"check_same_thread": False})
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

def init_tables():
    # Helper to create tables if they don't exist
    Base.metadata.create_all(bind=engine)
    
    # Safe schema migration
    try:
        from sqlalchemy import text
        with engine.connect() as conn:
            # 1. Migrate expenses table
            try:
                # Attempt to select the column to see if it exists
                conn.execute(text("SELECT receipt_image FROM expenses LIMIT 1"))
            except Exception:
                print("Database migration: Adding column receipt_image to expenses table.")
                conn.execute(text("ALTER TABLE expenses ADD COLUMN receipt_image TEXT"))
                conn.commit()

            try:
                conn.execute(text("SELECT created_by FROM expenses LIMIT 1"))
            except Exception:
                print("Database migration: Adding column created_by to expenses table.")
                conn.execute(text("ALTER TABLE expenses ADD COLUMN created_by VARCHAR(36)"))
                conn.commit()

            # 2. Migrate members table
            try:
                conn.execute(text("SELECT user_id FROM members LIMIT 1"))
            except Exception:
                print("Database migration: Adding user_id to members table.")
                conn.execute(text("ALTER TABLE members ADD COLUMN user_id VARCHAR(36)"))
                conn.commit()

            try:
                conn.execute(text("SELECT phone FROM members LIMIT 1"))
            except Exception:
                print("Database migration: Adding phone to members table.")
                conn.execute(text("ALTER TABLE members ADD COLUMN phone VARCHAR(50)"))
                conn.commit()

            try:
                conn.execute(text("SELECT is_registered FROM members LIMIT 1"))
            except Exception:
                print("Database migration: Adding is_registered to members table.")
                conn.execute(text("ALTER TABLE members ADD COLUMN is_registered BOOLEAN DEFAULT FALSE"))
                conn.commit()

            try:
                conn.execute(text("SELECT role FROM members LIMIT 1"))
            except Exception:
                print("Database migration: Adding role to members table.")
                conn.execute(text("ALTER TABLE members ADD COLUMN role VARCHAR(50) DEFAULT 'guest'"))
                conn.commit()

            try:
                conn.execute(text("SELECT status FROM members LIMIT 1"))
            except Exception:
                print("Database migration: Adding status to members table.")
                conn.execute(text("ALTER TABLE members ADD COLUMN status VARCHAR(50) DEFAULT 'joined'"))
                conn.commit()

            try:
                conn.execute(text("SELECT joined_at FROM members LIMIT 1"))
            except Exception:
                print("Database migration: Adding joined_at to members table.")
                conn.execute(text("ALTER TABLE members ADD COLUMN joined_at TIMESTAMP"))
                conn.commit()
                
    except Exception as migration_error:
        print(f"Database migration warning: {migration_error}")

from sqlalchemy import event
import time

@event.listens_for(engine, "before_cursor_execute")
def before_cursor_execute(conn, cursor, statement, parameters, context, executemany):
    conn.info.setdefault('query_start_time', []).append(time.time())
    print(f"[DATABASE QUERY START] SQL: {statement[:200]}")

@event.listens_for(engine, "after_cursor_execute")
def after_cursor_execute(conn, cursor, statement, parameters, context, executemany):
    if conn.info.get('query_start_time'):
        total_time = time.time() - conn.info['query_start_time'].pop(-1)
        print(f"[DATABASE QUERY SUCCESS] SQL: {statement[:100]}... | Duration: {total_time:.4f}s")
