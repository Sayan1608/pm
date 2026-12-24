import os
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.ai_api import router as ai_router
from app.board_api import router as board_router
from app.database import initialize_database


def create_app(database_path: str | Path | None = None) -> FastAPI:
    resolved_database_path = database_path or os.getenv(
        "DATABASE_PATH", "/data/kanban.sqlite3"
    )

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        initialize_database(application.state.database_path)
        yield

    application = FastAPI(title="Project Management API", lifespan=lifespan)
    application.state.database_path = str(resolved_database_path)

    @application.get("/api/health")
    def health() -> dict[str, str]:
        return {"status": "ok"}

    @application.get("/api/hello")
    def hello() -> dict[str, str]:
        return {"message": "Hello from FastAPI"}

    application.include_router(board_router)
    application.include_router(ai_router)

    static_dir = Path(__file__).parent / "static"
    application.mount("/", StaticFiles(directory=static_dir, html=True), name="static")
    return application


app = create_app()
