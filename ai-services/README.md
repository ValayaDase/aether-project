# Aether AI service

This FastAPI app is the home for future AI-related work. It currently has only a health check and a small connection check. It does not include RAG, embeddings, retrieval, or agents.

`pyrefly.toml` points Pyrefly at the local virtual environment so it can find packages such as Pydantic.

## Set up

From the `ai-services` folder, run:

```powershell
py -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
python -m app.main
```

Check `http://localhost:8000/health` and `http://localhost:8000/docs`.
