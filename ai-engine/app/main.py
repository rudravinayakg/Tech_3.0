"""FastAPI entrypoint for Coercion Shield AI Service."""

import os
from dotenv import load_dotenv
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from app.api.routes import router as ai_router

load_dotenv()

app = FastAPI(
    title="Coercion Shield AI Service",
    description="Hybrid context-aware NLP & Speech-to-Text service for Digital Arrest & Coercion Detection",
    version="0.2.1",
)

origins = [
    o.strip()
    for o in os.getenv("CORS_ORIGINS", "http://localhost:5000,http://localhost:5173").split(",")
    if o.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.exception_handler(Exception)
async def safe_internal_exception_handler(request: Request, exc: Exception):
    """Never expose raw stack traces or user conversation payloads in error responses."""
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal AI processing error."},
    )


app.include_router(ai_router)


@app.get("/", tags=["AI Detection Engine"])
def root():
    return {
        "service": "Coercion Shield AI Detection Engine",
        "status": "ok",
        "docsUrl": "/docs",
        "healthUrl": "/ai/health",
        "analyzeUrl": "/ai/analyze",
    }
