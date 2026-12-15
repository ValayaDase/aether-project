import os

from dotenv import load_dotenv
from fastapi import FastAPI

from app.schemas import EchoRequest, EchoResponse

load_dotenv()

service_name = os.getenv("AI_SERVICE_NAME", "Aether AI Service")
app = FastAPI(title=service_name)
service_port = int(os.getenv("AI_SERVICE_PORT", "8000"))


@app.get("/health")
def health_check():
    return {"success": True, "service": service_name, "status": "running"}


@app.post("/echo", response_model=EchoResponse)
def echo_message(request: EchoRequest):
    """A small endpoint for checking the backend-to-AI-service connection."""
    return EchoResponse(message=request.message, service=service_name)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host="127.0.0.1", port=service_port, reload=True)
