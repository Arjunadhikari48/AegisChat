# AegisChat

A browser-based AI chat application built with FastAPI, PostgreSQL, and a static HTML/CSS/JavaScript client. It provides saved per-user conversations, streamed Groq replies, image and document attachments, searchable and deletable chat history, and optional browser voice tools.

## Repository and clone

GitHub repository: [Arjunadhikari48/AegisChat](https://github.com/Arjunadhikari48/AegisChat)

Clone the project with Git:

```powershell
git clone https://github.com/Arjunadhikari48/AegisChat.git
cd AegisChat
```

Then follow [Run locally on Windows](#run-locally-on-windows) to create the virtual environment and start the app.

## Project owner

- **Name:** Arjun Adhikari
- **Email:** [arjunadhikari4325@gmail.com](mailto:arjunadhikari4325@gmail.com)
- **LinkedIn:** [linkedin.com/in/arjun-adhikari-8b5340372](https://www.linkedin.com/in/arjun-adhikari-8b5340372/)

## Features

- Register and sign in with email and password; authenticated API calls use bearer tokens.
- Keep separate conversation histories per account; search titles in the sidebar and delete chats with confirmation.
- Stream AI replies using server-sent events.
- Attach up to three PNG, JPG, WEBP, or GIF images; attach PDF, DOCX, TXT, Markdown, and CSV files.
- Use browser speech recognition for voice input and speech synthesis for optional spoken replies.
- Copy assistant messages, use suggested prompts, and send multiline messages with **Shift+Enter**.
- Check `/health` and explore the API at `/docs`.

## Advantages of AegisChat

- **One place for questions and context:** continue a conversation from saved history and attach supported files to the message that needs them.
- **Visible response progress:** streamed replies appear as the model generates them, so the interface does not have to wait for the entire answer.
- **User-controlled history:** find a conversation by title, reopen it, or delete it after a confirmation step.
- **Flexible interaction:** use typing, optional browser voice input, or spoken replies according to browser support and user preference.
- **Clear service boundaries:** authentication, chat routes, file extraction, model requests, and database models live in separate modules.
- **Local development path:** the FastAPI app serves both the API and browser client, with environment-based database and model settings.

These describe the capabilities of the current implementation. RAG retrieval, OCR, background jobs, PII redaction, and prompt-injection detection are not implemented yet.

## Architecture

```mermaid
flowchart LR
    B[Browser UI\nHTML, CSS, JavaScript] -->|HTTP, JSON, multipart, SSE| F[FastAPI]
    F --> A[Auth API]
    F --> C[Chat API]
    A --> S[JWT and password security]
    A --> DB[(PostgreSQL)]
    C --> D[Document validation and extraction]
    C --> L[Groq LLM service]
    C --> DB
```

The browser calls FastAPI. The API uses SQLAlchemy's async ORM to store users, conversations, messages, and attachments in PostgreSQL. For each reply, the chat route gathers saved history and current attachments, then the LLM service requests a response from Groq and streams text back to the browser.

### Main folders

| Path | Purpose |
| --- | --- |
| `app/main.py` | FastAPI setup, router registration, static files, health route, table initialization |
| `app/api/v1/` | Authentication, ownership checks, conversation and message routes |
| `app/core/` | Settings, JWT/password helpers, rate limiting, logging |
| `app/db/` | SQLAlchemy models and async database session |
| `app/schemas/` | Pydantic API request and response schemas |
| `app/services/llm.py` | Groq requests, prompt context, reply streaming |
| `app/services/documents.py` | Attachment validation and text/image extraction |
| `frontend/` | Browser UI, styles, interactions, brand images |
| `alembic/` | Database migration setup and versions |
| `tests/` | Backend tests |
| `docs/PROJECT_OVERVIEW.md` | Full project document and screenshot gallery |

## Technology

- **Backend:** Python 3.11+, FastAPI, Uvicorn, Pydantic Settings
- **Database:** PostgreSQL, SQLAlchemy async ORM, asyncpg, Alembic
- **AI:** Groq Python SDK; models selected through `LLM_MODEL` and `VISION_MODEL`
- **Authentication:** JWT (`python-jose`), bcrypt password hashing (Passlib)
- **Frontend:** HTML, CSS, vanilla JavaScript, Tailwind CSS and Google Fonts CDNs
- **Files:** pypdf and python-docx
- **Tests:** pytest and FastAPI TestClient

There is no separate frontend build step. Redis is listed in the sample settings but is not used. `app/services/rag.py`, `worker.py`, and `guardrails.py` are placeholders; RAG, background jobs, PII redaction, and prompt-injection checks are not implemented.

## Requirements

- Python 3.11 or newer
- PostgreSQL database and credentials
- Groq API key with access to the configured models

## Run locally on Windows

```powershell
py -3 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Set `SECRET_KEY`, `DATABASE_URL`, and `GROQ_API_KEY` in `.env`. Use a private secret and never commit `.env`. Create the PostgreSQL database before startup.

```powershell
python -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

Open <http://127.0.0.1:8001>. Port 8001 avoids the Windows `WinError 10013` seen when binding to port 8000 on some computers. FastAPI creates missing tables at startup; Alembic migration files are also included.

## Environment settings

| Variable | Purpose |
| --- | --- |
| `APP_NAME` | App/API name |
| `ENV` | Environment label |
| `SECRET_KEY` | JWT signing secret |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Access-token lifetime |
| `ALGORITHM` | JWT signing algorithm |
| `DATABASE_URL` | Async PostgreSQL URL for SQLAlchemy |
| `GROQ_API_KEY` | Groq credential |
| `LLM_MODEL` | Text model ID |
| `VISION_MODEL` | Image model ID |
| `REDIS_URL` | Reserved; Redis is not connected |

## API routes

Routes below are under `/api/v1`; account-specific routes require a bearer token.

| Method | Route | Purpose |
| --- | --- | --- |
| POST | `/auth/register` | Create account |
| POST | `/auth/login` | Sign in and get token |
| GET | `/auth/me` | Read current account |
| GET, POST | `/chat/conversations` | List or create conversations |
| DELETE | `/chat/conversations/{id}` | Delete an owned conversation and its related data |
| GET | `/chat/conversations/{id}/messages` | Read conversation messages |
| POST | `/chat/conversations/{id}/messages` | Save text and optional repeated multipart `files` fields |
| POST | `/chat/conversations/{id}/reply` | Generate a complete reply |
| POST | `/chat/conversations/{id}/stream` | Stream a reply as server-sent events |

`GET /health` reports service health. `GET /docs` provides interactive API documentation.

## Upload limits

- Up to five files and 16 MB combined per message.
- Up to three images, 4 MB each; other files up to 8 MB each.
- PDFs: up to 80 pages. Extracted document text is capped before model use.
- No OCR for scanned PDFs; PPTX and XLSX are unsupported.

## Tests

### Run the automated test

```powershell
python -m pytest -v
```

To run only the current health test:

```powershell
python -m pytest tests/test_health.py -v
```

The automated suite currently contains one test in `tests/test_health.py`. It starts the FastAPI app with `TestClient`, sends `GET /health`, and checks for HTTP 200 and JSON `status: "ok"`. It does not currently automate authentication, chat, model, upload, deletion, or voice behavior.

The app loads `SECRET_KEY`, `DATABASE_URL`, and `GROQ_API_KEY` from `.env`. `TestClient` runs the app lifespan, so the configured PostgreSQL database must be reachable for startup. A Groq request is not made by the health test, but the app still requires the key setting to exist.

### Manual verification checklist

| Area | What to check | Expected result |
| --- | --- | --- |
| Startup | Run Uvicorn and open `/health`, `/`, and `/docs` | Health returns `{"status":"ok",...}`, frontend loads, API docs open |
| Registration | Register a valid email, then try the same email again | First registration returns 201; duplicate is rejected with 400 |
| Login | Sign in with correct and incorrect credentials | Valid login returns a bearer token; invalid login returns 401 |
| Account session | Open `/auth/me` using a valid, missing, malformed, and expired token | Valid token returns the user; missing or invalid credentials are rejected |
| Conversation CRUD | Create, list, open, search, and delete a chat | Create returns 201; delete asks for confirmation and returns 204 on success |
| Ownership | Try reading or deleting another account's conversation | API returns 404 rather than exposing the conversation |
| Reply stream | Send a text question and watch the stream complete | Text chunks arrive, `[DONE]` is received, and the assistant reply appears in saved history |
| Provider failure | Use an invalid key, unavailable model, or exhausted quota in a controlled development setup | UI displays an AI reply error; the streaming endpoint reports the exception type |
| Supported uploads | Try valid PNG/JPG/WEBP/GIF, PDF, DOCX, TXT, MD, and CSV files | Images are passed to the vision model; readable documents contribute extracted text |
| Upload rejection | Try unsupported, empty, corrupt, oversized, or over-count files | Unsupported/invalid files return 415, too many files/images return 400, combined size above 16 MB returns 413 |
| Voice | Try speech input and spoken replies in supported browsers; turn replies off mid-speech | Input follows browser permission; spoken output stops when toggled off |
| Responsive UI | Check sidebar and composer at desktop and mobile widths | Controls remain reachable and conversation content stays usable |

Relevant upload limits are five files per message, 16 MB combined, three images, 4 MB per image, 8 MB per other file, and up to 80 PDF pages. Current automated coverage does not assert these scenarios; use a development database and test account for manual checks.

## Project presentation and screenshots

- [Download the AegisChat project presentation](AegisChat_Project_Overview.pptx)
- [Read the full project overview](docs/PROJECT_OVERVIEW.md)

Screenshots are linked below as files rather than embedded in this README. The chat screenshot copies have the account email hidden.

- [Login screen](docs/assets/login.png)
- [New chat screen](docs/assets/chat-home.png)
- [Example AI conversation](docs/assets/chat-answer.png)
- [Conversation delete option](docs/assets/delete-conversation.png)
- [Voice replies enabled](docs/assets/voice-replies.png)
